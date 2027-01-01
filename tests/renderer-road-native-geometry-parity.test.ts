/** Explicit opt-in actual emitted native geometry A/B replay, one SEED/process.
 * ADVISOR_NATIVE_ROAD_GEOMETRY_SEED=ADVISOR-0126-ALDERWICK or ADVISOR-0126-KERRAN
 * node --experimental-strip-types --test --test-concurrency=1 tests/renderer-road-native-geometry-parity.test.ts
 *
 * Normal candidate rendering uses the production lazy registry/cache. A scoped
 * test-only bypass is installed for legacy/refusal and restored in finally;
 * refused lookups always use unchanged legacy. A mismatch terminates replay.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {createHash,type Hash} from "node:crypto";
import {readFile} from "node:fs/promises";
import type {Tile} from "../src/world-core.ts";
import type {TileGeometry} from "../src/geometry-core.ts";
const seed=process.env.ADVISOR_NATIVE_ROAD_GEOMETRY_SEED;
const supported=seed==="ADVISOR-0126-ALDERWICK"||seed==="ADVISOR-0126-KERRAN";
type Accounting={arrays:number;bytes:number};
const frame=(hash:Hash,value:string)=>{const b=Buffer.from(value,"utf8");const n=Buffer.allocUnsafe(4);n.writeUInt32LE(b.length);hash.update(n).update(b);};
/** Canonically hash ALL geometry object fields, metadata, nested arrays and
 * exact native typed-array bytes, with explicit type/length/order framing.
 * Never round coordinates, ignore signed zero, or silently omit a field. */
function writeExact(hash:Hash,value:unknown,accounting:Accounting,ancestors=new Set<object>()){
 if(value===null){frame(hash,"null");return;}
 if(value===undefined){frame(hash,"undefined");return;}
 if(typeof value==="number"){frame(hash,"number");const b=Buffer.allocUnsafe(8);b.writeDoubleLE(value);hash.update(b);return;}
 if(typeof value==="string"||typeof value==="boolean"||typeof value==="bigint"){frame(hash,typeof value);frame(hash,String(value));return;}
 if(typeof value!=="object")throw Error("Unsupported emitted metadata type");
 if(ArrayBuffer.isView(value)){
  frame(hash,value.constructor.name);frame(hash,String(value.byteLength));
  hash.update(Buffer.from(value.buffer,value.byteOffset,value.byteLength));accounting.arrays++;accounting.bytes+=value.byteLength;return;
 }
 if(value instanceof ArrayBuffer){frame(hash,"ArrayBuffer");frame(hash,String(value.byteLength));hash.update(Buffer.from(value));accounting.arrays++;accounting.bytes+=value.byteLength;return;}
 if(ancestors.has(value))throw Error("Cyclic emitted metadata");ancestors.add(value);
 try{
  if(Array.isArray(value)){
   frame(hash,"array");frame(hash,String(value.length));
   for(let i=0;i<value.length;i++){frame(hash,Object.hasOwn(value,i)?"slot":"hole");if(Object.hasOwn(value,i))writeExact(hash,value[i],accounting,ancestors);}
   const extra=Object.keys(value).filter(k=>!(String(Number(k))===k&&Number.isSafeInteger(Number(k))&&Number(k)>=0&&Number(k)<value.length)).sort();frame(hash,String(extra.length));
   for(const k of extra){frame(hash,k);writeExact(hash,(value as unknown as Record<string,unknown>)[k],accounting,ancestors);}
  }else if(value instanceof Map){frame(hash,"map");frame(hash,String(value.size));for(const [k,v] of value){writeExact(hash,k,accounting,ancestors);writeExact(hash,v,accounting,ancestors);}}
  else if(value instanceof Set){frame(hash,"set");frame(hash,String(value.size));for(const v of value)writeExact(hash,v,accounting,ancestors);}
  else{
   const proto=Object.getPrototypeOf(value);if(proto!==Object.prototype&&proto!==null)throw Error("Unsupported emitted metadata object: "+value.constructor?.name);
   const keys=Object.keys(value).sort();frame(hash,"object");frame(hash,String(keys.length));
   for(const k of keys){frame(hash,k);writeExact(hash,(value as Record<string,unknown>)[k],accounting,ancestors);}
  }
 }finally{ancestors.delete(value);}
}
function digest(v:unknown){const hash=createHash("sha256"),accounting={arrays:0,bytes:0};writeExact(hash,v,accounting);return {sha256:hash.digest("hex"),...accounting};}
type Reply={tile:Tile;kind:string;jobKey?:string;data?:TileGeometry;error?:string;precision?:unknown;vegetation?:unknown;
 natural?:{replaced:boolean;leaves:number;samples:number;surfaceVertices:number;cpuScratchBytesEstimated?:number;foundationSource?:string};continuity?:Record<string,unknown>;timing?:unknown};
function snapshot(reply:Reply){
 assert.ok(reply.data&&reply.natural);
 const data=reply.data,fields=Object.fromEntries(Object.entries(data).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,digest(v)]));
 // Geometry object is hashed recursively in full, including all metadata:
 // native bridge/top/shell, crop/paint, doors, glow/interior arrays, optional
 // layers. Only non-content worker instrumentation outside data excluded.
 const n=reply.natural,c=reply.continuity;
 const metadata={tile:reply.tile,kind:reply.kind,jobKey:reply.jobKey,precision:reply.precision,vegetation:reply.vegetation,
  natural:{replaced:n.replaced,leaves:n.leaves,samples:n.samples,surfaceVertices:n.surfaceVertices},
  continuity:c&&{seed:c.seed,revision:c.revision,coarseRoadRegistry:c.coarseRoadRegistry,corridor:c.corridor,limits:c.limits}};
 return {data:digest(data),fields,metadata:digest(metadata),
  packet:digest({data,metadata}),bridgeTops:data.inspectionBridgeTops??[]};
}
test("actual native detail geometry and metadata exact A/B parity with legacy fallback",{skip:!seed},async t=>{
 assert.ok(seed&&supported,"choose an actual supported SEED");
 const g=globalThis as typeof globalThis&{__ADVISOR_SEED__:string};
 g.__ADVISOR_SEED__=seed;
 const {WORLD_SEED}=await import("../src/config.ts");assert.equal(WORLD_SEED,seed);
 const {roads,roadJunctions,places}=await import("../src/geography.ts");
 const {siteAccessRoads}=await import("../src/sites.ts");
 const {roadFragmentsInBounds}=await import("../src/continuity-corridor.ts");
 const {rendererRoadRegistry,rendererRoadFragmentsInBounds,rendererRoadFragmentLookupStats,rendererRoadReplayStatsForTest,installRendererRoadReplayModeForTest}=await import("../src/renderer-road-registry.ts");
 const {tileForPosition,finalSurfaceAt}=await import("../src/world-core.ts");
 const {landformCell}=await import("../src/wilderness-terrain.ts");
 const {SOURCE_PRESENTATION_WIDTH:W,wrapSourceX}=await import("../src/planet.ts");
 const all=Object.freeze([...roads,...siteAccessRoads]);
 assert.ok(Object.isFrozen(rendererRoadRegistry)&&rendererRoadRegistry.length===all.length&&rendererRoadRegistry.every((r,i)=>r===all[i]),"shared registry identity/order differs");
 assert.equal(rendererRoadFragmentLookupStats().builds,0,"index must stay lazy");
 const H=W/2,k=seed.endsWith("KERRAN"),tiles:{category:string;tile:Tile}[]=[],keys=new Set<string>();
 const add=(category:string,x:number,z:number,level:number)=>{const tile=tileForPosition(wrapSourceX(x),z,level);if(!keys.has(tile.key)){keys.add(tile.key);tiles.push({category,tile});}};
 // Bounded actual junction/city candidates; choose the road-rich native L17
 // owner address by exact legacy fragment count, without native tile builds.
 const junctions=[...roadJunctions.slice(0,10),...places.filter(p=>p.kind==="city").slice(0,2)];
 const rich=junctions.map(p=>{const tile=tileForPosition(p.x,p.z,17);return {tile,owner:p.code,count:[...roadFragmentsInBounds(all,tile.minX,tile.minZ,tile.size)].length};}).sort((a,b)=>b.count-a.count||a.tile.key.localeCompare(b.tile.key))[0];
 assert.ok(rich&&rich.count>=2,"no actual road-rich source tile in bounded junction candidates");
 add("road-rich",rich.tile.minX+1,rich.tile.minZ+1,17);
 // Prior exact source-owned bridge witness; derive actual current SEED centre,
 // validate its source deck before preparing either LOD native packet.
 const bridgeCode=seed+"/macro-roads-v2/ROAD/"+(k?"0/3/0~0/3/0/4":"0/0/0/0~0/0/2/2"),bridge=roads.find(r=>r.code===bridgeCode),
  frag=k?5:4,first=k?30:49,last=k?38:56;
 assert.ok(bridge?.centerline&&bridge.centerline.length>frag+1);
 const ba=bridge.centerline[frag],bb=bridge.centerline[frag+1],dx=wrapSourceX(bb.x-ba.x),dz=bb.z-ba.z,n=Math.ceil(Math.hypot(dx,dz)),u=(first+last+1)/2/n,
  bx=wrapSourceX(ba.x+dx*u),bz=ba.z+dz*u,deck=finalSurfaceAt(bx,bz);
 assert.equal(n,k?346:209);assert.ok(deck.water.kind==="river"&&deck.deckHeight!==null&&deck.contributingModifierIds.includes(bridgeCode));
 add("bridge-L17",bx,bz,17);add("bridge-L16",bx,bz,16);
 // Real seam crossing when present; otherwise actual road-nearest seam
 // latitude, explicitly no road-crossing claim.
 let seam:{road:string;z:number}|null=null,nearest={road:"",z:0,absX:-1};
 outer:for(const r of all){for(let i=0;i<(r.centerline?.length??0);i++){
  const p=r.centerline![i],x=wrapSourceX(p.x);if(Math.abs(x)>nearest.absX)nearest={road:r.code,z:p.z,absX:Math.abs(x)};
  if(i){const a=r.centerline![i-1],ax=wrapSourceX(a.x);if(Math.abs(x-ax)>H){
   const d=wrapSourceX(x-ax),edge=d>0?H:-H,f=(edge-ax)/d;
   if(f>=0&&f<=1){seam={road:r.code,z:a.z+(p.z-a.z)*f};break outer;}
  }}
 }}
 const z=(seam??nearest).z;assert.ok(seam||nearest.absX>=0);
 add(seam?"seam-west-crossing":"seam-west-no-crossing",-H+1,z,17);
 add(seam?"seam-east-crossing":"seam-east-no-crossing",H-1,z,17);
 const cliff=landformCell(k?-123:-191,k?53:42);assert.ok(cliff?.kind==="cliff");
 add("wilderness",cliff.x,cliff.z,17);
 assert.ok(tiles.length>=5&&tiles.length<=6);
 console.log("NATIVE_ROAD_PARITY_PLAN",JSON.stringify({seed,registryRoads:rendererRoadRegistry.length,roadRichCandidates:rich.count,seamCrossing:!!seam,tiles,excludedInstrumentation:["timing","natural.cpuScratchBytesEstimated","natural.foundationSource","continuity dynamic counters/cache bytes"]}));
 const previous=Object.getOwnPropertyDescriptor(globalThis,"self"),oldFetch=globalThis.fetch;
 let reply:Reply|undefined;
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(msg:Reply){reply=msg;}}});
 globalThis.fetch=async input=>{
  const url=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);
  if(url.protocol!=="file:")throw new Error("External asset fetch forbidden");
  return new Response(await readFile(url));
 };
 t.after(()=>{globalThis.fetch=oldFetch;if(previous)Object.defineProperty(globalThis,"self",previous);else Reflect.deleteProperty(globalThis,"self");});
 const {renderTileJob}=await import("../src/tile-render-worker.ts");
 const {ASSET_URLS,assetMesh}=await import("../src/asset-meshes.ts");
 // Both full-registry consumers use the same module-owned production cache.
 const totals={tiles:0,bridgeTopCount:0};
 async function render(tile:Tile,mode:"legacy"|"index"|"forced-fallback"){
  let restore:(()=>void)|undefined;
  if(mode!=="index")restore=installRendererRoadReplayModeForTest(mode);
  try{
   reply=undefined;await renderTileJob({tile,kind:"detail"},performance.now());
   const packet=reply as Reply|undefined;assert.ok(packet?.data,packet?.error);assert.equal(packet.tile.key,tile.key);assert.equal(packet.kind,"detail");
   assert.ok(Object.keys(ASSET_URLS).every(name=>!!assetMesh(name)),"actual local asset registry incomplete; fallback geometry not accepted");
   return snapshot(packet);
  }finally{restore?.();reply=undefined;}
 }
 let fallbackExercised=false;
 for(const {category,tile} of tiles){
  const before=await render(tile,"legacy"),previousStats=rendererRoadFragmentLookupStats(),after=await render(tile,"index"),afterStats=rendererRoadFragmentLookupStats();
  assert.deepEqual(after.fields,before.fields,"native geometry field/array metadata differs: "+tile.key);
  assert.deepEqual(after.metadata,before.metadata,"deterministic worker metadata differs: "+tile.key);
  assert.equal(after.packet.sha256,before.packet.sha256,"complete packet content differs: "+tile.key);
  assert.ok(afterStats.indexedQueries>previousStats.indexedQueries,"production index not used by native producers");
  assert.equal(afterStats.builds,1,"exactly one shared full registry index per realm");
  assert.equal(afterStats.fallbacks,previousStats.fallbacks,"normal valid tile refused; legacy preserved but indexed parity incomplete");
  if(category.startsWith("bridge"))totals.bridgeTopCount+=before.bridgeTops.filter(r=>r[2]===bridgeCode).length;
  totals.tiles++;
  console.log("NATIVE_ROAD_TILE_PARITY",JSON.stringify({category,tile:tile.key,legacy:before.packet.sha256,indexed:after.packet.sha256,arrays:before.data.arrays,bytes:before.data.bytes,metadata:before.metadata.sha256,fields:before.fields}));
  if(!fallbackExercised&&category==="road-rich"){
   const oldForced=rendererRoadReplayStatsForTest().forcedFallbacks,forced=await render(tile,"forced-fallback"),newForced=rendererRoadReplayStatsForTest().forcedFallbacks;
   assert.ok(newForced>oldForced);assert.equal(forced.packet.sha256,before.packet.sha256,"explicit refused lookup did not restore exact legacy output");
   const restored=await render(tile,"legacy");assert.equal(restored.packet.sha256,before.packet.sha256,"legacy hook restoration mismatch");
   fallbackExercised=true;console.log("NATIVE_ROAD_FALLBACK_PARITY",JSON.stringify({tile:tile.key,sha256:forced.packet.sha256,restored:restored.packet.sha256,forcedCalls:newForced-oldForced}));
  }
 }
 assert.ok(fallbackExercised&&totals.bridgeTopCount>0,"actual source-owned native bridge tops must be exercised");
 const cache=rendererRoadFragmentLookupStats();
 assert.equal(cache.builds,1);assert.equal(cache.cacheHits,cache.indexedQueries-1);assert.equal(cache.fallbacks,0);
  // Real query refusal, not the test seam: out-of-index size preserves the
 // exact exhaustive sequence and does not invalidate/rebuild the good BVH.
 const refusedQuery=[...rendererRoadFragmentsInBounds(rich.tile.minX,rich.tile.minZ,513)];
 assert.deepEqual(refusedQuery,[...roadFragmentsInBounds(all,rich.tile.minX,rich.tile.minZ,513)]);
 const refusedStats=rendererRoadFragmentLookupStats();
 assert.equal(refusedStats.builds,1);assert.equal(refusedStats.fallbacks,1);
 assert.equal(refusedStats.refusalReasons["invalid-query"],1);
 console.log("NATIVE_ROAD_GEOMETRY_PARITY",JSON.stringify({seed,...totals,...cache,...rendererRoadReplayStatsForTest(),realRefusal:{fragments:refusedQuery.length,reason:"invalid-query",after:refusedStats},scope:"exact emitted native detail geometry and deterministic metadata; no FPS claim"}));
});
