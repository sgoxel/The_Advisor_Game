import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import test from "node:test";
import {themedArtGeometry,themedArtId} from "../src/themed-art-geometry.ts";
import {selectThemedRenderProps} from "../src/themed-render-budget.ts";
import {CAFE_SERVING_LIMITS} from "../src/cafe-serving-art.ts";
import {SLEEPY_CAT_SEED,SLEEPY_CAT_TILE,SLEEPY_CAT_OWNER,nativeSleepyCatServings} from "../src/cafe-table-dressing.ts";

test("two distinct bounded UV-mapped café servings leave all prior themed selections intact",()=>{
 const art=["oat-loaf","cut-cheese"].map(kind=>({family:"cafe",kind,variant:0}));
 const generated=art.map(themedArtGeometry);
 assert.deepEqual(art.map(themedArtId),["cafe/oat-loaf/0","cafe/cut-cheese/0"]);
 assert.deepEqual(generated.map(g=>g.triangles),[46,24]);assert(generated.reduce((n,q)=>n+q.triangles,0)<=72);
 for(const [i,g] of generated.entries()){
   assert.deepEqual(g,themedArtGeometry(art[i]));
   const n=g.triangles*3;
   assert.deepEqual(g.sizeM,CAFE_SERVING_LIMITS[art[i].kind].sizeM);
   assert.equal(g.normals.length,n*3);assert.equal(g.positions.length,n*3);assert.equal(g.uvs.length,n*2);
   assert.equal(g.colors.length,n*4);assert(g.uvs.every(v=>Number.isFinite(v)&&v>0&&v<1));
   for(let k=0;k<n*3;k+=3)assert(Math.abs(Math.hypot(...g.normals.slice(k,k+3))-1)<1e-8);
   assert(g.positions.every(q=>Number.isFinite(q)&&Math.abs(q)<=.5));
 }
 const cheese=generated[1].positions;
 for(let i=0;i<cheese.length;i+=3){
  const [x,,z]=cheese.slice(i,i+3);
  assert(z<=0||Math.abs(x)>=z-1e-7,"the missing sector faces the customer");
 }
 assert.equal(themedArtGeometry({...art[0],variant:1}),undefined);
 const prefer=Array.from({length:16},(_,i)=>({id:"old"+i,group:"stock"+i,distanceM:60,triangles:11}));
 const newOnes=art.map(({kind})=>({id:kind,group:"cafe/"+kind,distanceM:1,triangles:24,supplemental:true}));
 assert.deepEqual(selectThemedRenderProps([...newOnes,...prefer],"low").selected,selectThemedRenderProps(prefer,"low").selected);
 assert.deepEqual(new Set(selectThemedRenderProps([...newOnes,...prefer],"medium").selected.map(x=>x.id)),new Set([...prefer,...newOnes].map(x=>x.id)));
 assert.deepEqual(selectThemedRenderProps([...newOnes.map(x=>({...x,distanceM:100})),...prefer],"medium").selected,selectThemedRenderProps(prefer,"medium").selected);
});
test("Sleepy Cat native slot proof, absence of stale owner/obstruction, unchanged native tile and no extra collision",async t=>{
 globalThis.__ADVISOR_SEED__=SLEEPY_CAT_SEED;
 const [{inspectionTile},{featuresFor},{captureInspectionTileSource},{CANONICAL_METRES_PER_SOURCE_UNIT:SCALE},{sourceUnitsPerMetreAt}]=await Promise.all([
   "inspection-view.ts","world.ts","inspection-detail-cache.ts","planet.ts","physical-scale.ts"].map(p=>import("../src/"+p)));
 const tile=inspectionTile(-45263.723261423605,14761.38987687239),owner=featuresFor(tile).find(f=>f.code===SLEEPY_CAT_OWNER);
 assert.equal(tile.key,SLEEPY_CAT_TILE);assert.equal(owner?.shop,"cafe");
 let frame;
 const prev=Object.getOwnPropertyDescriptor(globalThis,"self"),oldFetch=globalThis.fetch;
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(p){frame=p}}});
 globalThis.fetch=async input=>{const u=new URL(input);assert.equal(u.protocol,"file:");return new Response(await readFile(u));};
 t.after(()=>{globalThis.fetch=oldFetch;if(prev)Object.defineProperty(globalThis,"self",prev);else Reflect.deleteProperty(globalThis,"self");});
 const run=async worker=>{frame=undefined;await worker({tile,kind:"detail",includeResidenceInteriorSources:true},0);assert(frame?.data&&frame?.natural,frame?.error);return frame;};
 const {renderTileJob}=await import("../src/tile-render-worker.ts"),actual=await run(renderTileJob),rows=actual.data.cafeDressing;
 assert.equal(rows?.length,2,JSON.stringify(Object.entries(actual.data).filter(([,v])=>v?.indices).map(([k,v])=>[k,v.indices.length/3])));
 assert.deepEqual(rows.map(r=>[r.owner,r.art,r.footY]),[
   [SLEEPY_CAT_OWNER,{family:"cafe",kind:"oat-loaf",variant:0},owner.y+.75],
   [SLEEPY_CAT_OWNER,{family:"cafe",kind:"cut-cheese",variant:0},owner.y+.75],
 ]);
 assert.equal(new Set(rows.map(r=>r.id)).size,2);
 const expected=[[-45264.091077804595,14761.64493895963],[-45263.91404073203,14761.772745308032]];
 rows.forEach(({x,z},i)=>assert(Math.hypot(x-expected[i][0],z-expected[i][1])<1e-9));
 for(const r of rows)assert.equal(r.y,r.footY+CAFE_SERVING_LIMITS[r.art.kind].sizeM[1]/2);
 const u=sourceUnitsPerMetreAt(owner.z),c=Math.cos(owner.yawRad),s=Math.sin(owner.yawRad);
 const native=([x,y,z])=>[owner.x+(x*c+z*s)*u.x-(tile.minX+1),(owner.y+y)/SCALE,owner.z+(-x*s+z*c)*u.z-(tile.minZ+1)];
 // Isolate the fail-closed predicate as well as the real worker positive above.
 const support={positions:[-1.8,1.4].flatMap(x=>[[-.25,-.17],[-.25,.17],[.25,.17],[.25,-.17]]
   .flatMap(([dx,dz])=>native([x+dx,.75,6.3+dz]))),indices:[0,1,2,0,2,3,4,5,6,4,6,7]};
 const window={mesh:support,start:0,end:support.indices.length},stock=[support];
 assert.deepEqual(nativeSleepyCatServings(SLEEPY_CAT_SEED,tile,owner,window,stock),rows);
 assert.deepEqual(nativeSleepyCatServings("foreign",tile,owner,window,stock),[]);
 assert.deepEqual(nativeSleepyCatServings(SLEEPY_CAT_SEED,{...tile,key:tile.key+"X"},owner,window,stock),[]);
 assert.deepEqual(nativeSleepyCatServings(SLEEPY_CAT_SEED,tile,{...owner,code:owner.code+"X"},window,stock),[]);
 assert.deepEqual(nativeSleepyCatServings(SLEEPY_CAT_SEED,tile,{...owner,shop:"restaurant"},window,stock),[]);
 assert.deepEqual(nativeSleepyCatServings(SLEEPY_CAT_SEED,tile,owner,{...window,end:0},stock),[]);
 assert.deepEqual(nativeSleepyCatServings(SLEEPY_CAT_SEED,tile,owner,{...window,start:1},stock),[]);
 const blocker={positions:[[-1.85,.82,6.29],[-1.75,.82,6.29],[-1.8,.82,6.4]].flatMap(native),indices:[0,1,2]};
 assert.deepEqual(nativeSleepyCatServings(SLEEPY_CAT_SEED,tile,owner,window,[...stock,blocker]),[]);
 const baselinePath=process.env.ADVISOR_SLEEPY_CAT_STOCK_CHECKOUT;
 if(baselinePath){
   const git=(...q)=>execFileSync("git",q,{cwd:baselinePath,encoding:"utf8"}).trim();
   assert.equal(git("rev-parse","HEAD"),"78803b2b8abc4882bc7d3fc4e88d0c8b37667314");
   assert.equal(git("status","--porcelain"),"");
   const previous=await run((await import(pathToFileURL(resolve(baselinePath,"src/tile-render-worker.ts")).href)).renderTileJob);
   assert.equal(previous.data.cafeDressing,undefined);
   const {cafeDressing,...identical}=actual.data;
   assert.deepEqual(identical,previous.data,"entire native packet except two private visual receipts unchanged");
   assert.deepEqual(actual.natural,previous.natural);
   assert.deepEqual(captureInspectionTileSource(actual.natural.surfaceVertices,actual.data),
     captureInspectionTileSource(previous.natural.surfaceVertices,previous.data));
 }
 t.diagnostic(JSON.stringify({owner:owner.code,tile:tile.key,tableReceipts:rows.length,sameNativePacket:!!baselinePath,triangleBudget:70}));
});
