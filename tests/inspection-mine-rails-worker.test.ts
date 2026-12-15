import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";
import type {TileGeometry} from "../src/geometry-core.ts";
import {createInspectionDetailCache} from "../src/inspection-detail-cache.ts";
import {beginInspection,INSPECTION_BODY,stepInspection,type InspectionPose} from "../src/inspection-locomotion.ts";
import {createInspectionNativeWorld} from "../src/inspection-native-world.ts";
import {inspectionHalo,inspectionTile} from "../src/inspection-view.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE} from "../src/planet.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import {finalSurfaceAt,type Tile} from "../src/world.ts";
import {nearbyWilderness} from "../src/wilderness.ts";

const site={x:-48508.49072508867,z:11652.718504769502,yaw:3.423257457053719,
  id:"ADVISOR-0126-ALDERWICK/COUNTRYSIDE/-190/45/0/ENTRANCE"};
const w={forward:true,back:false,left:false,right:false};
test("native 0.15 m mine rails support a checked ordinary step in straight, reverse and oblique walks",async t=>{
 const {x,z,yaw}=site;
 assert(nearbyWilderness(x,z,2,8).some(s=>s.code===site.id&&s.kind==="mine"));
 const c=Math.cos(yaw),s=Math.sin(yaw),metric=sourceUnitsPerMetreAt(z),frame=new LocalRenderFrame(x,z);
 const source=(a:number,b:number)=>({x:x+(a*c-b*s)*metric.x,z:z+(a*s+b*c)*metric.z});
 const local=(a:number,b:number)=>{const p=source(a,b),q=frame.sourceToRender(p.x,p.z);return {x:q.x*SCALE,z:q.z*SCALE};};
 const tiles=new Map<string,Tile>();
 for(const [a,b] of [[0,0],[-1.55,-4],[1.55,-4],[-1.55,-4.8],[1.55,-3.2],[0,-2],[0,.65]]){
  const p=source(a,b),tile=inspectionTile(p.x,p.z)!;
  for(const next of inspectionHalo(tile)!)tiles.set(next.key,next);
 }
 const owner=inspectionTile(x,z)!,keys=[...tiles.keys()],required=new Set(keys);
 const previous=Object.getOwnPropertyDescriptor(globalThis,"self"),fetchBefore=globalThis.fetch;
 type Packet={data?:TileGeometry;natural?:{surfaceVertices:number};error?:string};
 const packets:Packet[]=[];
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(packet:Packet){packets.push(packet);}}});
 globalThis.fetch=async (input,init)=>{
  const url=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);
  return url.protocol==="file:"?new Response(await readFile(url)):fetchBefore(input,init);
 };
 t.after(()=>{globalThis.fetch=fetchBefore;
  if(previous)Object.defineProperty(globalThis,"self",previous);else Reflect.deleteProperty(globalThis,"self");
 });
 const {renderTileJob}=await import("../src/tile-render-worker.ts");
 const actual=createInspectionDetailCache(),legacy=createInspectionDetailCache();
 const sizes:number[][]=[];
 for(const tile of tiles.values()){
  await renderTileJob({tile,kind:"detail"},performance.now());
  const packet=packets.pop();
  assert(packet?.natural&&packet.data&&(packet.natural.surfaceVertices||packet.data.inspectionTerrainTops?.length),packet?.error);
  if(tile.key===owner.key){
   const ranges=packet.data.inspectionRailTreads;
   assert.equal(ranges?.length,2,"only both actual rail top quads should become treads");
   for(const [start,end] of ranges!){
    assert.equal(end-start,6);
    const {positions:p,indices:i}=packet.data.detail;
    const pos=[...new Set(i.slice(start,end))].map(a=>[p[a*3]*SCALE,p[a*3+1]*SCALE,p[a*3+2]*SCALE]);
    const [short,long]=pos.flatMap((u,j)=>pos.slice(j+1).map(v=>Math.hypot(u[0]-v[0],u[2]-v[2]))).sort((a,b)=>a-b)
      .filter(a=>a>.01).filter((x,i,a)=>!i||Math.abs(x-a[i-1])>.001);
    assert.ok(Math.abs(short-.1)<.002&&Math.abs(long-6)<.01,JSON.stringify({short,long}));
    sizes.push([short,long,Math.min(...pos.map(p=>p[1])),Math.max(...pos.map(p=>p[1]))]);
   }
  }
  assert(actual.retain(tile.key,1,packet.natural.surfaceVertices,packet.data,required),tile.key);
  assert(legacy.retain(tile.key,1,packet.natural.surfaceVertices,{...packet.data,inspectionRailTreads:undefined},required),tile.key);
 }
 for(const _ of keys){actual.prepareOne(keys);legacy.prepareOne(keys);}
 assert(keys.every(key=>actual.get(key,1)&&legacy.get(key,1)),"same real ordinary/native fine packet rings in both variants");
 let omitOwner=false;
 const make=(cached:typeof actual)=>createInspectionNativeWorld({
  frame,index:tile=>omitOwner&&tile.key===owner.key?undefined:cached.get(tile.key,1),
  tileAtSource:p=>inspectionTile(p.x,p.z),neighbourhood:inspectionHalo,
  isDryWalkable:p=>{const q=finalSurfaceAt(p.x,p.z);return q.walkable&&q.water.kind==="none"&&q.deckHeight===null;},
 });
 const fixed=make(actual),baseline=make(legacy);
 const walk=(world:typeof fixed,from:ReturnType<typeof local>,to:ReturnType<typeof local>)=>{
  const dx=to.x-from.x,dz=to.z-from.z,len=Math.hypot(dx,dz),heading=Math.atan2(dx,-dz);
  let pose=beginInspection(from.x,from.z,heading,world);
  assert(pose,JSON.stringify({from,to}));
  const start=pose, yHistory:number[]=[], maxSteps=Math.ceil(len*30/INSPECTION_BODY.speedMps);
  let maxRise=0,still=0,peakStill=0;
  for(let n=0;n<maxSteps;n++){
   const next:InspectionPose=stepInspection(pose,w,1/30,world);
   maxRise=Math.max(maxRise,next.feet.y-pose.feet.y);
   if(Math.hypot(next.feet.x-pose.feet.x,next.feet.z-pose.feet.z)<.0001)still++;else still=0;
   peakStill=Math.max(peakStill,still);pose=next;yHistory.push(pose.feet.y);
  }
  return {distance:Math.hypot(pose.feet.x-start.feet.x,pose.feet.z-start.feet.z),remaining:Math.hypot(to.x-pose.feet.x,to.z-pose.feet.z),
    maxRise,peakStill,feet:pose.feet,grounded:pose.grounded,maxY:Math.max(...yHistory)-start.feet.y};
 };
 const left=local(-1.55,-4),right=local(1.55,-4);
 const old=walk(baseline,left,right);
 assert.ok(old.distance<.95&&old.remaining>2.05,"untagged baseline snags before the first rail");
 const routes=[walk(fixed,left,right),walk(fixed,right,left),walk(fixed,local(-1.55,-4.8),local(1.55,-3.2))];
 for(const r of routes){
  assert.ok(r.remaining<.18&&r.maxY>.12&&r.maxY<.18&&r.maxRise<=.30&&r.peakStill===0&&r.grounded,
    "both rails must be stepped over without teleporting or jumping "+JSON.stringify(r));
 }
 const portal=walk(fixed,local(0,-2),local(0,.65));
 assert.ok(portal.remaining>.45,"the native closed entrance remains a solid wall, not an authorised interior");
 const rail=local(.6,-4);omitOwner=true;
 assert.equal(fixed.ground(rail.x,rail.z,INSPECTION_BODY.radiusM),undefined,"hold when the owner tile is not prepared");
 t.diagnostic(JSON.stringify({site:site.id,tiles:keys.length,sizes,old,routes,portal}));
});
