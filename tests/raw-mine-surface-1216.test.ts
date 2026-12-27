import assert from "node:assert/strict";
import test from "node:test";
import {isMainThread,parentPort,Worker,workerData} from "node:worker_threads";
import type {Geometry} from "../src/geometry-core.ts";
const fixtures=[
 {seed:"ADVISOR-0126-ALDERWICK",x:-48508.49072508867,z:11652.718504769502,id:"ADVISOR-0126-ALDERWICK/COUNTRYSIDE/-190/45/0/ENTRANCE"},
 {seed:"ADVISOR-0126-KERRAN",x:-38321.44147833677,z:11855.43407515254,id:"ADVISOR-0126-KERRAN/COUNTRYSIDE/-150/46/0/ENTRANCE"},
] as const;
if(isMainThread){
 for(const fixture of fixtures)test(`actual ${fixture.seed} unbaked native mine render tags preserve raw and WORK`,async t=>{
  const worker=new Worker(new URL(import.meta.url),{workerData:fixture});
  const result=await new Promise<{id:string;variant:string;quads:number;vertices:number;frontier:number}>((resolve,reject)=>{
   worker.once("message",resolve);worker.once("error",reject);worker.once("exit",code=>{if(code!==0)reject(Error(`worker exit ${code}`));});
  });
  assert.equal(result.id,fixture.id);assert.ok(result.quads>0);assert.equal(result.vertices,result.quads*4);assert.ok(result.frontier>0);
  t.diagnostic(JSON.stringify(result));
 });
}else{
 const fixture=workerData as typeof fixtures[number];
 (globalThis as {__ADVISOR_SEED__?:string}).__ADVISOR_SEED__=fixture.seed;
 const [{buildTile},{rebuildNaturalSurface},{refineTileSurfacePresentation},{appendWildernessGeometry},{convertTileGeometryToEnu,LocalRenderFrame},{inspectionTile},{caveMouthFootprint,prepareCaveMouthPacket,rawMineRenderGeometry},{planMineInterior},{buildCaveShell,CAVE_CELL_M:S},{buildMineShell,readStockMineTimber},{mineNativeSurfaceKinds,MINE_SURFACE_KIND}]=await Promise.all([
  import("../src/geometry-core.ts"),import("../src/natural-surface-mesh.ts"),import("../src/surface-refinement.ts"),import("../src/wilderness-geometry.ts"),import("../src/render-frame.ts"),import("../src/inspection-view.ts"),import("../src/cave-runtime-packet.ts"),import("../src/mine-route-plan.ts"),import("../src/cave-shell-mesh.ts"),import("../src/mine-shell-geometry.ts"),import("../src/mine-surface-encoding.ts"),
 ]);
 const empty:Geometry={positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()};
 const tile=inspectionTile(fixture.x,fixture.z)!;assert(tile);
 const natural=rebuildNaturalSurface(tile,empty);let data=buildTile(tile,{skipBaseTerrain:natural.replaced});
 if(natural.replaced)data.terrain=natural.geometry;data=refineTileSurfacePresentation(tile,data,natural.replaced,natural.waterBoundary4);
 appendWildernessGeometry(tile,data);convertTileGeometryToEnu(tile,data);
 const mouth=data.mineMouthReceipts?.find(r=>r.interiorId===fixture.id);assert(mouth,"native finest tile emits exact mine owner");
 const plan=planMineInterior(fixture.seed,caveMouthFootprint(mouth));assert(plan);
 const ids=plan.shell.rooms.map(r=>r.id);
 const check=(roster:readonly string[])=>{
  const raw=buildCaveShell(plan.shell,roster)!;assert(raw);
  const before=buildMineShell({...plan,workChamber:"unrecognized-work-role"},roster)!;
  const after=buildMineShell(plan,roster)!;assert(before&&after);
  for(const key of ["positions","normals","indices"] as const)assert.deepEqual(after.geometry[key],before.geometry[key]);
  assert.deepEqual(after.supports,before.supports);assert.deepEqual(after.stepRisers,before.stepRisers);
  assert.equal(after.cellCount,before.cellCount);assert.equal(after.frontierFaces,before.frontierFaces);
  assert.deepEqual(readStockMineTimber(after),readStockMineTimber(before));
  // Independently derive expected quad locations from the emitted wall oracle
  // at every native loaded cell and require an exact vertex/RGB mask.
  const expected=new Set<number>(),g=raw.geometry;
  for(let k=0;k<g.indices.length;k+=6){
   const vs=[...new Set(g.indices.subarray(k,k+6))];assert.equal(vs.length,4);
   const xs=vs.map(v=>g.positions[v*3]),zs=vs.map(v=>g.positions[v*3+2]);
   const x=Math.min(...xs),z=Math.min(...zs);
   if(Math.max(...xs)-x!==S||Math.max(...zs)!==z||!vs.every(v=>g.normals[v*3+2]<-.999))continue;
   const cellI=x/S,cellJ=z/S-1;
   if(raw.loadedNativeWall(cellI,cellJ,0,1)===plan.workChamber){
    assert.equal(raw.nativeCellOwner(x+S/2,z+S/2),undefined,"not a loaded/unloaded seam");
    for(const v of vs)expected.add(v);
   }
  }
  const actual=new Set<number>();
  for(let v=0;v<before.geometry.colors.length/4;v++){
   const a=after.geometry.colors.subarray(v*4,v*4+4),b=before.geometry.colors.subarray(v*4,v*4+4);
   assert.equal(a[3],b[3]);
   if(a[0]!==b[0]||a[1]!==b[1]||a[2]!==b[2]){actual.add(v);assert.ok(a[0]>b[0]&&a[1]>b[1]&&a[2]>b[2]);}
  }
  assert.deepEqual(actual,expected);assert.deepEqual(buildMineShell(plan,roster)!.geometry.colors,after.geometry.colors);
  const wood=readStockMineTimber(after)!.length;
  const tags=mineNativeSurfaceKinds(after.geometry,after.supports,wood)!;
  assert.deepEqual(tags,mineNativeSurfaceKinds(before.geometry,before.supports,wood));
  for(const v of actual)assert.equal(tags[v],MINE_SURFACE_KIND.stone);
  return {before,after,count:actual.size};
 };
 const full=check(ids);assert(full.count>0);
 const entry=check(ids.filter(id=>id!==plan.workChamber));assert.equal(entry.count,0);assert(entry.after.frontierFaces>0);
 const partial=check([plan.shell.entranceId,plan.workChamber]);assert.equal(partial.count,full.count);assert(partial.after.frontierFaces>0);
 const frame=new LocalRenderFrame(mouth.sourceX,mouth.sourceZ),vertices=natural.replaced?natural.surfaceVertices:0;
 const packet=prepareCaveMouthPacket(tile,data,vertices,mouth,plan.shell,frame,"mine",(_p,loaded)=>buildMineShell(plan,loaded),fixture.seed);assert(packet);
 const stockPacket=prepareCaveMouthPacket(tile,data,vertices,mouth,plan.shell,frame,"mine",(_p,loaded)=>buildMineShell({...plan,workChamber:"unrecognized-work-role"},loaded));assert(stockPacket);
 const section=packet.section(ids),stock=stockPacket.section(ids);assert(section&&stock);
 assert.equal(packet.renderRouteLights(section),undefined,"even with route-light SEED, real mine never receives ordinary cave fixture geometry");
 assert.equal(packet.renderRouteLights(packet.first),undefined);
 for(const key of ["positions","normals","indices"] as const)assert.deepEqual(section.geometry[key],stock.geometry[key]);
 assert.equal(section.geometry.colors.length,stock.geometry.colors.length);
 for(let v=0;v<section.geometry.colors.length;v+=4)assert.equal(section.geometry.colors[v+3],stock.geometry.colors[v+3]);
 const rawTags=mineNativeSurfaceKinds(full.after.geometry,full.after.supports,readStockMineTimber(full.after)!.length)!;
 const countByKind=[0,0,0,0];
 const packedByKind=[0,0,0,0];
 const alphaHistogram:Record<number,number>={};
 let rawAlphaWrong=0;
 for(let i=0;i<rawTags.length;i++){
  const byte=section.geometry.colors[i*4+3],tag=rawTags[i];
  countByKind[tag]++;packedByKind[Math.floor(byte/64)]++;
  alphaHistogram[byte]=(alphaHistogram[byte]??0)+1;
  if(Math.floor(byte/64)!==tag)rawAlphaWrong++;
 }
 assert.equal(section.hasMineLanternMaterial,false);
 const beforeColors=section.geometry.colors.slice(),render=rawMineRenderGeometry(section)!;assert(render);
 assert.notEqual(render.colors,section.geometry.colors);
 for(const key of ["positions","normals","indices","uvs"] as const)assert.equal(render[key],section.geometry[key]);
 assert.deepEqual(section.geometry.colors,beforeColors);
 for(let v=0;v<rawTags.length;v++){
  assert.deepEqual(render.colors.slice(v*4,v*4+3),beforeColors.slice(v*4,v*4+3));
  assert.equal(render.colors[v*4+3],rawTags[v]*64);
 }
 assert.deepEqual(rawMineRenderGeometry(section)?.colors,render.colors);
 assert.equal(rawMineRenderGeometry({...section}),undefined,"copied/unowned receipt");
 assert.equal(rawMineRenderGeometry({geometry:full.after.geometry}),undefined,"raw lookalike");
 const first=rawMineRenderGeometry(packet.first)!;assert(first);
 assert.equal(first.positions,packet.first.geometry.positions);
 assert.equal(rawMineRenderGeometry({geometry:packet.first.geometry}),undefined);

 assert.equal(rawAlphaWrong,rawTags.length);
 assert(countByKind[0]>0&&countByKind[1]>0&&countByKind[2]>0);
 parentPort!.postMessage({id:fixture.id,variant:plan.variant,quads:full.count/4,vertices:full.count,frontier:entry.after.frontierFaces,hasMineLanternMaterial:section.hasMineLanternMaterial,countByKind,packedByKind,alphaHistogram,rawAlphaWrong});

}
