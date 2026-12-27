import assert from "node:assert/strict";
import test from "node:test";
import * as pc from "playcanvas";
import {WORLD_SEED} from "../src/world.ts";
import {buildTile,type Geometry} from "../src/geometry-core.ts";
import {rebuildNaturalSurface} from "../src/natural-surface-mesh.ts";
import {refineTileSurfacePresentation} from "../src/surface-refinement.ts";
import {appendWildernessGeometry} from "../src/wilderness-geometry.ts";
import {convertTileGeometryToEnu,LocalRenderFrame} from "../src/render-frame.ts";
import {inspectionTile} from "../src/inspection-view.ts";
import {caveMouthFootprint,prepareCaveMouthPacket} from "../src/cave-runtime-packet.ts";
import {planCaveInterior,nearbyCaveSections} from "../src/cave-room-plan.ts";
import {buildCaveShell} from "../src/cave-shell-mesh.ts";
import {installNaturalCaveSurfaceMaterial,installMossCaveMaterial,plainNaturalCaveSurface} from "../src/moss-cave-material.ts";
import {mineSurfaceSeedPhase} from "../src/mine-surface-encoding.ts";
import {nearbyWilderness} from "../src/wilderness.ts";
const fixtures={
 "ADVISOR-0126-ALDERWICK":{code:"-193/44",x:-49257.71428265436,z:11414.678503885412},
 "ADVISOR-0126-KERRAN":{code:"-121/59",x:-30857.485754434667,z:15223.047446462424}
};
test("actual plain native shell selects existing relief only, with deterministic owner phase and untouched fixture/geometry channels",()=>{
 assert(WORLD_SEED in fixtures);const f=fixtures[WORLD_SEED as keyof typeof fixtures];
 const id=WORLD_SEED+"/COUNTRYSIDE/"+f.code+"/0/ENTRANCE";
 assert(nearbyWilderness(f.x,f.z,2,16).some(q=>q.code===id&&q.kind==="cave"));
 const tile=inspectionTile(f.x,f.z)!;assert(tile);
 const empty:Geometry={positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()};
 const n=rebuildNaturalSurface(tile,empty);let data=buildTile(tile,{skipBaseTerrain:n.replaced});
 if(n.replaced)data.terrain=n.geometry;
 data=refineTileSurfacePresentation(tile,data,n.replaced,n.waterBoundary4);
 appendWildernessGeometry(tile,data);convertTileGeometryToEnu(tile,data);
 const mouth=data.caveMouthReceipts?.find(r=>r.interiorId===id);assert(mouth);assert.equal(mouth.tileKey,tile.key);
 const plan=planCaveInterior(WORLD_SEED,caveMouthFootprint(mouth));assert(plan);
 const packet=prepareCaveMouthPacket(tile,data,n.replaced?n.surfaceVertices:0,mouth,plan,new LocalRenderFrame(f.x,f.z),"cave");
 assert(packet);
 const room=plan.rooms.find(r=>r.role==="hall"||r.role==="junction")??plan.rooms.at(-1)!;
 let triangles=0;
 for(const ids of [packet.first.loadedSectionIds,nearbyCaveSections(plan,room.id)]){
   const sec=packet.section(ids),raw=buildCaveShell(plan,ids);assert(sec&&raw);
   assert(plainNaturalCaveSurface("cave",sec));
   assert(!plainNaturalCaveSurface("mine",sec));assert(!plainNaturalCaveSurface("sunken-stair",sec));
   assert(!plainNaturalCaveSurface("cave",{...sec,hasBakedTorchMaterial:true}));
   assert(!plainNaturalCaveSurface("cave",{...sec,hasMineLanternMaterial:true}));
   assert.deepEqual(sec.geometry.colors,raw.geometry.colors);
   assert.deepEqual(sec.geometry.indices,raw.geometry.indices);
   assert.equal(sec.geometry.positions.length,raw.geometry.positions.length);
   assert.equal(sec.geometry.normals.length,raw.geometry.normals.length);
   assert(sec.geometry.colors.every((byte,i)=>i%4!==3||byte===255));
   const normals=raw.geometry.normals;
   assert(normals.some((v,i)=>i%3===1&&v>.9)); // floor
   assert(normals.some((v,i)=>i%3===1&&v<-.9)); // roof
   assert(normals.some((v,i)=>i%3===1&&Math.abs(v)<.15)); // wall
   assert(sec.localGround(0,1,id));assert(raw.ground(0,1,id));
   triangles+=sec.geometry.indices.length/3;
 }
 const stock=new pc.StandardMaterial();stock.diffuseVertexColor=true;
 const m=stock.clone();installNaturalCaveSurfaceMaterial(m,id);
 const moss=stock.clone();installMossCaveMaterial(moss);
 assert.equal(m.emissiveVertexColor,stock.emissiveVertexColor);
 assert.deepEqual(m.emissive,stock.emissive);
 assert.deepEqual(Array.from(m.getParameter("naturalCavePhase").data),Array.from(new Float32Array(mineSurfaceSeedPhase(id))));
 assert.notDeepEqual(mineSurfaceSeedPhase(id),mineSurfaceSeedPhase("different-owner"));
 for(const lang of [pc.SHADERLANGUAGE_GLSL,pc.SHADERLANGUAGE_WGSL]){
  const chunks=m.getShaderChunks(lang),pilot=moss.getShaderChunks(lang);
  assert.equal(chunks.get("emissivePS"),undefined);
  assert.match(pilot.get("emissivePS")!,/mossBounceShade/);
  assert.match(chunks.get("litUserMainStartPS")!,/#ifdef FORWARD_PASS/);
  assert.match(chunks.get("litUserMainStartPS")!,/naturalCavePhase/);
  assert.match(chunks.get("litUserMainStartPS")!,/smoothstep\(0.035,0.21,footprint\)/);
  assert.match(chunks.get("normalMapPS")!,/dVertexNormalW - sdGrad/);
  assert.match(chunks.get("diffusePS")!,/sdMul/);
  assert(!chunks.get("litUserMainStartPS")!.includes("vVertexColor.a"));
  assert(!pilot.get("litUserMainStartPS")!.includes("naturalCavePhase"));
 }
 console.log(JSON.stringify({id,tile:tile.key,room:room.id,trianglesAcrossTwoActualSections:triangles,phase:mineSurfaceSeedPhase(id)}));
});
