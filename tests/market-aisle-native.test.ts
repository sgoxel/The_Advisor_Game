import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";
import type {TileGeometry} from "../src/geometry-core.ts";
import {captureInspectionTileSource} from "../src/inspection-detail-cache.ts";
import {beginDoorInspection, inspectionEntryPlanAt} from "../src/inspection-entry-target.ts";
import {beginInspection, stepInspection, type InspectionPose} from "../src/inspection-locomotion.ts";
import {buildInspectionNativeIndex} from "../src/inspection-native-index.ts";
import {createInspectionNativeWorld} from "../src/inspection-native-world.ts";
import {inspectionHalo, inspectionTile} from "../src/inspection-view.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE} from "../src/planet.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import {featuresFor, finalSurfaceAt, type Tile} from "../src/world.ts";

const market={x:-45264.6013945726,z:14767.118646199917}, home={x:-45263.333597303324,z:14769.348430242839};
const keys={forward:true,back:false,left:false,right:false};

test("the real Corn Market centre aisle connects both street approaches, but not its closed flank",async t=>{
  const owner=inspectionTile(market.x,market.z)!;
  const feature=featuresFor(owner).find(f=>f.kind==="service"&&f.service==="market"&&f.name==="The Corn Market");
  assert(feature?.widthM&&feature.depthM);
  const {x,z,y,yawRad=0,widthM:w,depthM:d}=feature, c=Math.cos(yawRad),s=Math.sin(yawRad),
    metric=sourceUnitsPerMetreAt(z), frame=new LocalRenderFrame(home.x,home.z), aisle=-.115*d, half=w/2;
  const at=(a:number,b:number)=>({x:x+(a*c+b*s)*metric.x,z:z+(-a*s+b*c)*metric.z});
  const project=(p:{x:number;z:number})=>{const v=frame.sourceToRender(p.x,p.z);return {x:v.x*SCALE,z:v.z*SCALE};};
  const right=at(half+2,aisle),left=at(-half-1.20,aisle), middle=at(0,aisle), flank=at(0,-d/2-1.1),
    detour={x:-45263.82993821348,z:14768.51023414944};
  const plan=inspectionEntryPlanAt(home);
  assert(plan.kind==="door"&&plan.code.endsWith("/RESIDENCE/812"));
  assert.equal(inspectionEntryPlanAt(market).kind,"unavailable","market is not an FPS doorway");
  const tiles=new Map<string,Tile>(plan.tiles.map(t=>[t.key,t]));
  for(const point of [detour,right,middle,left,flank,at(half/2,aisle),at(-half/2,aisle)]) {
    for(const tile of inspectionHalo(inspectionTile(point.x,point.z)!)!)tiles.set(tile.key,tile);
  }
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,"self"),fetchBefore=globalThis.fetch;
  type Packet={data?:TileGeometry;natural?:{surfaceVertices:number};error?:string};
  let packet:Packet|undefined;
  Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(value:Packet){packet=value;}}});
  globalThis.fetch=async(input,init)=>{
    const url=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);
    return url.protocol==="file:"?new Response(await readFile(url)):fetchBefore(input,init);
  };
  t.after(()=>{
    globalThis.fetch=fetchBefore;
    if(descriptor)Object.defineProperty(globalThis,"self",descriptor);else Reflect.deleteProperty(globalThis,"self");
  });
  const {renderTileJob}=await import("../src/tile-render-worker.ts");
  type Index=NonNullable<ReturnType<typeof buildInspectionNativeIndex>>;
  const indices=new Map<string,Index>(), untagged=new Map<string,Index>(), removeOwner=new Set<string>();
  let ownerData:TileGeometry|undefined;
  for(const [key,tile] of tiles) {
    packet=undefined;
    await renderTileJob({tile,kind:"detail"},performance.now());
    const rendered=packet as Packet|undefined;
    assert(rendered?.data&&rendered.natural,rendered?.error);
    const {data,natural}=rendered;
    const captured=captureInspectionTileSource(natural.surfaceVertices,data);
    assert(captured);
    const index=buildInspectionNativeIndex(...captured.layerArgs);
    assert(index,key);
    indices.set(key,index);
    if(key===owner.key) {
      ownerData=data;
      const withoutTags=captureInspectionTileSource(natural.surfaceVertices,{...data,inspectionStairTreads:undefined})!;
      const control=buildInspectionNativeIndex(...withoutTags.layerArgs);
      assert(control);
      untagged.set(key,control);
    } else untagged.set(key,index);
  }
  const makeWorld=(map:Map<string,Index>)=>createInspectionNativeWorld({
    frame,index:tile=>removeOwner.has(tile.key)?undefined:map.get(tile.key),tileAtSource:p=>inspectionTile(p.x,p.z),
    neighbourhood:inspectionHalo,
    isDryWalkable(p){const q=finalSurfaceAt(p.x,p.z);return q.walkable&&q.water.kind==="none"&&q.deckHeight===null;},
  });
  const world=makeWorld(indices), control=makeWorld(untagged);
  const distance=(p:InspectionPose,target:{x:number;z:number})=>Math.hypot(p.feet.x-target.x,p.feet.z-target.z);
  function walk(p:InspectionPose, target:ReturnType<typeof project>, map=world) {
    const frames=Math.ceil(distance(p,target)*30/3.2), heights:number[]=[];
    for(let i=0;i<frames&&distance(p,target)>.12;i++){
      const before=p.feet, dx=target.x-before.x, dz=target.z-before.z;
      const next=stepInspection({...p,yaw:Math.atan2(dx,-dz)},keys,1/30,map);
      assert(Math.hypot(next.feet.x-before.x,next.feet.z-before.z)<.108,"ordinary walk only");
      heights.push(next.feet.y);
      p=next;
    }
    return {pose:p,heights,gap:distance(p,target)};
  }
  const start=beginDoorInspection(plan,frame,world);
  assert(start,"real residential exterior spawn is available");
  const waypoint=walk(start,project(detour));
  assert(waypoint.gap<.12,JSON.stringify(waypoint));
  const approach=walk(waypoint.pose,project(right));
  assert(approach.gap<.12,JSON.stringify(approach));
  const untreated=walk(approach.pose,project(middle),control);
  assert(untreated.gap>half,
    "with native render retained but owner treads stripped, untreated platform lip remains solid");
  const across=walk(approach.pose,project(left));
  assert(across.gap<.12,JSON.stringify({gap:across.gap,pose:across.pose,min:Math.min(...across.heights),max:Math.max(...across.heights)}));
  const back=walk(across.pose,project(right));
  assert(back.gap<.12,JSON.stringify({gap:back.gap,pose:back.pose}));
  for(const pass of [across,back]){
    assert(pass.pose.grounded&&Math.abs(pass.pose.feet.y-y)<.035,"returns to actual street height");
    assert(pass.heights.filter(h=>Math.abs(h-y-.18)<.001).length>200,"both trips stand on the true platform top");
    assert(pass.heights.some(h=>h>y+.025&&h<y+.15),"walking samples the physical apron before the platform");
  }
  // Exact browser-stalled pose: the old 2 mm above-grade apron edge could
  // block every small forward step while the native tread query was valid.
  const stuck=project({x:-45264.08985650926,z:14768.006277970175}), capturedYaw=-.34685234999253467;
  let onceBlocked=beginInspection(stuck.x,stuck.z,capturedYaw,world);
  assert(onceBlocked?.grounded&&Math.abs(onceBlocked.feet.y-y)<.001);
  for(let i=0;i<80;i++) onceBlocked=stepInspection(onceBlocked,keys,.009,world);
  const plantedTravel=Math.hypot(onceBlocked.feet.x-stuck.x,onceBlocked.feet.z-stuck.z);
  assert(plantedTravel>2.15&&onceBlocked.grounded&&Math.abs(onceBlocked.feet.y-y-.18)<.001,
    JSON.stringify({plantedTravel,feet:onceBlocked.feet}));
  let randomState=0xe5a7264b;
  const random=()=>{
    randomState=(Math.imul(randomState,1664525)+1013904223)>>>0;
    return randomState/2**32;
  };
  // Different position phases, mild approach angles and render frame
  // intervals at both ends; each run walks onto the slab and back to grade.
  const phaseWitnesses=[];
  for(const side of [-1,1]) for(let sample=0;sample<12;sample++){
    const lateral=aisle+(random()-.5)*1.3,
      outside=project(at(side*(half+1.65+random()*.45),lateral)),
      inside=project(at(side*(half-1.6-random()*.35),lateral+(random()-.5)*.30));
    let pose=beginInspection(outside.x,outside.z,0,world);
    assert(pose?.grounded);
    for(const [target,expectedY] of [[inside,y+.18],[outside,y]] as const){
      for(let i=0;i<185&&distance(pose,target)>.11;i++){
        const angle=Math.atan2(target.x-pose.feet.x,pose.feet.z-target.z),dt=sample===0?.009:.004+random()*.056;
        pose=stepInspection({...pose,yaw:angle},keys,dt,world);
      }
      const gap=distance(pose,target), feetY=pose.feet.y;
      assert(gap<=.11&&pose.grounded&&Math.abs(feetY-expectedY)<.001,
        JSON.stringify({side,sample,gap,feetY,expectedY}));
      phaseWitnesses.push(gap);
    }
  }
  const side=project(flank), flankStart=beginInspection(side.x,side.z,0,world);
  assert(flankStart,"closed flank has ordinary ground outside");
  const blocked=walk(flankStart,project(middle));
  assert(blocked.gap>6,"cannot bypass apron through the non-aisle slab wall or stalls");
  assert(ownerData);
  const treads=ownerData.inspectionStairTreads;
  assert(treads&&treads.length===3,"one rendered platform strip + two rendered aprons");
  const rendered=ownerData.structures;
  for(const [[a,b], part] of treads.map((range,part)=>[range,part] as const)){
    assert.equal(b-a,6,"each receipt points to exactly two rendered triangles");
    const v=[...rendered.indices.slice(a,b)].map(i=>rendered.positions[3*i+1]*SCALE);
    assert(Math.abs(Math.max(...v)-y-.18)<.001,"both physical aprons meet the actual visible slab height");
    if(part) assert(Math.min(...v)<y+.015,"outer rendered apron reaches the documented native street grade");
    else assert(Math.max(...v)-Math.min(...v)<.001,"the shared centre tread is the rendered flat top");
  }
  removeOwner.add(owner.key);
  const p=project(middle);
  assert.equal(world.ground(p.x,p.z,.26),undefined,"missing owner never grants invisible support");
  t.diagnostic(JSON.stringify({finePackets:tiles.size, noTreadStopsM:untreated.gap,
    forwardEndErrorM:across.gap, reverseEndErrorM:back.gap, blockedFlankM:blocked.gap,
    maxVisibleFootingM:Math.max(...across.heights),plantedTravelM:plantedTravel,
    approachLegs:phaseWitnesses.length,worstApproachEndErrorM:Math.max(...phaseWitnesses)}));
});
