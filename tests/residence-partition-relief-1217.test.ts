import assert from "node:assert/strict";
import test from "node:test";
import {createHash} from "node:crypto";
import {isMainThread,parentPort,Worker,workerData} from "node:worker_threads";
const fixtures=[
 {seed:"ADVISOR-0126-ALDERWICK",name:"Hearthbrook House",x:-48948.06200933019,z:11616.464628623502,suffix:"/RESIDENCE/37"},
 {seed:"ADVISOR-0126-KERRAN",name:"Mill House",x:-30821.691708870847,z:14960.368702168036,suffix:"/RESIDENCE/56"},
] as const;
if(isMainThread){
 test("residence-only optional profile preserves all stock material shader chunks and uses the existing procedural normal path",async()=>{
  const {surfaceDetailChunks}=await import("../src/surface-detail.ts");
  const hash=(s:unknown)=>createHash("sha256").update(JSON.stringify(s)).digest("hex");
  const lit=surfaceDetailChunks("lit"),terrain=surfaceDetailChunks("terrain");
  assert.equal(hash(lit),"a9a1a9036cf99b327f3abbe9d0a1be5dac66691b8a4b918d9705425406016078");
  assert.equal(hash(terrain),"5f416557876734da993287f5b60191f87e6e20bdb2ccab98019d8ab43b7dd0fd");
  assert.deepEqual(surfaceDetailChunks("terrain",true),terrain);
  const profile=surfaceDetailChunks("lit",true);
  for(const [before,after,decl] of [[lit.glslMainStart,profile.glslMainStart,profile.glslDeclaration],[lit.wgslMainStart,profile.wgslMainStart,profile.wgslDeclaration]]){
   assert(decl.includes("sdPartitionRelief"));assert(after.includes("sdPartitionRelief > 0.5")&&after.includes("sdNy < 0.2")&&after.includes("232.0")&&after.includes("178.0, 172.0, 149.0")&&after.includes("2.05")&&after.includes("1.9"));
   assert(after.includes("sdFp < 0.45")&&after.includes("1.65")&&after.includes("1.5"));
   assert.equal((before.match(/sdPattern\(/g)??[]).length,(after.match(/sdPattern\(/g)??[]).length);assert(!/textureSample|texture2D/.test(after));
  }
 });
 for(const fixture of fixtures)test(`${fixture.seed} actual partition sides only`,async t=>{
  const w=new Worker(new URL(import.meta.url),{workerData:fixture});
  const r=await new Promise<{id:string;vertices:number;faces:number;doorVertices:number;ceilingEdges:number;timberNegative?:boolean}>((resolve,reject)=>{w.once("message",resolve);w.once("error",reject);w.once("exit",c=>{if(c!==0)reject(Error(`worker exit ${c}`));});});
  assert(r.id.endsWith(fixture.suffix));assert.equal(r.vertices,96);assert.equal(r.faces,24);assert.equal(r.doorVertices,32);assert.equal(r.ceilingEdges,12);if(fixture.seed.endsWith("ALDERWICK"))assert.equal(r.timberNegative,true);t.diagnostic(JSON.stringify(r));
 });
}else{
 const f=workerData as typeof fixtures[number];(globalThis as {__ADVISOR_SEED__?:string}).__ADVISOR_SEED__=f.seed;
 const [{featuresFor,tileForPosition,WORLD_SEED,finalSurfaceAt},{inspectionTile},{buildTile},{buildResidenceEntryPlan},{buildResidenceTileShell},{residenceFacadeWallOwnership},{WORLD_SURFACE},{residencePartitionRelief,residencePartitionFace}]=await Promise.all([
  import("../src/world.ts"),import("../src/inspection-view.ts"),import("../src/geometry.ts"),import("../src/residence-entry-plan.ts"),import("../src/residence-tile-shell.ts"),import("../src/residence-interior-source.ts"),import("../src/world-metal.ts"),import("../src/residence-partition-relief.ts"),
 ]);
 assert.equal(WORLD_SEED,f.seed);
 const native=(name:string,x:number,z:number)=>{
  const feature=featuresFor(tileForPosition(x,z,14),true).find(q=>q.kind==="residence"&&q.name===name);assert(feature?.ownerId);
  const tile=inspectionTile(feature.x,feature.z);assert(tile);
  const source=buildTile(tile,{skipBaseTerrain:true,includeResidenceInteriorSources:true}).residenceInteriorSources?.find(s=>s.interiorId===feature.code);assert(source?.closedLeafDetailRange);
  const plan=buildResidenceEntryPlan(f.seed,source);assert(plan);
  const sample=(d:number)=>finalSurfaceAt(source.entranceX-d*source.sinYaw*source.unitsPerMetreX,source.entranceZ-d*source.cosYaw*source.unitsPerMetreZ).surfaceHeight;
  const packet=buildResidenceTileShell(tile,f.seed,source,{outsideY:sample(-.20),insideY:sample(.20)},{groundFloorRenderLiftM:.035});assert(packet);
  return {feature,tile,source,plan,packet};
 };
 const {feature,tile,source,plan,packet}=native(f.name,f.x,f.z);assert(feature.code.endsWith(f.suffix));assert.equal(plan.wallFinish,"limewash");assert.equal(residenceFacadeWallOwnership(source),true);
 const g=packet.mesh.geometry,snapshot={positions:g.positions.slice(),normals:g.normals.slice(),indices:g.indices.slice(),colors:g.colors.slice()};
 assert(residencePartitionRelief(f.seed,tile,source,packet));
 for(const k of ["positions","normals","indices","colors"] as const)assert.deepEqual(g[k],snapshot[k]);
 const eligible=(v:number)=>residencePartitionFace(g.colors.subarray(v*4,v*4+3),g.colors[v*4+3],g.normals[v*3+1]);
 let vertices=0,doorVertices=0,ceilingEdges=0,faces=0;
 for(let v=0;v<g.colors.length/4;v++){
  if(eligible(v))vertices++;
  if(Math.abs(g.normals[v*3+1])<.2&&g.colors[v*4+3]===WORLD_SURFACE.doorWood){assert(!eligible(v));doorVertices++;}
  if(Math.abs(g.normals[v*3+1])<.2&&g.colors[v*4]===153&&g.colors[v*4+3]===WORLD_SURFACE.plaster){assert(!eligible(v));ceilingEdges++;}
 }
 for(let i=0;i<g.indices.length;i+=6)if(eligible(g.indices[i])){assert(g.indices.subarray(i,i+6).every(eligible));faces++;}
 for(const [start,end] of [...packet.mesh.supports,...packet.mesh.ceilingUndersides,...packet.mesh.roomLeaves.map(r=>[r.start,r.end] as const)])for(let i=start;i<end;i++)assert(!eligible(g.indices[i]));
 for(const ny of [0,1,-1])assert(!residencePartitionFace([178,172,149],WORLD_SURFACE.wood,ny)&&!residencePartitionFace([178,172,149],WORLD_SURFACE.doorWood,ny));
 assert(!residencePartitionRelief(f.seed,tile,{...source,hasWindowOpenings:false,hasUpperLeftWindowOpenings:true},packet));
 assert(!residencePartitionRelief(f.seed+"-foreign",tile,source,packet));
 const changed=g.positions.slice();const target=Array.from({length:g.positions.length/3},(_,v)=>v).find(eligible)!;changed[target*3]+=.001;
 assert(!residencePartitionRelief(f.seed,tile,source,{...packet,mesh:{...packet.mesh,geometry:{...g,positions:changed}}}),"tampered partition face rejects");
 const leaf=g.indices[packet.mesh.roomLeaves[0].start],colors=g.colors.slice();colors.set([178,172,149,WORLD_SURFACE.plaster],leaf*4);
 const normals=g.normals.slice();normals[leaf*3+1]=0;
 assert(!residencePartitionRelief(f.seed,tile,source,{...packet,mesh:{...packet.mesh,geometry:{...g,colors,normals}}}),"tampered door leaf rejects");
 let timberNegative:boolean|undefined;
 if(f.seed.endsWith("ALDERWICK")){const t=native("Ironley House",-48946.87182514745,11613.9552240047);assert.equal(t.plan.wallFinish,"timber");timberNegative=!residencePartitionRelief(f.seed,t.tile,t.source,t.packet);assert(timberNegative);}
 parentPort!.postMessage({id:feature.code,vertices,faces,doorVertices,ceilingEdges,timberNegative});
}
