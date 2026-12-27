import test from "node:test";
import assert from "node:assert/strict";
import {isMainThread,parentPort,Worker,workerData} from "node:worker_threads";
import type {Geometry} from "../src/geometry-core.ts";
const sites=[
 {seed:"ADVISOR-0126-ALDERWICK",code:"-193/44",x:-49257.71428265436,z:11414.678503885412},
 {seed:"ADVISOR-0126-KERRAN",code:"-121/59",x:-30857.485754434667,z:15223.047446462424}
] as const;
if(isMainThread){
 for(const site of sites)test("native ordinary route fixture feasibility "+site.seed,async t=>{
  const worker=new Worker(new URL(import.meta.url),{workerData:site});
  const receipt=await new Promise<unknown>((ok,fail)=>{worker.once("message",ok);worker.once("error",fail);worker.once("exit",code=>{if(code)fail(Error("worker exit "+code));});});
  t.diagnostic(JSON.stringify(receipt));
 });
}else{
 const s=workerData as typeof sites[number];(globalThis as {__ADVISOR_SEED__?:string}).__ADVISOR_SEED__=s.seed;
 const [{buildTile},{rebuildNaturalSurface},{refineTileSurfacePresentation},{appendWildernessGeometry},{convertTileGeometryToEnu,LocalRenderFrame},{inspectionTile},{prepareCaveMouthPacket,caveMouthFootprint,rawMineRenderGeometry},{planCaveInterior,nearbyCaveSections},{buildCaveShell},{planOrdinaryCaveRouteLights,planOrdinaryNativeRouteLights,installedOrdinaryCaveRouteLights,routeLightVisible,CAVE_ROUTE_LIGHTS},{MEDIEVAL_WORLD_PROP_RECIPES},{FUNGAL_ART_RECIPES},{sourceUnitsPerMetreAt}]=await Promise.all([
  import("../src/geometry-core.ts"),import("../src/natural-surface-mesh.ts"),import("../src/surface-refinement.ts"),import("../src/wilderness-geometry.ts"),import("../src/render-frame.ts"),import("../src/inspection-view.ts"),import("../src/cave-runtime-packet.ts"),import("../src/cave-room-plan.ts"),import("../src/cave-shell-mesh.ts"),import("../src/ordinary-cave-route-lights.ts"),import("../src/medieval-world-prop-recipes.ts"),import("../src/fungal-prop-art.ts"),import("../src/physical-scale.ts")
 ]);
 const id=s.seed+"/COUNTRYSIDE/"+s.code+"/0/ENTRANCE",tile=inspectionTile(s.x,s.z)!;
 const empty:Geometry={positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()};
 const n=rebuildNaturalSurface(tile,empty);let data=buildTile(tile,{skipBaseTerrain:n.replaced});if(n.replaced)data.terrain=n.geometry;data=refineTileSurfacePresentation(tile,data,n.replaced,n.waterBoundary4);appendWildernessGeometry(tile,data);convertTileGeometryToEnu(tile,data);
 const mouth=data.caveMouthReceipts?.find(r=>r.interiorId===id);assert(mouth);
 const plan=planCaveInterior(s.seed,caveMouthFootprint(mouth))!;
 const packet=prepareCaveMouthPacket(tile,data,n.replaced?n.surfaceVertices:0,mouth,plan,new LocalRenderFrame(s.x,s.z),"cave",undefined,s.seed);assert(packet?.first.nativeFixtures);
 const stockPacket=prepareCaveMouthPacket(tile,data,n.replaced?n.surfaceVertices:0,mouth,plan,new LocalRenderFrame(s.x,s.z),"cave");assert(stockPacket);

 const stock=buildCaveShell(plan,plan.rooms.map(r=>r.id));assert(stock);
 const rects=packet.first.nativeFixtures.rects,occupied=new Map<string,{x0:number;x1:number;z0:number;z1:number}>();
 const u=sourceUnitsPerMetreAt(mouth.sourceZ),c=Math.cos(mouth.yawRad),sn=Math.sin(mouth.yawRad);
 const local=(x:number,z:number)=>{const e=(x-mouth.sourceX)/u.x,f=(z-mouth.sourceZ)/u.z;return [e*c+f*sn,-e*sn+f*c] as const;};
 const put=(key:string,x:number,z:number,r:number)=>{const [a,b]=local(x,z);occupied.set(key,{x0:a-r,x1:a+r,z0:b-r,z1:b+r});};
 const fungal=new Map<string,{id:string;owner:string;head:readonly [number,number,number];rangeM:number}>();
 for(const room of plan.rooms){
  const sec=packet.section(nearbyCaveSections(plan,room.id))!;
  const commit={interiorId:id,outsideSurfaceKey:tile.key,ownerSerial:1,displaySerial:1,collisionSerial:1,nativeSerial:1,sectionId:room.id,loadedSectionKey:sec.loadedSectionKey,open:true,side:"underground" as const,fixtures:{complete:true,nativeSerial:1,rects:[]}};
  for(const p of packet.dressing(s.seed,sec,commit)){
   const r=MEDIEVAL_WORLD_PROP_RECIPES[p.model].footprintM;put(p.id,p.x,p.z,Math.hypot(...r)*.5+.08);
  }
  const f=packet.fungalDressing(s.seed,sec,commit);
  for(const p of f.props){
   assert(p.art.family==="fungal");
   const size=FUNGAL_ART_RECIPES[p.art.kind].sizeM;put(p.id,p.x,p.z,Math.hypot(size[0],size[2])*(p.scale??1)*.5+.15);
  }
  for(const l of f.lights){
   const [x,z]=local(l.x,l.z),owner=stock.ground(x,z,id)?.owner;assert(owner);
   fungal.set(l.id,{id:l.id,owner,head:[x,l.y-mouth.thresholdHeightM,z],rangeM:l.rangeM});
  }
 }
 const occupiedRows=[...occupied.values()],lightRows=[...fungal.values()];
 const lights=planOrdinaryCaveRouteLights(plan,stock,rects,occupiedRows,lightRows,d=>console.log("DIAGNOSTIC",JSON.stringify(d)));
 console.log(JSON.stringify({id,rooms:plan.rooms.length,width:mouth.widthM,rects,occupied:occupied.size,fungal:lightRows,lights:lights?.lamps.length}));
 assert(lights,"true native route coverage without invented mount");
 const adapted=planOrdinaryNativeRouteLights(s.seed,caveMouthFootprint(mouth),plan,stock,rects);
 assert(adapted,"same production source planner");
 const realIds=new Set<string>();

 assert.deepEqual(lights,planOrdinaryCaveRouteLights(plan,stock,rects,occupiedRows,lightRows));
 assert(!planOrdinaryCaveRouteLights(plan,stock,[],occupiedRows,lightRows),"missing portal receipt");
 for(const room of plan.rooms){
  const shell=buildCaveShell(plan,nearbyCaveSections(plan,room.id))!;
  const lamps=installedOrdinaryCaveRouteLights(shell,adapted.lamps);
  const sec=packet.section(nearbyCaveSections(plan,room.id))!;
  const commit={interiorId:id,outsideSurfaceKey:tile.key,ownerSerial:1,displaySerial:1,collisionSerial:1,nativeSerial:1,sectionId:room.id,loadedSectionKey:sec.loadedSectionKey,open:true,side:"underground" as const,fixtures:{complete:true,nativeSerial:1,rects:[]}};
  const render=packet.renderRouteLights(sec),sources=packet.routeLights(sec,commit);
  assert.equal(rawMineRenderGeometry(sec),undefined,"ordinary cave fixtures never acquire raw mine tags");
  const baseline=stockPacket.section(nearbyCaveSections(plan,room.id))!;
  assert.deepEqual(packet.dressing(s.seed,sec,commit),stockPacket.dressing(s.seed,baseline,commit));
  assert.deepEqual(packet.fungalDressing(s.seed,sec,commit),stockPacket.fungalDressing(s.seed,baseline,commit));
  assert.equal(stockPacket.renderRouteLights(baseline),undefined);
  const unknown={...commit,fixtures:{...commit.fixtures,rects:[{kind:"structure" as const,x0:0,x1:1,z0:0,z1:1}]}};
  assert.equal(packet.routeLights(sec,unknown).length,0);

  assert.deepEqual(sources.map(l=>l.id),lamps.map(l=>l.id));
  assert.equal(packet.routeLights(sec,{...commit,displaySerial:2}).length,0);
  assert.equal(packet.routeLights(sec,{...commit,side:"surface"}).length,0);
  assert.equal(packet.routeLights({...sec},commit).length,0);
  assert.equal(packet.renderRouteLights({...sec}),undefined);
  for(const l of sources)realIds.add(l.id);
  for(const k of ["positions","normals","colors","indices"] as const)assert.deepEqual(sec.geometry[k].length, shell.geometry[k].length);
  assert.deepEqual(sec.geometry.colors,shell.geometry.colors);
  assert.deepEqual(sec.geometry.indices,shell.geometry.indices);
  if(lamps.length){
   assert(render);assert.equal(render.mounts.length,lamps.length);assert.deepEqual(packet.dressing(s.seed,sec,unknown),[]);assert.deepEqual(packet.fungalDressing(s.seed,sec,unknown),{props:[],lights:[]});assert.equal(render.geometry.indices.length-sec.geometry.indices.length, lamps.length*90);
   for(const k of ["positions","normals","colors","indices"] as const)assert.deepEqual(render.geometry[k].slice(0,sec.geometry[k].length),sec.geometry[k]);
   assert(render.geometry.colors.slice(sec.geometry.colors.length).every((v,i)=>i%4!==3||v===0));
  }else assert.equal(render,undefined);

  assert(lamps.every(l=>shell.loadedNativeWall(...l.cell)===l.owner));
  for(const p of adapted.samples.filter(p=>p.owner===room.id)){
   const all=[...lamps.map(l=>({...l,rangeM:CAVE_ROUTE_LIGHTS.rangeM})),...lightRows];
   assert(all.some(l=>routeLightVisible(plan,shell,l,p.x,p.z,p.roster,Math.min(l.rangeM-.25,CAVE_ROUTE_LIGHTS.coverageM))));
  }
 }
 assert.equal(realIds.size,adapted.lamps.length);
 parentPort!.postMessage({id,rooms:plan.rooms.length,lamps:adapted.lamps.length,samples:adapted.samples.length,occupied:occupied.size,fungal:fungal.size});
}
