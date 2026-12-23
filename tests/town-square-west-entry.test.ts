import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";
import {WORLD_SEED} from "../src/config.ts";
import {places} from "../src/geography.ts";
import type {TileGeometry} from "../src/geometry-core.ts";
import {captureInspectionTileSource} from "../src/inspection-detail-cache.ts";
import {beginInspection, stepInspection, type InspectionPose} from "../src/inspection-locomotion.ts";
import {buildInspectionNativeIndex} from "../src/inspection-native-index.ts";
import {createInspectionNativeWorld} from "../src/inspection-native-world.ts";
import {inspectionHalo, inspectionTile} from "../src/inspection-view.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M} from "../src/planet.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import {settlementExteriorFor} from "../src/settlement-exterior.ts";
import {westSquareEntryPlan} from "../src/town-square-west-entry.ts";
import {featuresFor,finalSurfaceAt,type Tile} from "../src/world.ts";

const squareSource={x:-45266.736861413425,z:14762.994830751933};
const provenCurb={x:-45266.19614403704,z:14764.214058602587};
const tile=inspectionTile(squareSource.x,squareSource.z)!;
const square=featuresFor(tile).find(x=>x.kind==="park"&&x.label==="square"&&x.name==="Town Square")!;
assert(square);
const place=places.find(p=>p.id==="0/0/1"&&p.name==="Falconcross")!;
const plan=settlementExteriorFor(place);
const w=square.widthM!/2,d=square.depthM!/2,{y,yawRad}=square;
const frame=new LocalRenderFrame(provenCurb.x,provenCurb.z);
const scale=sourceUnitsPerMetreAt(square.z),c=Math.cos(yawRad!),s=Math.sin(yawRad!);
const at=(x:number,z:number)=>({x:square.x+(x*c+z*s)*scale.x,z:square.z+(-x*s+z*c)*scale.z});
const project=(p:{x:number;z:number})=>{const r=frame.sourceToRender(p.x,p.z);return {x:r.x*M,z:r.z*M};};
type Index=NonNullable<ReturnType<typeof buildInspectionNativeIndex>>;
async function loadNative(){
  const tiles=new Map<string,Tile>();
  for(const p of [provenCurb,at(-w-2,0),at(-w+1.25,0),at(-w,3),at(-w,-3),at(0,d+1.5),at(0,-d-1.5),at(w+1.5,0)])
    for(const q of inspectionHalo(inspectionTile(p.x,p.z)!)!)tiles.set(q.key,q);
  const self=Object.getOwnPropertyDescriptor(globalThis,"self"),before=globalThis.fetch;
  type Reply={data?:TileGeometry;natural?:{surfaceVertices:number};error?:string};
  let packet:Reply|undefined;
  Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(p:Reply){packet=p;}}});
  globalThis.fetch=async input=>{
    const u=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);
    if(u.protocol!=="file:")throw new Error("CPU evidence is offline");
    return new Response(await readFile(u));
  };
  const indices=new Map<string,Index>(),untagged=new Map<string,Index>();
  let owner:TileGeometry|undefined;
  try{
    const {renderTileJob}=await import("../src/tile-render-worker.ts");
    for(const [key,q] of tiles){
      packet=undefined;
      await renderTileJob({tile:q,kind:"detail"},performance.now());
      const p=packet as Reply|undefined;
      assert(p?.data&&p.natural,p?.error);
      const layers=captureInspectionTileSource(p.natural.surfaceVertices,p.data);
      assert(layers);
      const index=buildInspectionNativeIndex(...layers.layerArgs);
      assert(index,key);indices.set(key,index);
      if(key!==tile.key)untagged.set(key,index);
      else{
        owner=p.data;
        const without=captureInspectionTileSource(p.natural.surfaceVertices,{...p.data,inspectionStairTreads:undefined});
        assert(without);
        const noTreads=buildInspectionNativeIndex(...without.layerArgs);
        assert(noTreads);untagged.set(key,noTreads);
      }
    }
  }finally{
    globalThis.fetch=before;
    if(self)Object.defineProperty(globalThis,"self",self);else Reflect.deleteProperty(globalThis,"self");
  }
  const world=(map:Map<string,Index>)=>createInspectionNativeWorld({frame,index:q=>map.get(q.key),
    tileAtSource:p=>inspectionTile(p.x,p.z),neighbourhood:inspectionHalo,
    isDryWalkable(p){const q=finalSurfaceAt(p.x,p.z);return q.walkable&&q.water.kind==="none"&&q.deckHeight===null;}});
  assert(owner);
  return {world:world(indices),control:world(untagged),owner,tiles:tiles.size};
}
let work:ReturnType<typeof loadNative>|undefined;
const native=()=>work??=loadNative();
const keys={forward:true,back:false,left:false,right:false};
function walk(p:InspectionPose,target:{x:number;z:number},world:Awaited<ReturnType<typeof native>>["world"],dt=1/30){
  const gap=()=>Math.hypot(p.feet.x-target.x,p.feet.z-target.z);
  const feet=[] as number[];
  for(let i=0,limit=Math.ceil(gap()/(3.2*dt))+40;i<limit&&gap()>.095;i++){
    const a=p.feet;
    p=stepInspection({...p,yaw:Math.atan2(target.x-a.x,a.z-target.z)},keys,dt,world);
    assert(Math.hypot(p.feet.x-a.x,p.feet.z-a.z)<=3.2*dt+.001,"normal forward input only");
    assert(p.grounded,"physical route never hovers or falls");
    feet.push(p.feet.y);
  }
  return {pose:p,gap:gap(),feet};
}

test("Falconcross west ramp and actual first landing support a grounded normal return",async t=>{
  const {world,owner,tiles}=await native();
  const tags=owner.inspectionStairTreads;
  assert.equal(tags?.length,2,"exactly the rendered ramp and landing, not the surrounding park fan");
  const heights=tags!.map(([a,b])=>{
    assert.equal(b-a,6);
    return [...owner.structures.indices.slice(a,b)].map(v=>owner.structures.positions[3*v+1]*M);
  });
  assert.ok(Math.min(...heights[0])<y-.0255&&Math.max(...heights.flat())<y+.071);
  assert.ok(heights[1].every(h=>Math.abs(h-y-.07)<.001));
  const start=beginInspection(0,0,0,world);assert(start?.grounded);
  const curb=project(at(-w-1.8,0)),landing=project(at(-w+1.36,0));
  const atCurb=walk(start,curb,world);
  assert(atCurb.gap<=.095);
  const legs=[];
  for(const dt of [1/30,.009]){
    const into=walk(atCurb.pose,landing,world,dt);
    assert(into.gap<=.095&&Math.abs(into.pose.feet.y-y-.07)<.001,JSON.stringify(into));
    assert(into.feet.some(h=>h>y+.009&&h<y+.059));
    const out=walk(into.pose,curb,world,dt);
    assert(out.gap<=.095&&Math.abs(out.pose.feet.y-y)<.001,JSON.stringify(out));
    assert(out.feet.some(h=>h>y+.009&&h<y+.059));
    const home=walk(out.pose,{x:0,z:0},world,dt);
    assert(home.gap<=.095&&Math.abs(home.pose.feet.y-y)<.001,JSON.stringify(home));
    legs.push({dt,forwardError:into.gap,returnError:out.gap,originalCurbError:home.gap,
      landingY:into.pose.feet.y,curbY:out.pose.feet.y});
  }
  t.diagnostic(JSON.stringify({tiles,legs}));
});

test("the exact plaza keeps other flanks and stalls solid and rejects unsupported west entries",async t=>{
  const {world,control,owner}=await native();
  assert(westSquareEntryPlan(WORLD_SEED,plan,square,tile,finalSurfaceAt));
  assert.equal(westSquareEntryPlan("ADVISOR-0126-KERRAN",plan,square,tile,finalSurfaceAt),undefined);
  assert.equal(westSquareEntryPlan(WORLD_SEED,plan,{...square,code:square.code+"/different"},tile,finalSurfaceAt),undefined);
  assert.equal(westSquareEntryPlan(WORLD_SEED,plan,square,tile,(x,z)=>({...finalSurfaceAt(x,z),walkable:false})),undefined);
  assert.equal(westSquareEntryPlan(WORLD_SEED,plan,square,tile,(x,z)=>({...finalSurfaceAt(x,z),groundHeight:y+.015})),undefined);
  const checks=[[-w-1.8,0,-w+1.36,0],[-w-1.8,-2.4,-w+1.36,-2.4],[-w-1.8,2.4,-w+1.36,2.4],
    [0,d+1.5,0,d-2],[0,-d-1.5,0,-d+2],[w+1.5,0,w-2,0]];
  const gaps=checks.map(([x,z,xx,zz],i)=>{
    const q=project(at(x,z)),map=i===0?control:world,start=beginInspection(q.x,q.z,0,map);
    assert(start?.grounded);
    const r=walk(start,project(at(xx,zz)),map);
    assert(r.gap>1.3,JSON.stringify({i,x,z,xx,zz,gap:r.gap}));
    assert.ok(Math.abs(r.pose.feet.y-y)<.004);
    return r.gap;
  });
  assert.equal(owner.civicDressing?.filter(p=>p.owner===square.code&&p.zone==="square").length,4);
  t.diagnostic(JSON.stringify({gaps}));
});
