import assert from "node:assert/strict";
import test from "node:test";
import {Worker,isMainThread,parentPort,workerData} from "node:worker_threads";
import {readFile} from "node:fs/promises";
const cases=[
 {seed:"ADVISOR-0126-ALDERWICK",name:"Hollowford House",x:-48952.642854145975,z:11612.012358859394,owner:"RESIDENT/9",photo:[-48952.570311111085,11611.55634062222],oldAcross:-1.4,variant:2757770015},
 {seed:"ADVISOR-0126-KERRAN",name:"Mossford House",x:-30828.947941710336,z:14955.702193720057,owner:"RESIDENT/59",oldAcross:-1.4,variant:2643918169},
] as const;
if(isMainThread){
 for(const sample of cases)test("actual "+sample.seed+" "+sample.name+" native front yard no longer blocks entrance",async t=>{
  const w=new Worker(new URL(import.meta.url),{workerData:sample});
  const result=await new Promise((resolve,reject)=>{w.once("message",resolve);w.once("error",reject);w.once("exit",code=>{if(code!==0)reject(Error("worker "+code));});});t.diagnostic(JSON.stringify(result));
 });
}else{
 const sample=workerData as typeof cases[number];(globalThis as {__ADVISOR_SEED__?:string}).__ADVISOR_SEED__=sample.seed;
 const [{featuresFor,finalSurfaceAt,WORLD_SEED},{inspectionTile,inspectionHalo},{residenceDoorReach},{LocalRenderFrame},{CANONICAL_METRES_PER_SOURCE_UNIT:M},{sourceUnitsPerMetreAt},{captureInspectionTileSource},{buildInspectionNativeIndex},{createInspectionNativeWorld},{INSPECTION_BODY,beginInspection,stepInspection},{buildResidenceTileShell,residenceRuntimeLayoutFactsNeeded},{retainResidenceLeaf,prepareExteriorLeaf},{buildResidenceWalkContact},{LazySimulation},{climateSampleAt},{sourceToLonLat},{assetFor,loadAssetMeshes},{inspectionCollision},{FRONT_BENCH_WIDTH_M,FRONT_BENCH_DEPTH_M}]=await Promise.all([
  import("../src/world.ts"),import("../src/inspection-view.ts"),import("../src/residence-interior-source.ts"),import("../src/render-frame.ts"),import("../src/planet.ts"),import("../src/physical-scale.ts"),import("../src/inspection-detail-cache.ts"),import("../src/inspection-native-index.ts"),import("../src/inspection-native-world.ts"),import("../src/inspection-locomotion.ts"),import("../src/residence-tile-shell.ts"),import("../src/residence-detail-leaf.ts"),import("../src/residence-walk-contact.ts"),import("../src/simulation.ts"),import("../src/climate.ts"),import("../src/planet.ts"),import("../src/asset-meshes.ts"),import("../src/inspection-contact.ts"),import("../src/front-yard-door-clearance.ts")
 ]);
 assert.equal(WORLD_SEED,sample.seed);const ownerTile=inspectionTile(sample.x,sample.z)!;
 const f=featuresFor(ownerTile).find(r=>r.kind==="residence"&&r.name===sample.name&&r.ownerId?.endsWith(sample.owner));assert(f?.ownerId&&f.entranceX!==undefined&&f.entranceZ!==undefined&&f.yawRad!==undefined);
 const m=sourceUnitsPerMetreAt(f.z),c=Math.cos(f.yawRad),s=Math.sin(f.yawRad),door={x:f.entranceX,z:f.entranceZ};
 const source=(a:number,b:number)=>({x:door.x+(a*c+b*s)*m.x,z:door.z+(-a*s+b*c)*m.z});
 const local=(p:{x:number;z:number})=>{const dx=(p.x-door.x)/m.x,dz=(p.z-door.z)/m.z;return {a:dx*c-dz*s,b:dx*s+dz*c};};
 const p="photo" in sample?{x:sample.photo[0],z:sample.photo[1]}:source(0,2.4);
 const frame=new LocalRenderFrame(p.x,p.z),project=(q:{x:number;z:number;y:number})=>{const r=frame.sourceToRender(q.x,q.z,q.y);return {x:r.x*M,y:q.y,z:r.z*M}};
 const tiles=new Map();for(const v of [p,{x:f.x,z:f.z},source(0,.52),source(0,-1.2)])for(const t of inspectionHalo(inspectionTile(v.x,v.z)!)!)tiles.set(t.key,t);
 type TileData=import("../src/geometry-core.ts").TileGeometry;
 type Idx=NonNullable<ReturnType<typeof buildInspectionNativeIndex>>;
 type Home=NonNullable<TileData["residenceInteriorSources"]>[number];
 type Packet={data?:TileData;natural?:{surfaceVertices:number};error?:string};
 let ownerGeometry:TileData|undefined,home:Home|undefined,packet:Packet|undefined;
 const indices=new Map<string,Idx>(),oldFetch=globalThis.fetch,self=Object.getOwnPropertyDescriptor(globalThis,"self");
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(q:Packet){packet=q;}}});
 globalThis.fetch=async input=>{const uri=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);if(uri.protocol!=="file:")throw Error("offline native test");return new Response(await readFile(uri));};
 try{
  const {renderTileJob}=await import("../src/tile-render-worker.ts");
  for(const t of tiles.values()){packet=undefined;await renderTileJob({tile:t,kind:"detail",includeResidenceInteriorSources:true},performance.now());const data=packet as Packet|undefined;assert(data?.data&&data.natural,data?.error);const receipt=captureInspectionTileSource(data.natural.surfaceVertices,data.data,t.key);assert(receipt);const idx=buildInspectionNativeIndex(...receipt.layerArgs);assert(idx);indices.set(t.key,idx);
   if(t.key===ownerTile.key){ownerGeometry=data.data;home=data.data.residenceInteriorSources?.find(v=>v.interiorId===f.code);}}
 }finally{globalThis.fetch=oldFetch;if(self)Object.defineProperty(globalThis,"self",self);else Reflect.deleteProperty(globalThis,"self");}
 assert(home?.closedLeafDetailRange&&ownerGeometry&&home.ownerId===f.ownerId);
 assert.equal(home.closedLeafDetailRange[1]-home.closedLeafDetailRange[0],30);
 const rows=[...tiles.values()].flatMap(t=>featuresFor(t)),benches=rows.filter(v=>v.kind==="yard-prop"&&v.label==="door-bench"&&v.ownerId===f.ownerId);
 assert(benches.length<=1);const bench=benches[0];if(bench){assert.equal(bench.variant,sample.variant);assert(bench.code.endsWith("/front"));assert(Math.abs(local(bench).a)>Math.abs(sample.oldAcross));}
 const allAssets=await loadAssetMeshes(async uri=>{const b=await readFile(new URL(uri));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)});assert.equal(allAssets.failed.length,0);
 const model=assetFor("door-bench",sample.variant);assert(model);
 for(const v of [0,1]){const mesh=assetFor("door-bench",v)!;assert(mesh);for(let i=0;i<mesh.positions.length;i+=3){assert(Math.abs(mesh.positions[i])<=FRONT_BENCH_WIDTH_M/2);assert(Math.abs(mesh.positions[i+2])<=FRONT_BENCH_DEPTH_M/2);}}
 let opened=false,exterior:ReturnType<typeof prepareExteriorLeaf>,active:ReturnType<typeof buildResidenceWalkContact>;
 const world=createInspectionNativeWorld({frame,index:t=>indices.get(t.key),tileAtSource:p=>inspectionTile(p.x,p.z),neighbourhood:inspectionHalo,isDryWalkable:p=>{const q=finalSurfaceAt(p.x,p.z);return q.walkable&&q.water.kind==="none"&&q.deckHeight===null;},openResidenceLeaf:(t,id)=>opened&&t.key===ownerTile.key&&id===home!.interiorId,activeResidenceLeaf:b=>opened&&exterior?exterior.solidsAt(86,b):[],activeResidence:()=>active});
 const startPoint=project({...p,y:f.y}),start=beginInspection(startPoint.x,startPoint.z,0,world);assert(start?.grounded);const centre=project({...source(0,.52),y:start.feet.y});assert(world.clear(centre,centre,INSPECTION_BODY));assert(world.clear(start.feet,centre,INSPECTION_BODY));
 // Exact rejected old instance in same actual house frame. Actual loaded
 // native asset facets block the former target, independent of other geometry.
 const benchOnly=(across:number,depth:number,y:number)=>{
  const triangles=[];for(let k=0;k<model.indices.length;k+=3){const tri=[0,1,2].map(j=>{const i=model.indices[k+j]*3;return project({...source(across+model.positions[i],depth+model.positions[i+2]),y:y+model.positions[i+1]});}) as [ReturnType<typeof project>,ReturnType<typeof project>,ReturnType<typeof project>];triangles.push({triangle:tri,minX:Math.min(...tri.map(v=>v.x)),maxX:Math.max(...tri.map(v=>v.x)),minY:Math.min(...tri.map(v=>v.y)),maxY:Math.max(...tri.map(v=>v.y)),minZ:Math.min(...tri.map(v=>v.z)),maxZ:Math.max(...tri.map(v=>v.z))});}
  return inspectionCollision({supports:()=>({heightM:start.feet.y,slope:0,walkable:true}),solids:()=>triangles});
 };
 assert.equal(benchOnly(sample.oldAcross,.65,f.y).clear(start.feet,centre,INSPECTION_BODY),false);
 if(bench){const l=local(bench);assert(benchOnly(l.a,l.b,bench.y).clear(start.feet,centre,INSPECTION_BODY));}
 const walk=(from:typeof start,target:{x:number;z:number})=>{let q=from;const gap=()=>Math.hypot(q.feet.x-target.x,q.feet.z-target.z);for(let i=0;i<120&&gap()>.09;i++){q=stepInspection({...q,yaw:Math.atan2(target.x-q.feet.x,q.feet.z-target.z)},{forward:true,back:false,left:false,right:false},1/30,world);assert(q.grounded);}return {q,gap:gap()};};
 const near=walk(start,centre);assert(near.gap<.09);const src=frame.renderToSource(near.q.feet.x/M,near.q.feet.z/M);assert(residenceDoorReach(home,src.x,src.z)!<=2.5);
 const a=project({...source(0,.2),y:f.y}),b=project({...source(0,-.2),y:f.y}),outsideY=world.portalSurfacePoint(a.x,a.z)?.heightM,insideY=world.portalSurfacePoint(b.x,b.z)?.heightM;assert(outsideY!==undefined&&insideY!==undefined);
 const nativeLeaf=retainResidenceLeaf(ownerGeometry.detail,home.closedLeafDetailRange);assert(nativeLeaf);
 const sim=new LazySimulation(),identity=sim.residentIdentityByCode(home.ownerId!)!,access=sim.residenceCameraAccess(home.ownerId!,home);assert(access.ok);
 const nativeExterior={tile:ownerTile,serial:1,sourceId:home.interiorId,geometry:nativeLeaf};
 const layoutFacts=residenceRuntimeLayoutFactsNeeded(sample.seed,home,ownerTile)?{identity,zone:climateSampleAt(sourceToLonLat(home.centreX,home.centreZ),home.centreY).zone}:undefined;
 const shell=buildResidenceTileShell(ownerTile,sample.seed,home,{outsideY,insideY},{groundFloorRenderLiftM:.035,layoutFacts,nativeExterior,requireNativeExterior:true});assert(shell);
 const at=(x:number,z:number,y=0)=>project(shell.placement.toWorld(x,z,y));
 assert(walk(near.q,at(0,1.2)).gap>.7); // legitimate closed door remains physical
 const tf=new LocalRenderFrame(ownerTile.minX+ownerTile.size/2,ownerTile.minZ+ownerTile.size/2),pivot=shell.placement.toWorld(-shell.placement.closedLeaf.widthM/2,.34,0);exterior=prepareExteriorLeaf(nativeLeaf,tf.sourceToRender(pivot.x,pivot.z,pivot.y),frame.patchTransform(ownerTile));assert(exterior);
 opened=true;active=buildResidenceWalkContact(shell.shell,shell.floor.floorY,{project:at,local:(x,z)=>shell.placement.fromWorld({...frame.renderToSource(x/M,z/M),y:shell.floor.floorY})},undefined,true);assert(active);
 const entered=walk(near.q,at(0,1.2));assert(entered.gap<.09);const returned=walk(entered.q,centre);assert(returned.gap<.09);
 let safeUnchanged:string|undefined;
 if(sample.seed==="ADVISOR-0126-KERRAN"){
  // Genuine pre-change safe Kerran 8m townhouse; unchanged exact source
  // identity, pose, art variant, and sufficient stock full envelope.
  const st=inspectionTile(-34001.17059561481,23536.38349371011)!;
  const rr=inspectionHalo(st)!.flatMap(t=>featuresFor(t));
  const safeHome=rr.find(r=>r.kind==="residence"&&r.name==="Stonewright House"&&r.ownerId?.endsWith("/RESIDENT/1516"));assert(safeHome?.ownerId);
  const safeBench=rr.find(r=>r.kind==="yard-prop"&&r.label==="door-bench"&&r.ownerId===safeHome.ownerId);assert(safeBench);
  assert.deepEqual([safeBench.x,safeBench.z,safeBench.variant],[-34001.56112385629,23536.29119931776,1748512319]);
  assert.equal(safeHome.widthM,8);safeUnchanged=safeBench.code;
 }
 parentPort!.postMessage({safeUnchanged,sample,door,owner:home.ownerId,tile:ownerTile.key,indices:indices.size,oldBenchBlocked:true,bench:bench?{id:bench.code,variant:bench.variant,x:bench.x,z:bench.z,local:local(bench)}:"omitted unsafe decoration",closedLeafRange:home.closedLeafDetailRange,approach:local(src),entered:entered.gap,returned:returned.gap});
}
