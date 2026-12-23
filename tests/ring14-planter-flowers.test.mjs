import assert from "node:assert/strict";
import test from "node:test";
import {readFile} from "node:fs/promises";
import {execFileSync} from "node:child_process";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {RING14_SEED,RING14_TILE,RING14_OWNER,RING14_VARIANT,RING14_STOCK_TRIANGLES,RING14_DRAW_TRIANGLES,
  ring14FlowerOwner,ring14Blossom,confirmRing14FlowerTerrain,restoreRing14Contact} from "../src/ring14-planter-flowers.ts";

test("three bounded plants have rooted green stems and scalloped five-petal flowers, not pyramid covers",()=>{
 const rgb=[236,232,222],leaf=[70,118,58],lit=[92,140,68];
 for(let i=0;i<3;i++){
  const a=ring14Blossom(RING14_VARIANT,i,rgb,leaf,lit);
  assert.equal(a.length,25);assert.deepEqual(a,ring14Blossom(RING14_VARIANT,i,rgb,leaf,lit));
  const points=faces=>faces.flatMap(f=>[f.a,f.b,f.c]),base=points(a.slice(0,6)),petals=a.slice(12,22);
  assert.equal(base.filter(q=>q[1]===0).length,9,"stem rooted 3cm into the original soil");
  assert(base.filter(q=>q[1]>.25).length===9,"genuine stem to the bloom");
  assert.equal(new Set(petals.filter((_,i)=>i%2===0).map(f=>f.b.join())).size,5);
  assert.equal(a.slice(6,12).length,6,"three leaves with two visible faces each");
  assert(points(a).every(([x,y,z])=>Math.hypot(x,z)<.20&&y>=0&&y<.34));
  for(const {a:p,b:q,c:r} of a){
    const [x,y,z]=q.map((v,i)=>v-p[i]),[X,Y,Z]=r.map((v,i)=>v-p[i]);
    assert(Math.hypot(y*Z-z*Y,z*X-x*Z,x*Y-y*X)>1e-6,"no degenerate leaf or petal");
  }
 }
 assert.equal(RING14_DRAW_TRIANGLES-RING14_STOCK_TRIANGLES,48);
 assert.deepEqual(ring14Blossom(0,0,rgb,leaf,lit),[]);assert.deepEqual(ring14Blossom(RING14_VARIANT,3,rgb,leaf,lit),[]);
});

test("real Ring-0/14 worker: keep stock soil, all original solids, and the grounded Fordhand sidewalk",async t=>{
 globalThis.__ADVISOR_SEED__=RING14_SEED;
 const [{featuresFor},{inspectionTile},{sourceUnitsPerMetreAt},{continuitySurfaceAt},
  {LocalRenderFrame},{CANONICAL_METRES_PER_SOURCE_UNIT:SCALE},{captureInspectionTileSource},
  {buildInspectionNativeIndex},{inspectionCollision},{INSPECTION_BODY}]=await Promise.all([
   "world.ts","inspection-view.ts","physical-scale.ts","continuity-runtime.ts","render-frame.ts","planet.ts",
   "inspection-detail-cache.ts","inspection-native-index.ts","inspection-contact.ts","inspection-locomotion.ts"
  ].map(n=>import("../src/"+n)));
 const tile=inspectionTile(-45263.102421090356,14767.031738679196),
  control=inspectionTile(-45263.491084989604,14768.908939354595);
 assert.equal(tile.key,RING14_TILE);assert.notEqual(control.key,tile.key);
 const features=featuresFor(tile),owner=ring14FlowerOwner(RING14_SEED,tile,features,continuitySurfaceAt,sourceUnitsPerMetreAt);
 assert.equal(owner?.code,RING14_OWNER);
 assert.deepEqual([owner.x,owner.y,owner.z,owner.variant],[-45263.102421090356,16.550653232914314,14767.031738679196,RING14_VARIANT]);
 const deny=(seed=RING14_SEED,t=tile,rows=features,ground=continuitySurfaceAt)=>
   assert.equal(ring14FlowerOwner(seed,t,rows,ground,sourceUnitsPerMetreAt),undefined);
 deny("wrong seed");deny(RING14_SEED,control);deny(RING14_SEED,tile,[...features,owner]);
 deny(RING14_SEED,tile,features.map(r=>r===owner?{...r,code:"wrong owner"}:r));
 deny(RING14_SEED,tile,[...features,{...owner,kind:"trough",code:"occupied" }]);
 deny(RING14_SEED,tile,features,(x,z)=>({...continuitySurfaceAt(x,z),water:{kind:"stream"}}));
 deny(RING14_SEED,tile,features,(x,z)=>({...continuitySurfaceAt(x,z),surfaceHeight:16.59}));
 let next;
 const selfBefore=Object.getOwnPropertyDescriptor(globalThis,"self"),fetchBefore=globalThis.fetch;
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(p){next=p;}}});
 globalThis.fetch=async(input,opts)=>{
  const u=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);
  if(u.protocol!=="file:")throw Error("CPU-only worker test");
  return new Response(await readFile(u),opts);
 };
 t.after(()=>{globalThis.fetch=fetchBefore;if(selfBefore)Object.defineProperty(globalThis,"self",selfBefore);else Reflect.deleteProperty(globalThis,"self");});
 const {renderTileJob}=await import("../src/tile-render-worker.ts");
 async function fetchPacket(run,tile){
  next=undefined;await run({tile,kind:"detail",includeResidenceInteriorSources:true},performance.now());
  assert(next?.data&&next.natural,next?.error??"real worker must reply");return next;
 }
 const actual=await fetchPacket(renderTileJob,tile),other=await fetchPacket(renderTileJob,control),data=actual.data,
  d=data.inspectionRing14Contact,close=data.closeDetail;
 assert(d&&close);assert.equal(other.data.inspectionRing14Contact,undefined);
 assert.equal(d.stock.length,81);assert.equal(d.end-d.start,225);
 assert.equal(close.positions.length/3-d.firstArtVertex,225);
 assert(close.indices.slice(d.start,d.end).every(i=>i>=d.firstArtVertex),"no visible original pyramids");
 const stockContacts=restoreRing14Contact(data);assert(stockContacts);
 assert.deepEqual(stockContacts.indices.slice(d.start,d.start+d.stock.length),d.stock);
 const frame=new LocalRenderFrame(tile.minX+tile.size*.5,tile.minZ+tile.size*.5),m=sourceUnitsPerMetreAt(owner.z),
  c=Math.cos(owner.yawRad),s=Math.sin(owner.yawRad);
 const local=i=>{
  const p=frame.renderToSource(close.positions[i*3],close.positions[i*3+2]);
  const east=(p.x-owner.x)/m.x,south=(p.z-owner.z)/m.z;
  return [east*c-south*s,close.positions[i*3+1]*SCALE-owner.y,east*s+south*c];
 };
 const centers=[-.7+1.4/6,0,.7-1.4/6],heights=[];
 for(let i=0;i<3;i++){
  const vertices=Array.from(close.indices.slice(d.start+i*75,d.start+(i+1)*75)).map(local);
  assert(vertices.every(([x,y,z])=>Math.abs(x-centers[i])<.20&&Math.abs(z-(i%2?.07:-.07))<.20&&y>=.419&&y<.76),
   "native planter art conservatively inside the original soil box/rim footprint");
  assert(vertices.some(([,y])=>Math.abs(y-.42)<.002)&&vertices.some(([,y])=>y>.70));
  heights.push(Math.max(...vertices.map(([,y])=>y)));
 }
 assert(Array.from(d.stock).map(local).every(([x,y,z])=>Math.abs(x)<.7&&Math.abs(z)<.35&&y>=.419&&y<=.761),
  "no retained original contact outside the planter box footprint");
 const capture=payload=>{
  const source=captureInspectionTileSource(actual.natural.surfaceVertices,payload);
  const index=source&&buildInspectionNativeIndex(...source.layerArgs);assert(index);
  return {source,index};
 };
 const {source,index}=capture(data);
 const q=frame.sourceToRender(owner.x,owner.z);
 const box={minX:q.x*SCALE-1.7,maxX:q.x*SCALE+1.7,minY:owner.y-.05,maxY:owner.y+1.6,
  minZ:q.z*SCALE-1.7,maxZ:q.z*SCALE+1.7};
 const witness=[
  [-45263.41788505416,14767.867217916873],[-45263.24374214294,14767.516463610029],
  [-45263.16564642009,14767.33141957842],[-45263.07497193842,14767.146615240968],
 ];
 const walk=w=>{
  const stock=w.obstacles(box);assert(stock?.length);
  const native=inspectionCollision({supports:w.support,solids:w.obstacles});
  const pts=witness.map(([x,z])=>{
   const q=frame.sourceToRender(x,z),ground=w.support(q.x*SCALE,q.z*SCALE);
   assert(ground?.walkable&&Math.abs(ground.heightM-owner.y)<.005);
   return {x:q.x*SCALE,z:q.z*SCALE,y:ground.heightM};
  });
  const sweeps=pts.slice(0,-1).map((p,i)=>[native.clear(p,pts[i+1],INSPECTION_BODY),native.clear(pts[i+1],p,INSPECTION_BODY)]);
  assert(sweeps.flat().every(Boolean),"native six directional sidewalk sweeps clear");
  return {pts,sweeps,stock};
 };
 const current=walk(index);
 const invalid={...data,terrain:{...data.terrain,indices:new Uint32Array()}};
 confirmRing14FlowerTerrain(tile,invalid,0);
 assert.equal(invalid.inspectionRing14Contact,undefined);
 assert.deepEqual(invalid.closeDetail.indices,stockContacts.indices,"unknown final support restores the original art index span");
 assert.deepEqual(invalid.closeDetail.positions,stockContacts.positions);
 const cross={...data};
 confirmRing14FlowerTerrain(control,cross,actual.natural.surfaceVertices);
 assert.equal(cross.inspectionRing14Contact,undefined);
 assert.deepEqual(cross.closeDetail.indices,invalid.closeDetail.indices,"wrong native tile keeps original art");

 if(process.env.ADVISOR_RING14_STOCK_WORKTREE){
   const stockDir=resolve(process.env.ADVISOR_RING14_STOCK_WORKTREE),git=(...a)=>
    execFileSync("git",a,{cwd:stockDir,encoding:"utf8"}).trim();
   assert.equal(git("rev-parse","HEAD"),"c80289e346fb002d374c94194b477bd8928976b6");
   assert.equal(git("status","--porcelain","--untracked-files=no"),"");
   const {renderTileJob:stockRun}=await import(pathToFileURL(resolve(stockDir,"src/tile-render-worker.ts")).href);
   const archived=await fetchPacket(stockRun,tile),archivedOther=await fetchPacket(stockRun,control),old=archived.data;
   const except=p=>Object.fromEntries(Object.entries(p).filter(([k])=>k!=="closeDetail"&&k!=="inspectionRing14Contact"));
   assert.deepEqual(except(data),except(old),"unchanged entire other buffers, street props, curb and ownership");
   assert.deepEqual(other.data,archivedOther.data,"unchanged neighboring notice-board packet");
   assert.deepEqual(close.colors.slice(0,d.firstArtVertex*4),old.closeDetail.colors);
   assert.deepEqual(stockContacts.positions,old.closeDetail.positions);
   assert.deepEqual(stockContacts.indices,old.closeDetail.indices);
   assert.deepEqual(source.layerArgs,capture(old).source.layerArgs,"byte-identical native collision and support layers");
   assert.deepEqual(current,walk(capture(old).index),"no phantom change in the actual sidewalk or planter obstacle set");
 }
 t.diagnostic(JSON.stringify({owner:owner.code,ground:owner.y,heights,removed:27,drawn:75,delta:48,sidewalkSweeps:current.sweeps.length*2,
  nativeObstacles:current.stock.length,pairedStock:!!process.env.ADVISOR_RING14_STOCK_WORKTREE}));
});
