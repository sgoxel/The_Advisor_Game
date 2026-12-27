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
import {activeNativeFungalLights,caveFungalWorld,ordinaryCaveFungalAdmitted} from "../src/cave-fungal-runtime.ts";
import {FUNGAL_ART_RECIPES} from "../src/fungal-prop-art.ts";
import {themedArtGeometry} from "../src/themed-art-geometry.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";

import {assertCaveBracketNative} from "./cave-bracket-native-check.ts";

test("second real ordinary Alderwick cave uses global seed/owner selection and authentic native wall/floor authority",()=>{
 const seed="ADVISOR-0126-ALDERWICK",x=-49257.71428265436,z=11414.678503885412,id=seed+"/COUNTRYSIDE/-193/44/0/ENTRANCE";
 assert.equal(WORLD_SEED,seed);
 assert(ordinaryCaveFungalAdmitted(seed,id));
 assert(!ordinaryCaveFungalAdmitted("ADVISOR-0126-KERRAN",id));
 assert(!ordinaryCaveFungalAdmitted(seed,id+"/foreign"));
 assert(!ordinaryCaveFungalAdmitted(seed,seed+"/COUNTRYSIDE/-193/84/0/ENTRANCE"),"real ordinary seed/site exclusion remains");
 const tile=inspectionTile(x,z)!;assert(tile);
 assert.equal(tile.key,seed+"/PLANET/v5/F1/L21/1479821/730391/PATCH");
 const empty:Geometry={positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()};
 const n=rebuildNaturalSurface(tile,empty);let data=buildTile(tile,{skipBaseTerrain:n.replaced});
 if(n.replaced)data.terrain=n.geometry;
 data=refineTileSurfacePresentation(tile,data,n.replaced,n.waterBoundary4);
 appendWildernessGeometry(tile,data);convertTileGeometryToEnu(tile,data);
 const leaf=data.caveMouthReceipts?.find(r=>r.interiorId===id);assert(leaf);
 assert.equal(leaf.tileKey,tile.key);assert.equal(leaf.sourceX,x);assert.equal(leaf.sourceZ,z);
 const plan=planCaveInterior(seed,caveMouthFootprint(leaf));assert(plan);assert.equal(plan.rooms.length,8);
 const packet=prepareCaveMouthPacket(tile,data,n.replaced?n.surfaceVertices:0,leaf,plan,new LocalRenderFrame(x,z),"cave");assert(packet);
 const m=sourceUnitsPerMetreAt(z),cs=Math.cos(leaf.yawRad),sn=Math.sin(leaf.yawRad);
 const all=new Map<string,string>(),lights=new Set<string>();
 for(const room of plan.rooms){
  const sec=packet.section(nearbyCaveSections(plan,room.id));assert(sec?.nativeFixtures);
  const stamp={interiorId:id,outsideSurfaceKey:tile.key,ownerSerial:1,displaySerial:1,collisionSerial:1,
   nativeSerial:31,sectionId:room.id,loadedSectionKey:sec.loadedSectionKey,open:true,side:"underground" as const,
   fixtures:{complete:true,nativeSerial:31,rects:[]}};
  const real=packet.fungalDressing(seed,sec,stamp);
  assert.deepEqual(real,packet.fungalDressing(seed,sec,stamp));
  assert.deepEqual(packet.fungalDressing(seed,sec,{...stamp,nativeSerial:32}),{props:[],lights:[]});
  assert.deepEqual(packet.fungalDressing(seed,sec,{...stamp,outsideSurfaceKey:tile.key+"/wrong"}),{props:[],lights:[]});
  assert.deepEqual(packet.fungalDressing(seed,sec,{...stamp,side:"surface"}),{props:[],lights:[]});
  assert.deepEqual(packet.fungalDressing("ADVISOR-0126-KERRAN",sec,stamp),{props:[],lights:[]});
  assert.deepEqual(packet.fungalDressing(seed,{...sec},stamp),{props:[],lights:[]});
  assert.deepEqual(caveFungalWorld(seed,leaf,plan,{...sec,mineral:true},sec.nativeFixtures,stamp,()=>{throw Error("mineral guard must fail before projection")}),{props:[],lights:[]});
  const ids=new Set(real.props.map(p=>p.id));assert.equal(ids.size,real.props.length);
  for(const p of real.props){
   const at=p.id.lastIndexOf("/fungal-");assert(at>0);const [owner,section]=JSON.parse(p.id.slice(0,at));assert.equal(owner,id);assert(sec.loadedSectionIds.includes(section));
   assert(p.art.family==="fungal");const model=FUNGAL_ART_RECIPES[p.art.kind==="cave-bracket-fungus"?"climbing-vine":p.art.kind];assert(model&&themedArtGeometry(p.art));
   const e=(p.x-x)/m.x,f=(p.z-z)/m.z,a=e*cs+f*sn,b=-e*sn+f*cs;
   const support=sec.localGround(a,b,id);assert.equal(support?.owner,section);
   const scale=p.scale??1,heightScale=p.heightScale??1;
   assert(Math.abs(p.y-leaf.thresholdHeightM-model.sizeM[1]*scale*heightScale*.5-support!.heightM-(p.art.kind==="mushroom-cluster"?0:.08))<.081);
   if(p.art.kind!=="mushroom-cluster"){const cell=p.id.split("/fungal-wall-v1/")[1].split("/").map(Number);assert.equal(cell.length,4);assert.equal(sec.localWall(cell[0],cell[1],cell[2],cell[3]),section);}
   if(p.art.kind==="cave-bracket-fungus")assertCaveBracketNative(p,real.props,leaf,sec.localGround,sec.localWall);
   if(all.has(p.id))assert.equal(all.get(p.id),JSON.stringify(p));else all.set(p.id,JSON.stringify(p));
  }
  for(const l of real.lights){assert(ids.has(l.propId));assert.equal(l.domain,"cave");lights.add(l.id);}
  assert(activeNativeFungalLights(real.lights,ids,()=>1).length<=3);
  assert.equal(activeNativeFungalLights(real.lights,new Set(),()=>1).length,0);
 }
 assert.equal([...all.values()].filter(v=>JSON.parse(v).art.kind==="mushroom-cluster").length,4);
 const vines=[...all.values()].filter(v=>JSON.parse(v).art.kind==="climbing-vine").length,brackets=[...all.values()].filter(v=>JSON.parse(v).art.kind==="cave-bracket-fungus").length;
 assert(vines>0&&brackets>0);assert.equal(vines+brackets,7);
 assert.equal(all.size,11);assert.equal(lights.size,1);
 console.log(JSON.stringify({id,tile:tile.key,rooms:plan.rooms.length,mushrooms:4,vines,brackets,lights:lights.size}));
});
