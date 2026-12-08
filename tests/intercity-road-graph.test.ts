import assert from "node:assert/strict";
import test from "node:test";
import {cities,roads,roadConnections,roadDistanceAt,roadJunctions} from "../src/geography.ts";
import {enuToPosition,greatCircleDistance,positionToEnu} from "../src/planet.ts";
import {INTERCITY_CLEARANCE_GAP_M,INTERCITY_CLEARANCE_SAMPLE_M,INTERCITY_FORK_MIN_DEGREES,intercityRoutesShareFringe,roadArmOpening} from "../src/intercity-approach.ts";
import {createTransportWalkingIndex,transportWalkingRoute} from "../src/transport-walking-route.ts";
import {transportNetwork} from "../src/transport-network.ts";
import {settlementExteriorFor} from "../src/settlement-exterior.ts";
import {resolvedSettlementHomeDoorFor} from "../src/world.ts";

test("the installed intercity splices are one connected road system for route planning and transport",()=>{
  const byId=new Map(roads.map(r=>[r.networkId,r])),
    topological=new Map(transportNetwork.roadEdges.map(r=>[r.code,r]));
  const newIds=roadJunctions.filter(j=>j.id.startsWith("J/INTERCITY/"));
  assert.ok(newIds.length>=1,"shared whole roads, not a display-only junction");
  const affected=roadConnections.filter(c=>c.legs.some(l=>l.edgeId.includes("~J/INTERCITY/")));
  assert.ok(affected.length>newIds.length);
  for(const connection of affected){
    let current=connection.from;
    for(const leg of connection.legs){
      const physical=byId.get(leg.edgeId);assert.ok(physical);
      const edge=topological.get(physical.code);assert.ok(edge);
      assert.equal(current,leg.reverse?physical.to:physical.from, 'same directed endpoint on join');
      current=leg.reverse?physical.from:physical.to;
      assert.deepEqual(edge.centerline.map(p=>[p.x,p.z]),physical.centerline!.map(p=>[p.x,p.z]));
    }
    assert.equal(current,connection.to);
  }
});

test("Ashcrest still reaches the same destinations by its real shared approach",()=>{
  const ash=cities.find(c=>c.name==="Ashcrest");
  assert.ok(ash);
  const international=roads.find(r=>r.networkId.includes("COUNTRY/0--")&&r.networkId.includes("COUNTRY/8/")&&r.networkId.includes("/EDGE/BORDER/"));
  const domestic=roads.find(r=>r.networkId==="0/0/0~J/0/0/0/6");
  assert.ok(domestic&&international);
  const walkToRoad=(previous:string)=>{
    const route=roadConnections.find(c=>c.legs.some(l=>l.edgeId===previous)&&(c.from===ash.id||c.to===ash.id));
    assert.ok(route);
    const outward=route.from===ash.id?route.legs:route.legs.slice().reverse();
    return outward.map(leg=>leg.edgeId);
  };
  const a=walkToRoad(domestic.networkId),b=walkToRoad(international.networkId);
  assert.equal(a[0],b[0]);
  assert.match(a[0],/~J\/INTERCITY\//);
  const exit=a.findIndex((id,i)=>id!==b[i]);
  assert.ok(exit>0);
  const forkRoad=roads.find(r=>r.networkId===a[exit-1]);assert.ok(forkRoad);
  const from=forkRoad.toPosition, firstFor=(id:string)=>{
    const r=roads.find(e=>e.networkId===id);assert.ok(r);
    const outward=r.centerline!.slice();if(r.to===forkRoad.to)outward.reverse();
    const p=outward.find(p=>greatCircleDistance(from,p.position)>.05);assert.ok(p);
    return {...p.position,elevation:0};
  };
  const pointOnArm=(id:string,metres:number)=>{
    const road=roads.find(r=>r.networkId===id);assert.ok(road);
    const pts=road.centerline!.map(p=>({...p.position,elevation:0}));
    if(road.to===forkRoad.to)pts.reverse();
    for(let i=1;i<pts.length;i++){
      const a=pts[i-1],b=pts[i],length=greatCircleDistance(a,b);
      if(length<.001)continue;
      if(metres<=length){
        const v=positionToEnu(b,a),t=metres/length;
        return enuToPosition({east:v.east*t,north:v.north*t,up:v.up*t},a);
      }
      metres-=length;
    }
  };
  const a100=pointOnArm(a[exit],INTERCITY_CLEARANCE_SAMPLE_M),b100=pointOnArm(b[exit],INTERCITY_CLEARANCE_SAMPLE_M);
  assert.ok(a100&&b100,"both preserved routes extend beyond the close fork");
  const gap=greatCircleDistance(a100,b100);
  assert.ok(gap>=INTERCITY_CLEARANCE_GAP_M,`route arms collapse to ${gap} m after the first bend`);
  const measured=roadArmOpening({...from,elevation:0},firstFor(a[exit]),firstFor(b[exit]));
  assert.ok(measured>45,`actual split at Ashcrest is ${measured} degrees`);
  const index=createTransportWalkingIndex(transportNetwork);
  const ashNode=transportNetwork.nodes.find(n=>n.sourceId===ash.id);assert.ok(ashNode);
  for(const chosen of [domestic,international]){
    const c=roadConnections.find(c=>c.legs.some(l=>l.edgeId===chosen.networkId)&&(c.from===ash.id||c.to===ash.id));
    assert.ok(c);
    const id=c.from===ash.id?c.to:c.from;
    const endpoint=transportNetwork.nodes.find(n=>n.sourceId===id);assert.ok(endpoint);
    const walked=transportWalkingRoute(index,ashNode.code,endpoint.code);
    assert.ok(walked);
    assert.equal(walked.edgeCodes[0],roads.find(r=>r.networkId===a[0])?.code);
  }
});


test("the assembled world has no shallow adjacent pair beyond the city approach",()=>{
  const adj=new Map<string,typeof roads>();
  for(const road of roads){
    if(road.networkKind==="detour"||road.networkId.includes("/HARBOR/")||road.networkId.startsWith("CITY-ACCESS/"))continue;
    for(const endpoint of [road.from,road.to]){
      const found=adj.get(endpoint)??[];
      found.push(road);adj.set(endpoint,found);
    }
  }
  for(const node of [...cities,...roadJunctions.filter(j=>j.id.startsWith("J/INTERCITY/"))]){
    const anchor=node.canonicalPosition;
    const arms=(adj.get(node.id)??[]).flatMap(road=>{
      const pts=road.centerline?.map(p=>({...p.position,elevation:0}))??[];
      if(road.to===node.id)pts.reverse();
      const first=pts.find(p=>greatCircleDistance(anchor,p)>.05);
      return first?[{road,first,path:pts.slice(1)}]:[];
    });
    const inScope=(id:string)=>id.includes("/EDGE/BORDER/")||id.includes("~J/INTERCITY/");
    for(const [i,a] of arms.entries())for(const b of arms.slice(i+1)){
      if(node.kind!=="junction"&&!inScope(a.road.networkId)&&!inScope(b.road.networkId))continue;
      if(node.kind!=="junction"&&!intercityRoutesShareFringe(anchor,a.path,b.path))continue;
      const angle=roadArmOpening(anchor,a.first,b.first);
      assert.ok(angle>INTERCITY_FORK_MIN_DEGREES,`${node.id}: ${a.road.networkId} / ${b.road.networkId} at ${angle}°`);
    }
  }
});


test("Ashcrest keeps its existing gates connected and its affected home in place",()=>{
  const city=cities.find(c=>c.name==="Ashcrest");
  assert.ok(city);
  const plan=settlementExteriorFor(city);
  for(const gate of plan.gates)
    assert.ok(roads.some(road=>roadDistanceAt(gate.x,gate.z,road,.13)<.13),gate.id);
  const door=resolvedSettlementHomeDoorFor(city,10);
  assert.ok(door);
  assert.ok(Math.abs(door.x-(-49732.01280662774))<1e-5&&Math.abs(door.z-11582.566715995374)<1e-5,
    "a rendered home next to an original city approach must not be moved");
});


test("preserved city spurs remain connected physical roads, not three-way junctions", () => {
  const terminals = transportNetwork.nodes.filter(node => node.kind === "local-road-end");
  assert.ok(terminals.length > 0);
  for (const node of terminals) {
    assert.ok(!roadJunctions.some(junction => junction.id === node.sourceId));
    const edges = transportNetwork.roadEdges.filter(edge => edge.from === node.code || edge.to === node.code);
    assert.equal(edges.length, 1);
    const edge = edges[0], other = transportNetwork.nodes.find(n => n.code === (edge.from === node.code ? edge.to : edge.from));
    assert.ok(other && ["city", "capital"].includes(other.kind));
    assert.ok(edge.code.includes("/CITY-ACCESS/"));
  }
});
