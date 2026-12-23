import assert from "node:assert/strict";
import test from "node:test";
import {readFile} from "node:fs/promises";
import {execFileSync} from "node:child_process";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {
 CORN_COUNTER_MAX_ADDED_TRIANGLES,CORN_COUNTER_OWNER,CORN_COUNTER_PILOT,CORN_COUNTER_SEED,CORN_COUNTER_STALLS,
 CORN_COUNTER_TILE,CORN_COUNTER_ORNAMENT_TRIANGLES,cornCounterEligible,cornCounterTray,
} from "../src/corn-counter-produce.ts";

test("exact Corn counter slots have deterministic closed fruit, tied sacks and two open pottery jars",()=>{
 const {widthM,depthM,variant,stallWidthM}=CORN_COUNTER_PILOT;
 const valid=[CORN_COUNTER_SEED,CORN_COUNTER_OWNER,CORN_COUNTER_TILE,widthM,depthM,variant,CORN_COUNTER_STALLS];
 assert(cornCounterEligible(...valid));
 for(const [i,other] of [[0,"Kerran"],[1,"Town Square"],[2,"another market tile"],[3,31],[4,21],[5,variant+1],[6,16]])
   assert(!cornCounterEligible(...valid.map((x,j)=>i===j?other:x)));
 const palettes=new Set(), placements=new Set(),pottery=[];
 let totalTriangles=0;
 for(const row of [0,1])for(let n=0;n<7;n++){
   const pair=[-1,1].map(side=>cornCounterTray(CORN_COUNTER_SEED,CORN_COUNTER_OWNER,row,n,side,stallWidthM));
   assert.deepEqual(pair,[-1,1].map(side=>cornCounterTray(CORN_COUNTER_SEED,CORN_COUNTER_OWNER,row,n,side,stallWidthM)));
   const jar=pair.find(x=>x.protrusion==="pottery-jar"),changed=n===4;
   assert.deepEqual(pair.map(x=>x.protrusion).sort(),changed?["pottery-jar","tied-sack"]:["fruit-tray","tied-sack"]);
   const triCount=pair.reduce((s,x)=>s+x.faces.length,0);
   assert.equal(triCount,CORN_COUNTER_MAX_ADDED_TRIANGLES-(changed?2:0));totalTriangles+=triCount;
   const fruit=pair.find(x=>x.protrusion==="fruit-tray"),sack=pair.find(x=>x.protrusion==="tied-sack");
   assert.equal(pair[0].protrusion,changed?"pottery-jar": ["FFSSFFS","SSSFFSS"][row][n]==="F"?"fruit-tray":"tied-sack",
     "the exact native fruit-bearing side is unchanged, including when showcasing pottery");
   if(fruit)assert.equal(fruit.faces.length,54);
   if(jar){
     pottery.push([row,n,pair.indexOf(jar)===0?-1:1]);
     assert.equal(jar.faces.length,52);
     const well=jar.faces.slice(-4);
     assert(well.every(({a,b,c,colour})=>[a,b,c].every(p=>p[1]===.163)&&
       ((b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]))>0&&colour[0]<100),
       "the opening has a dark visible bottom 6.4cm below the lip, not a lid");
     const edges=new Map();
     for(const {a,b,c} of jar.faces)for(const [u,v] of [[a,b],[b,c],[c,a]]){
       const edge=[u.join("/"),v.join("/")].sort().join("|"),present=edges.get(edge);
       edges.set(edge,{n:(present?.n??0)+1,y0:u[1]===0&&v[1]===0});
     }
     assert.equal([...edges.values()].filter(e=>e.n===1&&e.y0).length,6);
     assert([...edges.values()].every(e=>e.n===2||(e.n===1&&e.y0)),"no cracked seams except the hidden tray-contact foot");
     assert.equal(jar.faces.filter(({a,b,c})=>[a,b,c].every(p=>p[1]===.227)).length,0,"rim is not capped");
     const measurements=[0,.102,.184,.227].map(h=>Math.max(...jar.faces.flatMap(f=>[f.a,f.b,f.c])
       .filter(p=>p[1]===h).map(p=>Math.hypot(p[0]-.014,p[2]-.012))));
     assert(measurements[1]>1.6*measurements[0]&&measurements[1]>2.3*measurements[2]&&
       measurements[3]>1.28*measurements[2],"rounded belly, narrow neck, and flared lip are all geometric");
   }
   assert.equal(sack.faces.length,18);
   const points=(faces)=>faces.flatMap(({a,b,c})=>[a,b,c]);
   const spread=(points,axis)=>Math.max(...points.map(p=>p[axis]))-Math.min(...points.map(p=>p[axis]));
   for(const [block,y] of fruit?[[fruit.faces.slice(0,27),.181],[fruit.faces.slice(27),.161]]:[]){
     const body=block.slice(0,26),broadCrown=points(body).filter(p=>p[1]>=y),belly=points(body).filter(p=>p[1]===y*.53),
       foot=points(body).filter(p=>p[1]===0);
     for(const axis of [0,2]){
       assert(spread(belly,axis)>.20,"wide central shoulder");
       assert(spread(belly,axis)>1.4*spread(foot,axis)&&spread(belly,axis)>1.35*spread(broadCrown,axis),
         "both ends narrow around a visibly rounded middle, not an open wide rim");
     }
     const edges=new Map();
     for(const {a,b,c} of body)for(const [u,v] of [[a,b],[b,c],[c,a]]){
       const edge=[u.join("/"),v.join("/")].sort().join("|");
       edges.set(edge,(edges.get(edge)??0)+1);
     }
     assert([...edges.values()].every(n=>n===2),"actual stock fruit emit is closed, not an open tapered pot");
     const normalY=({a,b,c})=>(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]);
     assert([21,23,25].every(i=>normalY(body[i])>0&&body[i].colour[0]>=138&&body[i].colour[0]>body[i].colour[1]),
       "all upper crown faces emit red/ochre and are visible from above under the stock back-face convention");
     assert([20,22,24].every(i=>normalY(body[i])<0),"all bottom faces point outward as well");
     const [twigRootA,twigRootB,twigTip]=points(block.slice(-1));
     assert(twigRootA[1]>=y&&twigRootB[1]>=y&&twigTip[1]>.04+Math.max(twigRootA[1],twigRootB[1]),
       "short twig starts at the closed crown and never floats");
     assert(body.every(({colour:[r,g,b]})=>r>g&&g>b),"warm orchard fruit, not green cones");
   }
   assert(spread(points(sack.faces).filter(p=>p[1]>=.095&&p[1]<=.125),0)>.60,"sack must have rounded, wide shoulders");
   assert(sack.faces.slice(-3).every(f=>[f.a,f.b,f.c].some(p=>p[1]===.173)),"fabric neck and bow meet the sack collar");
   for(const tray of pair){
     palettes.add(tray.base.join());
     placements.add(JSON.stringify(tray.faces));
     for(const {a,b,c,colour} of tray.faces){
       for(const [x,y,z] of [a,b,c])
         assert(Math.abs(x)<.19*stallWidthM&&y>=0&&y<.24&&Math.abs(z)<.2,"a decorative tip escaped its original tray footprint");
       const u=b.map((v,i)=>v-a[i]),v=c.map((x,i)=>x-a[i]);
       assert(Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])>1e-6);
       assert(colour.every(v=>v>=0&&v<=205),"muted produce rather than neon colour slabs");
     }
   }
 }
 assert.deepEqual(pottery,[[0,4,-1],[1,4,-1]]);
 assert.equal(totalTriangles,CORN_COUNTER_ORNAMENT_TRIANGLES);
 assert(palettes.size>=5&&placements.size>=9,"stable authored placement still has discernible variety");
 for(const args of [[CORN_COUNTER_SEED,CORN_COUNTER_OWNER,0,7,1,stallWidthM],
  ["Kerran",CORN_COUNTER_OWNER,0,4,-1,stallWidthM],[CORN_COUNTER_SEED,"other",1,4,-1,stallWidthM],
  [CORN_COUNTER_SEED,CORN_COUNTER_OWNER,0,4,-1,2.2]])assert(!cornCounterTray(...args));
});

test("actual worker emits only a Corn Market counter tail, retaining physical packet and all receipts",async t=>{
 globalThis.__ADVISOR_SEED__=CORN_COUNTER_SEED;
 const {featuresFor,tileForPosition,finalSurfaceAt}=await import("../src/world.ts");
 const {sourceUnitsPerMetreAt}=await import("../src/physical-scale.ts");
 const {CANONICAL_METRES_PER_SOURCE_UNIT:SCALE}=await import("../src/planet.ts");
 const {LocalRenderFrame}=await import("../src/render-frame.ts");
 const {captureInspectionTileSource}=await import("../src/inspection-detail-cache.ts");
 const {buildInspectionNativeIndex}=await import("../src/inspection-native-index.ts");
 const {createInspectionNativeWorld}=await import("../src/inspection-native-world.ts");
 const {inspectionHalo,inspectionTile}=await import("../src/inspection-view.ts");
 const {beginInspection,stepInspection}=await import("../src/inspection-locomotion.ts");
 const market=tileForPosition(-45264.6013945726,14767.118646199917);
 const square=tileForPosition(-45266.736862,14762.994831);
 assert.equal(market.key,CORN_COUNTER_TILE);assert.notEqual(square.key,market.key);
 const owner=featuresFor(market).find(x=>x.code===CORN_COUNTER_OWNER);
 assert(owner&&owner.kind==="service"&&owner.service==="market"&&owner.name==="The Corn Market");
 assert.deepEqual([owner.widthM,owner.depthM,owner.variant],[28,20,1578535304]);
 const nativeFrame=new LocalRenderFrame(market.minX+market.size/2,market.minZ+market.size/2);
 const s=sourceUnitsPerMetreAt(owner.z),cos=Math.cos(owner.yawRad),sin=Math.sin(owner.yawRad);
 function localFromWorker(p,i){
   const c=nativeFrame.renderToSource(p[i*3],p[i*3+2]);
   const x=(c.x-owner.x)/s.x,z=(c.z-owner.z)/s.z;
   return [x*cos-z*sin,p[i*3+1]*SCALE-owner.y,x*sin+z*cos];
 }
 const slots=[];
 for(const row of [0,1])for(let stall=0;stall<7;stall++)for(const side of [-1,1])
   slots.push({row,stall,side,x:(row?-1:1)*((stall-3)*3.3+side*.22*2.6),z:row?1.55:-6.15});
 const inTray=(x,z,q)=>Math.abs(x-q.x)<=.19*2.6+.002&&Math.abs(z-q.z)<=.202;
 let next;
 const selfBefore=Object.getOwnPropertyDescriptor(globalThis,"self"),fetchBefore=globalThis.fetch;
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(p){next=p;}}});
 globalThis.fetch=async(input)=>{
   const u=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);
   assert.equal(u.protocol,"file:","focused native test reads only local geometry sources");
   return new Response(await readFile(u));
 };
 t.after(()=>{globalThis.fetch=fetchBefore;if(selfBefore)Object.defineProperty(globalThis,"self",selfBefore);
   else Reflect.deleteProperty(globalThis,"self");});
 const {renderTileJob}=await import("../src/tile-render-worker.ts");
 const {restoreCornGroundCrateContact}=await import("../src/corn-ground-crate-art.ts");
 async function render(worker,tile){
   next=undefined;
   await worker({tile,kind:"detail",includeResidenceInteriorSources:true},0);
   assert(next?.data&&next.natural,next?.error??"ordinary actual tile worker reply");
   return next;
 }
 const candidate=await render(renderTileJob,market),squarePacket=await render(renderTileJob,square),draw=candidate.data.closeDetail;
 // Compare the existing counter art independently of the later, separate
 // ground-crate visual replacement. The restored native vertex prefix is
 // exactly the original stock shapes plus the already verified tray art.
 const crates=restoreCornGroundCrateContact(candidate.data);
 const mesh=crates?{...draw,positions:crates.positions,indices:crates.indices,
   normals:draw.normals.subarray(0,crates.positions.length),colors:draw.colors.subarray(0,crates.positions.length/3*4)}:draw;
 const overlays=crates?.groundOverlays??candidate.data.inspectionCloseGroundOverlays;
 assert(mesh&&candidate.data.inspectionCloseGroundOverlays?.length===2);
 assert(squarePacket.data.inspectionCloseGroundOverlays===undefined,"stock park outside the unique Corn pilot stays untagged");
 const [from,to]=overlays.at(-1);
 assert.equal(to,mesh.indices.length,"ornaments are exactly the terminal range");
 assert.equal(to-from,3*CORN_COUNTER_ORNAMENT_TRIANGLES);
 const first=mesh.indices[from];
 assert(first>0&&first*3<mesh.positions.length);
 assert(mesh.indices.slice(0,from).every(i=>i<first),"no original indexed position references decorative tail");
 const under=slots.map(()=>0);
 for(let i=from;i<to;i+=3){
   const list=Array.from(mesh.indices.slice(i,i+3)).map(j=>localFromWorker(mesh.positions,j));
   assert(list.every(p=>p[1]>=1.198&&p[1]<1.44),"ornament born on its existing .18m platform + 1.02m tray");
   const slot=slots.findIndex(q=>list.every(([x,,z])=>inTray(x,z,q)));
   assert(slot>=0,"not in an actual stock tray's bounds");
   under[slot]++;
 }
 for(const [i,{row,stall,side}] of slots.entries())
   assert.equal(under[i],cornCounterTray(CORN_COUNTER_SEED,CORN_COUNTER_OWNER,row,stall,side,2.6).faces.length);
 assert.equal(candidate.data.inspectionStairTreads?.length,3);
 const captured=captureInspectionTileSource(candidate.natural.surfaceVertices,candidate.data);
 assert(captured&&buildInspectionNativeIndex(...captured.layerArgs));

 // Optional exact paired contract for local acceptance. CI without a second
 // checkout still runs the real worker and all of the structural assertions.
 const exactPottery=process.env.ADVISOR_CORN_POTTERY_STOCK_WORKTREE;
 const previous=exactPottery??process.env.ADVISOR_CORN_COUNTER_STOCK_WORKTREE;
 if(!previous)return;
 const stockDir=resolve(previous),git=(...a)=>
   execFileSync("git",a,{cwd:stockDir,encoding:"utf8"}).trim();
 assert.equal(git("rev-parse","HEAD"),exactPottery?"5307904fb2a4b39e340628d156ba883d32de0faf":"a8b81873c43093c70baa3e597510fd95d7be86d6");
 assert.equal(git("status","--porcelain"),"");
 const {renderTileJob:renderStock}=await import(pathToFileURL(resolve(stockDir,"src/tile-render-worker.ts")).href);
 const stock=await render(renderStock,market),stockSquare=await render(renderStock,square),original=stock.data.closeDetail;
 const primitive=(data,without)=>Object.fromEntries(Object.entries(data).filter(([k])=>!without.includes(k)));
 assert.deepEqual(squarePacket.data,stockSquare.data,"unmodified stock park and owner receipts");
 if(exactPottery){
   const oldApi=await import(pathToFileURL(resolve(stockDir,"src/corn-counter-produce.ts")).href);
   for(const {row,stall,side} of slots){
     const next=cornCounterTray(CORN_COUNTER_SEED,CORN_COUNTER_OWNER,row,stall,side,2.6),
       prior=oldApi.cornCounterTray(CORN_COUNTER_SEED,CORN_COUNTER_OWNER,row,stall,side,2.6);
     assert.deepEqual(next.base,prior.base,"no new tray tint");
     if(next.protrusion==="pottery-jar")assert.equal(prior.protrusion,"fruit-tray");
     else assert.deepEqual(next,prior,"other market display geometry stays exact");
   }
   assert.deepEqual(primitive(candidate.data,["closeDetail","inspectionCloseGroundOverlays","inspectionCornGroundCrateContact"]),
     primitive(stock.data,["closeDetail","inspectionCloseGroundOverlays","inspectionCornGroundCrateContact"]));
   const oldCrates=restoreCornGroundCrateContact(stock.data),newContact=candidate.data.inspectionCornGroundCrateContact,
     oldContact=stock.data.inspectionCornGroundCrateContact;
   assert(oldCrates&&newContact&&oldContact);
   assert.deepEqual(newContact.spans,oldContact.spans,"same exact 14 physical ground crate spans and original indices");
   const renderedTri=(m,idx)=>Array.from(idx,i=>[...m.positions.slice(i*3,i*3+3),...m.normals.slice(i*3,i*3+3),
     ...m.colors.slice(i*4,i*4+4)]);
   for(const {start,end} of newContact.spans)
     assert.deepEqual(renderedTri(draw,draw.indices.slice(start,end)),renderedTri(original,original.indices.slice(start,end)),
       "ground crate's rendered normals, positions and tints stay byte-identical");
   const [oldFrom,oldTo]=oldCrates.groundOverlays.at(-1);
   assert.equal(oldFrom,from);assert.equal(oldTo-to,12);
   assert.deepEqual(oldCrates.groundOverlays.slice(0,-1),overlays.slice(0,-1),"only the terminal render-only overlay length can differ");
   assert.deepEqual(oldCrates.indices.subarray(0,oldFrom),mesh.indices.subarray(0,from));
   for(const [key,cut] of [["positions",first*3],["normals",first*3],["colors",first*4]])
     assert.deepEqual(original[key].subarray(0,cut),mesh[key].subarray(0,cut),"the stock tray, counter and other original mesh is exact");
   const oldPacket=captureInspectionTileSource(stock.natural.surfaceVertices,stock.data);
   // The collision superset still contains both ornamental vertex tails;
   // these indices are explicitly filtered as the terminal draw-only range.
   const physical=({layerArgs:[g,t,solids,factor]},tailStart)=>[g,t,solids.map((layer,i)=>
     i===solids.length-1?{...layer,positions:layer.positions.subarray(0,first*3),indices:layer.indices.subarray(0,tailStart),
      groundOverlays:layer.groundOverlays.slice(0,-1)}:layer),factor];
   assert.deepEqual(physical(captured,from),physical(oldPacket,oldFrom),"same real native contact inputs after dropping either overlay");
 }else{

 assert.deepEqual(primitive(candidate.data,["closeDetail","inspectionCloseGroundOverlays","inspectionCornGroundCrateContact"]),
   primitive(stock.data,["closeDetail","inspectionCloseGroundOverlays"]),"rest of native worker packet and all placement owners are byte-identical");
 assert.deepEqual(overlays.slice(0,-1),stock.data.inspectionCloseGroundOverlays);
 assert.equal(original.indices.length,from);assert.equal(original.positions.length,first*3);
 for(const key of ["positions","normals","indices"])assert.deepEqual(mesh[key].slice(0,original[key].length),original[key]);
 let painted=0;
 for(let i=0;i<original.colors.length;i+=4){
   if(original.colors.slice(i,i+4).every((b,k)=>b===mesh.colors[i+k]))continue;
   const [x,y,z]=localFromWorker(original.positions,i/4);
   const q=slots.find(q=>inTray(x,z,q));
   assert(q&&y>=1.078&&y<=1.202&&mesh.colors[i+3]===original.colors[i+3],
     "non-tray colors (including all other RNG-derived awnings, crates, and table sets) changed");
   painted++;
 }
 assert.equal(painted,14*2*10*3,"only two old native tray cuboids per actual counter were repainted");
 }

 // Walk the original fully grounded ramp forward/reverse on both native
 // worker builds, comparing the entire foot trajectory, support and flank.
 const frame=new LocalRenderFrame(owner.x,owner.z);
 function worldPt(a,b){
   const x=owner.x+(a*cos+b*sin)*s.x,z=owner.z+(-a*sin+b*cos)*s.z,p=frame.sourceToRender(x,z);
   return {source:{x,z},world:{x:p.x*SCALE,z:p.z*SCALE}};
 }
 const low=worldPt(-15.20,-2.3),high=worldPt(15.65,-2.3),flank=worldPt(0,-11.1),mid=worldPt(0,-2.3);
 const tiles=new Map();
 for(const {source:p} of [low,high,flank,mid])for(const q of inspectionHalo(inspectionTile(p.x,p.z)))tiles.set(q.key,q);
 const maps=[new Map(),new Map()];
 function register(i,tile,reply){
   const pack=captureInspectionTileSource(reply.natural.surfaceVertices,reply.data),ix=pack&&buildInspectionNativeIndex(...pack.layerArgs);assert(ix);
   maps[i].set(tile.key,ix);
 }
 register(0,market,stock);register(1,market,candidate);
 for(const [key,tile] of tiles)if(key!==market.key){
   const shared=await render(renderTileJob,tile);
   // The source gate only allows the exact market owner tile, so all common
   // halo neighbours have the same stock contact in both variants.
   register(0,tile,shared);maps[1].set(key,maps[0].get(key));
 }
 const worlds=maps.map(map=>createInspectionNativeWorld({frame,index:tile=>map.get(tile.key),tileAtSource:p=>inspectionTile(p.x,p.z),
   neighbourhood:inspectionHalo,isDryWalkable(p){const g=finalSurfaceAt(p.x,p.z);return g.walkable&&g.water.kind==="none"&&g.deckHeight===null;}}));
 const trace=world=>{
   const walk=(p,d,limit)=>{
     const out=[];
     for(let i=0;i<limit&&Math.hypot(p.feet.x-d.x,p.feet.z-d.z)>.12;i++){
       p=stepInspection({...p,yaw:Math.atan2(d.x-p.feet.x,p.feet.z-d.z)},{forward:true,back:false,left:false,right:false},1/30,world);
       out.push([p.feet.x,p.feet.y,p.feet.z,p.grounded]);
     }
     return {p,out,gap:Math.hypot(p.feet.x-d.x,p.feet.z-d.z)};
   };
   const lp=beginInspection(low.world.x,low.world.z,0,world),fp=beginInspection(flank.world.x,flank.world.z,0,world);
   assert(lp?.grounded&&fp?.grounded);
   const there=walk(lp,high.world,350),back=walk(there.p,low.world,350),blocked=walk(fp,mid.world,170);
   assert(there.gap<=.12&&back.gap<=.12&&blocked.gap>6);
   assert(there.out.some(([,y,,g])=>g&&Math.abs(y-(owner.y+.18))<.002));
   return [there.out,back.out,blocked.out];
 };
 assert.deepEqual(trace(worlds[0]),trace(worlds[1]),"exact old/new physical support, ramp traversal, and blocked flank");
});
