import assert from "node:assert/strict";
import test from "node:test";
import {readFile} from "node:fs/promises";
import {execFileSync} from "node:child_process";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {CORN_GROUND_STOCK_TRIS,CORN_GROUND_DRAW_TRIS,cornGroundCrateEligible,cornGroundCrateFaces,
 restoreCornGroundCrateContact} from "../src/corn-ground-crate-art.ts";
import {CORN_COUNTER_SEED,CORN_COUNTER_TILE,CORN_COUNTER_OWNER,CORN_COUNTER_PILOT} from "../src/corn-counter-produce.ts";

test("owned ground crate uses a recessed liner, two timber slats and a folded cloth inside the stock envelope",()=>{
 const {widthM:w,depthM:d,variant}=CORN_COUNTER_PILOT,shade=[236,160,48];
 const args=[CORN_COUNTER_SEED,CORN_COUNTER_OWNER,CORN_COUNTER_TILE,w,d,variant,7,1,4,2.35,1.05,.04];
 assert(cornGroundCrateEligible(...args));
 for(const [idx,x] of [[0,"wrong seed"],[1,"different bazaar"],[2,"wrong patch"],[3,32],[5,0],[6,6],
  [7,2],[8,7],[9,0],[10,.45],[11,.15]])assert(!cornGroundCrateEligible(...args.map((a,i)=>idx===i?x:a)));
 const g=cornGroundCrateFaces(shade);
 assert.deepEqual(g,cornGroundCrateFaces(shade));assert.equal(g.length,CORN_GROUND_DRAW_TRIS);
 const pts=faces=>faces.flatMap(f=>[f.a,f.b,f.c]),body=pts(g.slice(0,-8)),cloth=pts(g.slice(-8));
 assert(body.every(([x,y,z])=>Math.abs(x)<=.25&&y>=0&&y<=.30&&Math.abs(z)<=.20));
 assert(cloth.every(([x,y,z])=>Math.abs(x)<.18&&y>=.191&&y<.30&&Math.abs(z)<.14));
 assert(body.some(([x,y,z])=>Math.abs(x)===.199&&y===.191&&Math.abs(z)===.151),"recessed genuine inner side");
 assert(Math.max(...cloth.map(q=>q[1]))-Math.min(...cloth.map(q=>q[1]))>.092,"real folded cloth profile from the crate floor");
 for(const {a,b,c} of g){
  const [x,y,z]=b.map((v,i)=>v-a[i]),[X,Y,Z]=c.map((v,i)=>v-a[i]);
  assert(Math.hypot(y*Z-z*Y,z*X-x*Z,x*Y-y*X)>1e-6);
 }
});

test("actual Corn native packet swaps only both rows of ground boxes and leaves the deck and recorded collision exact",async t=>{
 globalThis.__ADVISOR_SEED__=CORN_COUNTER_SEED;
 const [{featuresFor},{inspectionTile},{sourceUnitsPerMetreAt},{LocalRenderFrame},{CANONICAL_METRES_PER_SOURCE_UNIT:SCALE},
  {captureInspectionTileSource},{buildInspectionNativeIndex},{inspectionCollision},{INSPECTION_BODY}]=await Promise.all([
   "world.ts","inspection-view.ts","physical-scale.ts","render-frame.ts","planet.ts","inspection-detail-cache.ts",
   "inspection-native-index.ts","inspection-contact.ts","inspection-locomotion.ts"].map(n=>import("../src/"+n)));
 const tile=inspectionTile(-45264.6013945726,14767.118646199917);
 assert.equal(tile.key,CORN_COUNTER_TILE);
 const owner=featuresFor(tile).find(f=>f.code===CORN_COUNTER_OWNER);
 assert(owner?.kind==="service"&&owner.service==="market");
 const frame=new LocalRenderFrame(tile.minX+1,tile.minZ+1),m=sourceUnitsPerMetreAt(owner.z),c=Math.cos(owner.yawRad),s=Math.sin(owner.yawRad);
 let next;
 const prev=Object.getOwnPropertyDescriptor(globalThis,"self"),fetchBefore=globalThis.fetch;
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(p){next=p;}}});
 globalThis.fetch=async input=>{
  const u=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);
  assert.equal(u.protocol,"file:","CPU-only native test");return new Response(await readFile(u));
 };
 t.after(()=>{globalThis.fetch=fetchBefore;if(prev)Object.defineProperty(globalThis,"self",prev);else Reflect.deleteProperty(globalThis,"self");});
 const {renderTileJob}=await import("../src/tile-render-worker.ts");
 const render=async(run,tile)=>{next=undefined;await run({tile,kind:"detail",includeResidenceInteriorSources:true},0);
   assert(next?.data&&next.natural,next?.error);return next;};
 const actual=await render(renderTileJob,tile),data=actual.data,d=data.inspectionCornGroundCrateContact,g=data.closeDetail;
 assert(d&&g);assert.equal(d.spans.length,14);
 const kept=restoreCornGroundCrateContact(data);assert(kept);
 const upper=(p,i)=>{
  const a=i*3,q=frame.renderToSource(p[a],p[a+2]),x=(q.x-owner.x)/m.x,z=(q.z-owner.z)/m.z;
  return [x*c-z*s,p[a+1]*SCALE-owner.y,x*s+z*c];
 };
 const p=(x,z,y)=>{const q=frame.sourceToRender(owner.x+(x*c+z*s)*m.x,owner.z+(-x*s+z*c)*m.z);
  return {x:q.x*SCALE,z:q.z*SCALE,y:owner.y+y};};
 function slabSupports(x,z){
  const deck=data.structures;
  for(let i=0;i<deck.indices.length;i+=3){
    const [a,b,c]=Array.from(deck.indices.slice(i,i+3)).map(j=>upper(deck.positions,j));
    if(![a,b,c].every(q=>Math.abs(q[1]-.18)<.002))continue;
    const dx=b[0]-a[0],dz=b[2]-a[2],ex=c[0]-a[0],ez=c[2]-a[2],p=x-a[0],q=z-a[2],det=dx*ez-dz*ex;
    if(Math.abs(det)<1e-7)continue;
    const u=(p*ez-q*ex)/det,v=(dx*q-dz*p)/det;
    if(u>=-1e-7&&v>=-1e-7&&u+v<=1+1e-7)return true;
  }
  return false;
 }
 for(const [i,span] of d.spans.entries()){
  const row=i>=7,x=(row?-1:1)*((i%7-3)*3.3-.95),z=row ? .95 : -5.55;
  assert.equal(span.stock.length,CORN_GROUND_STOCK_TRIS*3);
  assert.equal(span.end-span.start,CORN_GROUND_DRAW_TRIS*3);
  const indices=Array.from(g.indices.slice(span.start,span.end)),draw=indices.map(i=>upper(g.positions,i));
  assert(indices.every(i=>i>=d.baseVertices),"every rendered crate fully replaces the previous cap");
  assert(draw.every(([X,y,Z])=>Math.abs(X-x)<.275&&Math.abs(Z-z)<.225&&y>.178&&y<.482));
  assert(draw.some(([,y])=>Math.abs(y-.371)<.002),"actual open floor on stock pad .18 plus .191");
  assert(draw.some(([,y])=>Math.abs(y-.468)<.002),"real raised identifiable cloth fold");
  const contact=Array.from(span.stock).map(j=>upper(g.positions,j)).filter(([,y])=>Math.abs(y-.18)<.001);
  assert(contact.length===12&&contact.every(([x,,z])=>slabSupports(x,z))&&slabSupports(x,z),
   "emitted, continuous stock platform physically supports the prop");
 }
 const capture=payload=>{
  const native=captureInspectionTileSource(actual.natural.surfaceVertices,payload),
    index=native&&buildInspectionNativeIndex(...native.layerArgs);
  assert(index?.hasTreads);return {index,native};
 };
 const candidate=capture(data);
 const sweep=index=>{
  const route=[p(-3,-2.3,.18),p(0,-2.3,.18),p(3,-2.3,.18)],ground=route.map(q=>index.tread({
   minX:q.x-.12,maxX:q.x+.12,minZ:q.z-.12,maxZ:q.z+.12}));
  assert(ground.every(g=>g?.walkable&&Math.abs(g.heightM-owner.y-.18)<.005),"stock aisle native walkable height");
  const native=inspectionCollision({supports:index.support,solids:index.obstacles});
  const sweep=route.slice(0,-1).flatMap((q,i)=>[
   native.clear(q,route[i+1],INSPECTION_BODY),native.clear(route[i+1],q,INSPECTION_BODY)]);
  assert(sweep.every(Boolean),"same central aisle contact in both directions");
  return {ground,sweep};
 };
 const clean=sweep(candidate.index);
 if(process.env.ADVISOR_CORN_GROUND_STOCK_WORKTREE){
  const path=resolve(process.env.ADVISOR_CORN_GROUND_STOCK_WORKTREE),git=(...q)=>execFileSync("git",q,{cwd:path,encoding:"utf8"}).trim();
  assert.equal(git("rev-parse","HEAD"),"89eed4242880d86b07bacacd5a9c0c35af2bea96");
  assert.equal(git("status","--porcelain","--untracked-files=no"),"");
  const {renderTileJob:oldRender}=await import(pathToFileURL(resolve(path,"src/tile-render-worker.ts")).href);
  const baseline=await render(oldRender,tile),base=baseline.data,src=base.closeDetail;
  const except=q=>Object.fromEntries(Object.entries(q).filter(([k])=>
    !["inspectionCornGroundCrateContact","closeDetail","inspectionCloseGroundOverlays"].includes(k)));
  assert.deepEqual(except(data),except(base),"all other real worker layers AND world prop owners unchanged");
  assert.deepEqual(kept.positions,src.positions);assert.deepEqual(kept.indices,src.indices);
  assert.deepEqual(kept.groundOverlays,base.inspectionCloseGroundOverlays);
  assert.deepEqual(g.colors.subarray(0,src.colors.length),src.colors);
  const unrendered=new Set(d.spans.flatMap(q=>Array.from(q.stock)));
  for(let i=0;i<src.normals.length;i++)
   if(!unrendered.has(Math.floor(i/3)))assert.equal(g.normals[i],src.normals[i],"all other rendered normals exact");
  const stock=capture(base);
  assert.deepEqual(candidate.native.layerArgs,stock.native.layerArgs,"exact same collision packet including original crate walls and lid");
  assert.deepEqual(clean,sweep(stock.index));
 }
 t.diagnostic(JSON.stringify({owner:owner.code,count:d.spans.length,renderAdded:g.indices.length/3-kept.indices.length/3,
  paired:!!process.env.ADVISOR_CORN_GROUND_STOCK_WORKTREE,aisleSweeps:clean.sweep.length}));
});
