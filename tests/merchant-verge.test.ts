import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {buildTile} from "../src/geometry.ts";
import {WORLD_SEED} from "../src/config.ts";
import {featuresFor,tileForPosition,finalSurfaceAt,intercityRoadFootprintClearance,WORLD_SIZE} from "../src/world.ts";
import {nativeMerchantVerge,confirmMerchantVergeTerrain} from "../src/merchant-verge.ts";
import type {TileGeometry} from "../src/geometry-core.ts";
import {captureInspectionTileSource} from "../src/inspection-detail-cache.ts";
import {buildInspectionNativeIndex} from "../src/inspection-native-index.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M} from "../src/planet.ts";
import {roads,roadDistanceAt} from "../src/geography.ts";
import {roadWidthM,ROAD_SHOULDER_M} from "../src/road-dimensions.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";

const isDelivery=(p:{id:string})=>p.id.includes(',"market-delivery-v1",');
const tile=tileForPosition(-45263.325092217536,14767.238452256632,17);
const pos=(i:number)=>tileForPosition(tile.minX+1,tile.minZ+1+i,17);
test("only the real market-access carrier contributes one static barrel to its native owner packet",()=>{
 const geo=buildTile(tile,{fpsFoliage:true}),stock=geo.structures;
 const rows=geo.streetDressing?.filter(isDelivery)??[];
 assert.equal(rows.length,1);
 const [p]=rows;
 assert.match(p.id,/\/street\/26\//);
 assert.match(p.ownerCode,/\/PLOT\/MARKET$/);
 assert.match(p.routeCode,/\/path\/.*\/PLOT\/MARKET$/);
 assert.equal(p.physics,"static-dressing");
 assert.equal(p.model.family,"medieval");assert.equal(p.model.kind,"barrel");
 assert.equal(tileForPosition(p.x,p.z,17).key,tile.key);
 assert(Math.abs(p.x+45263.325092217536)<1e-9&&Math.abs(p.z-14767.238452256632)<1e-9);
 const surface=finalSurfaceAt(p.x,p.z);
 assert.equal(surface.groundHeight,p.y);assert.equal(surface.water.kind,"none");
 assert.deepEqual(buildTile(tile).streetDressing?.filter(isDelivery),rows);
 assert.equal((buildTile(pos(2)).streetDressing??[]).some(isDelivery),false);
 const street=featuresFor(tile).find(f=>f.kind==="street"&&f.code.includes("/street/26/"))!;
 const input={seed:WORLD_SEED,tile,street,paving:{mesh:stock,start:0,end:0},stock:[stock],existing:[]};
 assert.equal(nativeMerchantVerge(input),undefined,"empty actual pavement must fail closed");
 assert.equal(nativeMerchantVerge({...input,street:{...street,code:street.code+"-unknown"}}),undefined);
 const missing={...geo,streetDressing:rows,terrain:{...geo.terrain,indices:new Uint32Array()}};
 confirmMerchantVergeTerrain(tile,missing,0);
 assert.deepEqual(missing.streetDressing,[],"a descriptor cannot publish without actual final terrain");
});
test("final worker terrain supports all five barrel contacts and retains the stock approach",async t=>{
 const savedSelf=Object.getOwnPropertyDescriptor(globalThis,"self"),savedFetch=globalThis.fetch;
 let packet:{data?:TileGeometry;natural?:{surfaceVertices:number};error?:string}|undefined;
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(d:typeof packet){packet=d;}}});
 globalThis.fetch=async input=>{
  const u=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);
  if(u.protocol!=="file:")throw Error("CPU only");
  return new Response(await readFile(u));
 };
 t.after(()=>{if(savedSelf)Object.defineProperty(globalThis,"self",savedSelf);else Reflect.deleteProperty(globalThis,"self");globalThis.fetch=savedFetch;});
 const {renderTileJob}=await import("../src/tile-render-worker.ts");
 await renderTileJob({tile,kind:"detail"},performance.now());
 assert(packet?.data&&packet.natural,packet?.error);
 const rows=packet.data.streetDressing?.filter(isDelivery)??[];
 assert.equal(rows.length,1);
 const [p]=rows,native=captureInspectionTileSource(packet.natural.surfaceVertices,packet.data);
 assert(native);
 const index=buildInspectionNativeIndex(...native.layerArgs);
 assert(index);
 const metres=sourceUnitsPerMetreAt(p.z),frame=new LocalRenderFrame(tile.minX+1,tile.minZ+1),c=Math.cos(p.yaw),s=Math.sin(p.yaw);
 for(const [x,z] of [[0,0],[-.28,-.28],[-.28,.28],[.28,-.28],[.28,.28]]){
   const q=frame.sourceToRender(p.x+(x*c+z*s)*metres.x,p.z+(-x*s+z*c)*metres.z);
   const hit=index.support(q.x*M,q.z*M);
   assert(hit?.walkable&&Math.abs(hit.heightM-p.y)<.004,JSON.stringify({x,z,hit}));
 }
 const route=frame.sourceToRender(-45263.157539476066,14767.312037696869),hit=index.support(route.x*M,route.z*M);
 assert(hit?.walkable&&Math.abs(hit.heightM-p.y)<.004);
 assert(Math.hypot((p.x+45263.157539476066)/metres.x,(p.z-14767.312037696869)/metres.z)>2.5);
});

test("one bounded intercity query agrees with the original exhaustive width/shoulder veto",t=>{
 const padding=ROAD_SHOULDER_M+.55+.65;
 const bay={x:-45263.325092217536,z:14767.238452256632};
 const selected=[4,6,8].flatMap(w=>{
  const candidates=roads.filter(r=>roadWidthM(r)===w);
  return candidates.length?[candidates[0],candidates[Math.floor(candidates.length/2)]]:[];
 });
 const probes=[bay,{x:WORLD_SIZE/2-.03,z:bay.z},{x:-WORLD_SIZE/2+.03,z:bay.z},
   ...selected.flatMap(r=>{
     const a=r.centerline?.[Math.floor(r.centerline.length/2)]??{x:r.fromX,z:r.fromZ};
     const u=sourceUnitsPerMetreAt(a.z);
     return [[0,0],[roadWidthM(r)/2+padding-.15,0],[roadWidthM(r)/2+padding+.15,0],
       [0,-8],[9,3],[50,-50]].map(([x,z])=>({x:a.x+x*u.x,z:a.z+z*u.z}));
   })];
 let maxLocal=0,clear=0,blocked=0;
 for(const p of probes){
  const exact=!roads.some(r=>{
   if(r.maxZ<p.z-20/M||r.minZ>p.z+20/M)return false;
   const limit=(roadWidthM(r)/2+padding)/M;
   return roadDistanceAt(p.x,p.z,r,limit)<limit;
  });
  const actual=intercityRoadFootprintClearance(p.x,p.z,padding);
  assert(actual.valid,JSON.stringify({p,actual}));
  assert.equal(actual.clear,exact,JSON.stringify({p,actual,exact}));
  assert.deepEqual(intercityRoadFootprintClearance(p.x+WORLD_SIZE,p.z,padding),actual);
  maxLocal=Math.max(maxLocal,actual.candidateCount);
  if(actual.clear)clear++;else blocked++;
 }
 assert.equal(intercityRoadFootprintClearance(bay.x,bay.z,padding).clear,true);
 assert(clear>0&&blocked>0&&maxLocal<roads.length);
 assert.equal(intercityRoadFootprintClearance(bay.x,bay.z,-1).valid,false);
 assert.equal(intercityRoadFootprintClearance(bay.x,Infinity,padding).clear,false);
 assert.equal(intercityRoadFootprintClearance(bay.x,bay.z,6).clear,false);
 t.diagnostic(JSON.stringify({worldRoads:roads.length,probes:probes.length,clear,blocked,maxLocal,
  bay:intercityRoadFootprintClearance(bay.x,bay.z,padding)}));
});
