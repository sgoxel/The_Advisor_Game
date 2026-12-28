import assert from "node:assert/strict";
import test from "node:test";
import {isMainThread,parentPort,Worker,workerData} from "node:worker_threads";
import type {Geometry} from "../src/geometry-core.ts";
const cases={
 ALDERWICK:{name:"Reedwell Hall",x:-48956.78519395507,z:11609.20859091165,kind:"mine",ux:-48508.49072508867,uz:11652.718504769502,id:"ADVISOR-0126-ALDERWICK/COUNTRYSIDE/-190/45/0/ENTRANCE"},
 KERRAN:{name:"Ald Keep",x:-41095.43418933238,z:15684.01326951478,kind:"cave",ux:-38502.90381362124,uz:11674.334526029348,id:"ADVISOR-0126-KERRAN/COUNTRYSIDE/-151/45/0/ENTRANCE"},
} as const;
type Key=keyof typeof cases;
const empty=():Geometry=>({positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()});
if(isMainThread){
 test("dedicated cave material uses only exact native rock RGB and preserves torch emission untouched",async()=>{
  const pc=await import("playcanvas"),{installKerranBakedCaveSurfaceMaterial}=await import("../src/moss-cave-material.ts"),{CAVE_NATIVE_SURFACE_PALETTE,nativeCavePaletteRole}=await import("../src/cave-surface-palette.ts");
  const m=new pc.StandardMaterial();
  m.emissive.set(1,.54,.23);m.emissiveVertexColor=true;m.emissiveVertexColorChannel="aaa";
  installKerranBakedCaveSurfaceMaterial(m,"real-baked-cave");
  assert.deepEqual([m.emissive.r,m.emissive.g,m.emissive.b],[1,.54,.23]);
  assert.equal(m.emissiveVertexColor,true);assert.equal(m.emissiveVertexColorChannel,"aaa");
  for(const [role,rgb] of Object.entries(CAVE_NATIVE_SURFACE_PALETTE))assert.equal(nativeCavePaletteRole(rgb),role);
  for(const rgb of [[83,61,41],[58,54,49],[254,144,45],[255,225,122],[102,88,72]])assert.equal(nativeCavePaletteRole(rgb),undefined);
  for(const lang of [pc.SHADERLANGUAGE_GLSL,pc.SHADERLANGUAGE_WGSL]){
   const chunks=m.getShaderChunks(lang),source=chunks.get("litUserMainStartPS")!;
   assert(source.includes("nativeRock")&&source.includes("sdGrad=sdGrad*nativeRock")&&source.includes("vNormalW.y"));
   assert(chunks.has("diffusePS")&&chunks.has("normalMapPS")&&chunks.has("glossPS"));
   assert(!chunks.has("emissivePS"));
  }
  m.destroy();
 });
 for(const key of Object.keys(cases) as Key[])test("native "+cases[key].name+" and "+cases[key].kind+" use distinct physical material roles on actual "+key+" seed",async t=>{
  const w=new Worker(new URL(import.meta.url),{workerData:key});
  const result=await new Promise((resolve,reject)=>{w.once("message",resolve);w.once("error",reject);w.once("exit",c=>{if(c!==0)reject(Error("native worker exit "+c));});});
  assert(result);t.diagnostic(JSON.stringify(result));
 });
}else{
 const key=workerData as Key,site=cases[key],seed="ADVISOR-0126-"+key;
 (globalThis as {__ADVISOR_SEED__?:string}).__ADVISOR_SEED__=seed;
 const [{featuresFor,finalSurfaceAt,WORLD_SEED},{inspectionTile},{buildTile},{buildResidenceTileShell},{buildResidenceShellMesh},{WORLD_SURFACE},{LocalRenderFrame,convertTileGeometryToEnu},{planNativeKeepInterior},{planNativeChateau},{rebuildNaturalSurface},{refineTileSurfacePresentation},{appendWildernessGeometry},{caveMouthFootprint,prepareCaveMouthPacket,rawMineRenderGeometry},{planCaveInterior,nearbyCaveSections},{planMineInterior},{buildMineShell},{nativeCavePaletteRole},{unpackMineSurface,MINE_SURFACE_KIND}]=await Promise.all([
  import("../src/world.ts"),import("../src/inspection-view.ts"),import("../src/geometry.ts"),import("../src/residence-tile-shell.ts"),import("../src/residence-shell-mesh.ts"),import("../src/world-metal.ts"),import("../src/render-frame.ts"),import("../src/keep-native-plan.ts"),import("../src/chateau-native-plan.ts"),import("../src/natural-surface-mesh.ts"),import("../src/surface-refinement.ts"),import("../src/wilderness-geometry.ts"),import("../src/cave-runtime-packet.ts"),import("../src/cave-room-plan.ts"),import("../src/mine-route-plan.ts"),import("../src/mine-shell-geometry.ts"),import("../src/cave-surface-palette.ts"),import("../src/mine-surface-encoding.ts")
 ]);
 assert.equal(WORLD_SEED,seed);
 const tile=inspectionTile(site.x,site.z)!,f=featuresFor(tile).find(v=>v.kind==="keep"&&v.name===site.name);assert(f);
 const keep=key==="ALDERWICK"?planNativeKeepInterior(seed,tile,f):undefined;
 const chateau=key==="KERRAN"?planNativeChateau(seed,tile,f):undefined;
 const native=buildTile(tile,{skipBaseTerrain:true,includeResidenceInteriorSources:true}),source=native.residenceInteriorSources?.find(v=>v.interiorId===f.code);assert(source&&source.closedLeafDetailRange);
 const point=(z:number)=>keep?keep.toWorld(0,z,0):chateau!.toWorld(chateau!.doorX,z,0);
 const a=point(-.2),b=point(.2),seam={outsideY:finalSurfaceAt(a.x,a.z).groundHeight,insideY:finalSurfaceAt(b.x,b.z).groundHeight};
 const packet=buildResidenceTileShell(tile,seed,source,seam,{groundFloorRenderLiftM:.035});assert(packet&&packet.shell.storeys>=3);
 const g=packet.mesh.geometry,flags=new Set(g.colors.filter((_,i)=>i%4===3)),triTag=(i:number)=>g.colors[g.indices[i]*4+3];
 assert(flags.has(WORLD_SURFACE.flagstone)&&flags.has(WORLD_SURFACE.ceilingStone)&&flags.has(WORLD_SURFACE.wood));
 assert(native.structures.colors.some((v,i)=>i%4===3&&v===WORLD_SURFACE.stone));
 // Every tagged native worker face must be one exact inward wall quad of
 // this owner, not its exterior/reveal/turret/window/roof.
 const {nativeMasonryInteriorFaces}=await import("../src/native-masonry-faces.ts"),{CANONICAL_METRES_PER_SOURCE_UNIT:M,wrapSourceX}=await import("../src/planet.ts");
 const ownerPlan=keep??chateau!;assert(ownerPlan);
 const nativeFaces=ownerPlan.walls.flatMap(box=>nativeMasonryInteriorFaces(box,ownerPlan.wallThicknessM).map(face=>({box,face})));
 const sg=native.structures,ox=tile.minX+tile.size/2,oz=tile.minZ+tile.size/2;
 let insideWallVerts=0;
 for(let v=0;v<sg.colors.length/4;v++)if(sg.colors[v*4+3]===WORLD_SURFACE.interiorMasonry){
  insideWallVerts++;
  const x=wrapSourceX(ox+sg.positions[v*3]-source.centreX)/source.unitsPerMetreX,z=(oz+sg.positions[v*3+2]-source.centreZ)/source.unitsPerMetreZ;
  const a=x*source.cosYaw-z*source.sinYaw,n=source.halfDepthM-x*source.sinYaw-z*source.cosYaw,y=sg.positions[v*3+1]*M-source.centreY;
  const nx=sg.normals[v*3]*source.unitsPerMetreX,nz=sg.normals[v*3+2]*source.unitsPerMetreZ,
   normalAcross=nx*source.cosYaw-nz*source.sinYaw,normalIn=-nx*source.sinYaw-nz*source.cosYaw;
  const eps=.004;
  assert(Math.abs(sg.normals[v*3+1])<.001);
  assert(nativeFaces.some(({box:[l,b,q,r,t,f],face})=>a>=l-eps&&a<=r+eps&&n>=q-eps&&n<=f+eps&&y>=b-eps&&y<=t+eps&&
    (face===0?Math.abs(n-f)<eps&&normalIn>0:face===1?Math.abs(a-r)<eps&&normalAcross>0:face===2?Math.abs(n-q)<eps&&normalIn<0:Math.abs(a-l)<eps&&normalAcross<0)));
 }
 assert.equal(insideWallVerts,nativeFaces.length*6);
 assert(insideWallVerts>0);

 assert(native.residenceGlass.colors.every((v,i)=>i%4!==3||v===255));
 for(const [i,j] of packet.mesh.supports)for(let n=i;n<j;n++)assert([WORLD_SURFACE.flagstone,WORLD_SURFACE.wood].includes(triTag(n) as 244|224));
 let roof=0;for(let i=0;i<g.indices.length;i+=3)if(triTag(i)===WORLD_SURFACE.ceilingStone&&g.normals[g.indices[i]*3+1]<-.99)roof+=1;
 assert.equal(roof,2*(packet.shell.ceiling.panels.length+packet.shell.floors.slice(1).reduce((n,f)=>n+f.panels.length,0)));
 const frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2);
 const reference=buildResidenceShellMesh(packet.shell,(x,z,y)=>{const p=packet.placement.toWorld(x,z,y);return frame.sourceToRender(p.x,p.z,p.y);},.035,true,undefined,{floor:"plank",wall:"timber"});
 assert(reference);for(const k of ["positions","normals","indices"] as const)assert.deepEqual(g[k],reference.geometry[k]);
 assert.deepEqual(packet.mesh.supports,reference.supports);assert.deepEqual(packet.mesh.roomLeaves,reference.roomLeaves);assert.deepEqual(packet.mesh.ceilingUndersides,reference.ceilingUndersides);
 const caveTile=inspectionTile(site.ux,site.uz)!,caveFrame=new LocalRenderFrame(site.ux,site.uz),terrain=rebuildNaturalSurface(caveTile,empty());
 let data=buildTile(caveTile,{skipBaseTerrain:terrain.replaced});
 if(terrain.replaced)data.terrain=terrain.geometry;
 data=refineTileSurfacePresentation(caveTile,data,terrain.replaced,terrain.waterBoundary4);
 appendWildernessGeometry(caveTile,data);convertTileGeometryToEnu(caveTile,data);
 const mouth=(site.kind==="mine"?data.mineMouthReceipts:data.caveMouthReceipts)?.find(m=>m.interiorId===site.id);assert(mouth);
 const foot=caveMouthFootprint(mouth),mine=site.kind==="mine"?planMineInterior(seed,foot):undefined;
 const plan=mine?.shell??planCaveInterior(seed,foot)!;assert(plan);
 const prepared=prepareCaveMouthPacket(caveTile,data,terrain.replaced?terrain.surfaceVertices:0,mouth,plan,caveFrame,site.kind,mine?(_plan,ids)=>buildMineShell(mine,ids):undefined);assert(prepared);
 const room=plan.rooms.find(r=>r.id.endsWith(site.kind==="mine"?"/WORK":"/HALL"));assert(room);
 const section=prepared.section(nearbyCaveSections(plan,room.id));assert(section);
 assert.equal(section.localGround(room.point[0],room.point[1],mouth.interiorId)?.owner,room.id);
 const counts={floor:0,wall:0,roof:0,fixture:0};
 if(site.kind==="cave"){
  assert(section.hasBakedTorchMaterial&&section.pilotTorches.length);
  for(let i=0;i<section.geometry.colors.length;i+=4){const role=nativeCavePaletteRole(section.geometry.colors.subarray(i,i+3));counts[role??"fixture"]++;}
  assert(counts.floor>0&&counts.wall>0&&counts.roof>0&&counts.fixture>0);
  for(const rgb of [[83,61,41],[58,54,49],[254,144,45],[255,225,122]])assert.equal(nativeCavePaletteRole(rgb),undefined);
 }else{
  const mesh=rawMineRenderGeometry(section);assert(mesh);
  for(let i=0;i<mesh.colors.length/4;i++){const kind=unpackMineSurface(mesh.colors[i*4+3]).kind,ny=mesh.normals[i*3+1];if(kind===MINE_SURFACE_KIND.earth)counts.floor++;else if(kind===MINE_SURFACE_KIND.stone){if(ny<-.60)counts.roof++;else counts.wall++;}else counts.fixture++;}
  assert(counts.floor>0&&counts.wall>0&&counts.roof>0&&counts.fixture>0);
 }
 parentPort!.postMessage({seed,owner:f.code,tile:tile.key,triangles:g.indices.length/3,flags:[...flags],ceilingFaces:roof,underground:site.id,counts});
}
