import assert from "node:assert/strict";
import test from "node:test";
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
import {planUndergroundThemedDressing} from "../src/underground-themed-dressing.ts";
import {MEDIEVAL_WORLD_PROP_RECIPES,type MedievalWorldPropKind} from "../src/medieval-world-prop-recipes.ts";
import {activeCaveFungalLights,activeNativeFungalLights,ordinaryCaveFungalAdmitted} from "../src/cave-fungal-runtime.ts";
import {themedArtGeometry} from "../src/themed-art-geometry.ts";
import {fungalCaveAdmitted,planCaveFungalBiome,selectFungalLights,type CaveFungalInput} from "../src/fungal-biome.ts";
import {assertCaveBracketNative} from "./cave-bracket-native-check.ts";
const seed="ADVISOR-0126-KERRAN",x=-38502.90381362124,z=11674.334526029348,id=seed+"/COUNTRYSIDE/-151/45/0/ENTRANCE";
test("actual Kerran native cave floor, true walls, fixture exclusions and shared fungal lights",()=>{
 assert.equal(WORLD_SEED,seed,"start this exact source test with Kerran");
 assert(fungalCaveAdmitted(seed,id));
 assert(ordinaryCaveFungalAdmitted(seed,id));
 assert(!ordinaryCaveFungalAdmitted(seed,id+"/foreign"));
 assert(!ordinaryCaveFungalAdmitted("ADVISOR-0126-ALDERWICK",id));
 assert(!fungalCaveAdmitted("ADVISOR-0126-ALDERWICK","ADVISOR-0126-ALDERWICK/COUNTRYSIDE/-193/84/0/ENTRANCE"));
 const tile=inspectionTile(x,z)!;assert(tile);
 const empty:Geometry={positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()};
 const n=rebuildNaturalSurface(tile,empty);let data=buildTile(tile,{skipBaseTerrain:n.replaced});
 if(n.replaced)data.terrain=n.geometry;
 data=refineTileSurfacePresentation(tile,data,n.replaced,n.waterBoundary4);
 appendWildernessGeometry(tile,data);convertTileGeometryToEnu(tile,data);
 const leaf=data.caveMouthReceipts?.find(r=>r.interiorId===id);assert(leaf);
 const mouth=caveMouthFootprint(leaf),plan=planCaveInterior(seed,mouth)!;assert(plan);
 const packet=prepareCaveMouthPacket(tile,data,n.replaced?n.surfaceVertices:0,leaf,plan,new LocalRenderFrame(x,z),"cave");assert(packet);
 let mushrooms=0,vines=0;const worldIds=new Set<string>(),worldVines=new Set<string>(),worldBrackets=new Set<string>(),worldLights=new Set<string>();const ids=new Set<string>(),lights=[];
 for(const room of plan.rooms){
  const active=nearbyCaveSections(plan,room.id),section=packet.section(active);assert(section);
  const exact=buildCaveShell(plan,active)!;assert(exact);
  if(!section.nativeFixtures)continue;
  const native={kind:"installed-underground-section" as const,interiorId:id,sectionId:room.id,outsideSurfaceKey:tile.key,serial:31,
    ground:section.localGround,wall:exact.loadedNativeWall};
  const keepouts={interiorId:id,sectionId:room.id,serial:31,complete:true,rects:section.nativeFixtures.rects};
  const occupied=planUndergroundThemedDressing({seed,kind:"cave",mouth,native,keepouts}).map(p=>{
   const model=MEDIEVAL_WORLD_PROP_RECIPES[p.model as MedievalWorldPropKind];assert(model);
   const radius=Math.hypot(...model.footprintM)/2+.08;
   return {x0:p.x-radius,z0:p.z-radius,x1:p.x+radius,z1:p.z+radius};
  });
  const input:CaveFungalInput={seed,mouth,plan,native,keepouts,occupied};
  const roster=planCaveFungalBiome(input);
  const stamp={interiorId:id,outsideSurfaceKey:tile.key,ownerSerial:1,displaySerial:1,collisionSerial:1,nativeSerial:31,sectionId:room.id,loadedSectionKey:section.loadedSectionKey,open:true,side:"underground" as const,fixtures:{complete:true,nativeSerial:31,rects:[]}};
  const actual=packet.fungalDressing(seed,section,stamp);
  assert.deepEqual(packet.fungalDressing(seed,section,stamp),actual);
  assert.equal(packet.fungalDressing("ADVISOR-0126-ALDERWICK",section,stamp).props.length,0);
  assert.equal(packet.fungalDressing(seed,{...section},stamp).props.length,0);
  assert.equal(packet.fungalDressing(seed,section,{...stamp,side:"surface"}).props.length,0);
  assert.equal(packet.fungalDressing(seed,section,{...stamp,collisionSerial:2}).props.length,0);
  assert.equal(packet.fungalDressing(seed,section,{...stamp,fixtures:{...stamp.fixtures,complete:false}}).props.length,0);
  const activeIds=new Set(actual.props.map(p=>p.id));
  assert.equal(activeIds.size,actual.props.length);
  for(const p of actual.props){
   assert.equal(p.art.family,"fungal");assert(themedArtGeometry(p.art));assert(p.scale&&p.heightScale&&p.scale>=.86&&p.scale<=1.24);
   worldIds.add(p.id);if(p.art.kind==="climbing-vine")worldVines.add(p.id);
   if(p.art.kind==="cave-bracket-fungus"){assertCaveBracketNative(p,actual.props,leaf,section.localGround,section.localWall);worldBrackets.add(p.id);}
  }
  for(const l of actual.lights){assert(activeIds.has(l.propId));worldLights.add(l.id);}
  assert.equal(activeCaveFungalLights(actual.lights,new Set(),()=>1).length,0);
  assert(activeCaveFungalLights(actual.lights,activeIds,()=>1).length<=3);
  assert.deepEqual(activeNativeFungalLights(actual.lights,activeIds,()=>1),activeCaveFungalLights(actual.lights,activeIds,()=>1));
  if(actual.lights.length){const mixed=[...actual.lights,{...actual.lights[0],domain:"forest" as const}];assert.equal(activeNativeFungalLights(mixed,activeIds,()=>1).length,0);}
  assert.equal(activeCaveFungalLights(actual.lights,activeIds,()=>20).length,0);
  assert.deepEqual(planCaveFungalBiome(input),roster);assert.equal(planCaveFungalBiome({...input,keepouts:{...keepouts,complete:false}}).props.length,0);
  assert.equal(planCaveFungalBiome({...input,native:{...native,serial:32}}).props.length,0);
  if(room.id===plan.entranceId)assert.equal(roster.props.length,0);
  assert(roster.props.length<=6&&roster.lights.length<=1);
  for(const prop of roster.props){
   assert(!ids.has(prop.id));ids.add(prop.id);const f=native.ground(prop.x,prop.z,id);assert.equal(f?.owner,room.id);
   assert.equal(native.ground(prop.x,prop.z,id+"foreign"),undefined);
   if(prop.kind==="mushroom-cluster"){
    mushrooms++;assert.equal(prop.y,f!.heightM);
    for(const q of occupied)assert(prop.x+.60<=q.x0||prop.x-.60>=q.x1||prop.z+.60<=q.z0||prop.z-.60>=q.z1);
   }else{
    vines++;const a=prop.attachment;assert(a?.cell);assert.equal(exact.loadedNativeWall(...a.cell),room.id);
    assert.equal(prop.y,f!.heightM+.08);
   }
  }
  lights.push(...roster.lights);
 }
 assert(mushrooms>0&&vines>0,"at least one actual native fungal cave cluster and attached vine");
 assert(worldVines.size>0&&worldBrackets.size>0,"both bracket and original vine remain");
 assert.equal(worldVines.size+worldBrackets.size,6);assert.equal(worldIds.size,10);assert.equal(worldLights.size,1);
 console.log(JSON.stringify({runtimeWorldProps:worldIds.size,runtimeWorldVines:worldVines.size,runtimeWorldBrackets:worldBrackets.size,runtimeLightCandidates:worldLights.size}));
 assert(lights.length>0);for(const light of lights){assert(!light.castShadows);assert.equal(light.rangeM,3.5)}
 assert(selectFungalLights(lights,"cave",3,()=>1).length<=3);
 console.log(JSON.stringify({id,rooms:plan.rooms.length,mushrooms,vines,lightCandidates:lights.length}));
});
