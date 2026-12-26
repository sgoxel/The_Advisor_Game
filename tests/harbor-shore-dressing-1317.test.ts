import assert from "node:assert/strict";
import test from "node:test";
import {readFile} from "node:fs/promises";
import {captureInspectionTileSource,createInspectionDetailCache} from "../src/inspection-detail-cache.ts";
import {inspectionTile} from "../src/inspection-view.ts";
import {finalSurfaceAt,finalSurfaceLocalSlopeAt,WORLD_SEED} from "../src/world.ts";
import {countryAt} from "../src/geography.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
import {themedArtGeometry} from "../src/themed-art-geometry.ts";
import {HARBOR_SHORE_COUNTRY,HARBOR_SHORE_ID,HARBOR_SHORE_SEED,HARBOR_SHORE_TILE,HARBOR_SHORE_SIZE,HARBOR_SHORE_NODE,HARBOR_SHORE_SLOT,HARBOR_SHORE_WITNESS,harborShoreNear,certifyHarborShore} from "../src/harbor-shore-dressing.ts";
import type {TileGeometry} from "../src/geometry-core.ts";

test("actual Harbor0 road end to existing coast witness is a dry same-country sampled corridor, not a new pier",()=>{
 assert.equal(WORLD_SEED,HARBOR_SHORE_SEED);
 const a=HARBOR_SHORE_NODE,b=HARBOR_SHORE_WITNESS,m=sourceUnitsPerMetreAt(a.z),distance=Math.hypot((b.x-a.x)/m.x,(b.z-a.z)/m.z),steps=Math.ceil(distance/2);
 assert(distance>720&&distance<725);for(let i=0;i<=steps;i++){const t=i/steps,x=a.x+(b.x-a.x)*t,z=a.z+(b.z-a.z)*t,s=finalSurfaceAt(x,z);assert(s.walkable&&s.water.kind==="none"&&s.deckHeight===null&&countryAt(x,z)?.code===HARBOR_SHORE_COUNTRY);assert(finalSurfaceLocalSlopeAt(x,z)<.015);}
 const n=sourceUnitsPerMetreAt(b.z),gap=Math.hypot((HARBOR_SHORE_SLOT.x-b.x)/n.x,(HARBOR_SHORE_SLOT.z-b.z)/n.z);
 assert(gap>5.6&&gap<5.7,"fixture beside the known shore approach, not in it");
});
test("native current fine terrain packet admits one grounded static bench, stock renderer, no other owner or support",async t=>{
 const a=HARBOR_SHORE_SLOT,tile=inspectionTile(a.x,a.z)!;assert.equal(tile.key,HARBOR_SHORE_TILE);assert(harborShoreNear(WORLD_SEED,tile,a));assert(!harborShoreNear("foreign",tile,a));
 assert(!harborShoreNear(WORLD_SEED,tile,{x:a.x+2,z:a.z}));
 const old=Object.getOwnPropertyDescriptor(globalThis,"self"),oldFetch=globalThis.fetch;
 type Packet={data?:TileGeometry;natural?:{replaced:boolean;surfaceVertices:number};error?:string};let packet:Packet|undefined;
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(q:Packet){packet=q;}}});globalThis.fetch=async u=>{const q=typeof u==="string"?new URL(u):u instanceof URL?u:new URL(u.url);if(q.protocol!=="file:")throw Error("offline fixture");return new Response(await readFile(q));};
 t.after(()=>{globalThis.fetch=oldFetch;if(old)Object.defineProperty(globalThis,"self",old);else Reflect.deleteProperty(globalThis,"self");});
 const {renderTileJob}=await import("../src/tile-render-worker.ts");await renderTileJob({tile,kind:"detail",includeResidenceInteriorSources:true},performance.now());
 const p=packet as Packet|undefined;assert(p?.data&&p.natural,p?.error);const top=p.natural.replaced?p.natural.surfaceVertices:0;
 assert.equal(p.data.terrain.indices.length,30);
 const captured=captureInspectionTileSource(top,p.data,tile.key)!;assert(captured);
 const cache=createInspectionDetailCache();assert(cache.retainCaptured(tile.key,1,captured,new Set([tile.key])));cache.prepareOne([tile.key]);
 const index=cache.get(tile.key,1)!;assert(index);assert(!index.hasDecks&&!index.hasTreads);
 let samples=0;const native={support:(x:number,z:number)=>{samples++;return index.support(x,z)},obstacles:index.obstacles};
 const prop=certifyHarborShore(WORLD_SEED,tile,1,native)!;assert(prop);assert.equal(samples,9);
 assert.equal(prop.id,HARBOR_SHORE_ID);assert.deepEqual([prop.x,prop.z,prop.yaw],[a.x,a.z,a.yaw]);assert(Math.abs(prop.y-HARBOR_SHORE_SIZE[1]/2-.0802)<.001);
 const mesh=themedArtGeometry(prop.art)!;assert.equal(mesh.triangles,180);assert.deepEqual(mesh.sizeM,[1.5,.86,.53]);
 assert.equal(certifyHarborShore(WORLD_SEED,tile,1,{...native,support:()=>undefined}),undefined);
 assert.equal(certifyHarborShore(WORLD_SEED,tile,1,{...native,obstacles:()=>undefined}),undefined);
 assert.equal(certifyHarborShore(WORLD_SEED,tile,1,{...native,obstacles:()=>[{minX:0,maxX:1,minY:0,maxY:1,minZ:0,maxZ:1}]}),undefined);
 assert.equal(certifyHarborShore("foreign",tile,1,native),undefined);
 assert.equal(certifyHarborShore(WORLD_SEED,{...tile,key:"foreign"},1,native),undefined);
 assert.equal(certifyHarborShore(WORLD_SEED,tile,0,native),undefined);
 assert.deepEqual(certifyHarborShore(WORLD_SEED,tile,2,native),prop,"same seed/native owner stable id");
});
