import assert from "node:assert/strict";
import test from "node:test";
import {ASH_DUNGEON_ID,ASH_DUNGEON_SECTION,ASH_DUNGEON_SEED,planAshDungeonDressing} from "../src/ash-dungeon-dressing.ts";
import type {CaveDressingCommit} from "../src/cave-dressing-runtime-source.ts";
import {nearbyCaveSections} from "../src/cave-room-plan.ts";
import {prepareCaveMouthPacket} from "../src/cave-runtime-packet.ts";
import {buildTile,type Geometry} from "../src/geometry-core.ts";
import {inspectionTile} from "../src/inspection-view.ts";
import {rebuildNaturalSurface} from "../src/natural-surface-mesh.ts";
import {convertTileGeometryToEnu,LocalRenderFrame} from "../src/render-frame.ts";
import {refineTileSurfacePresentation} from "../src/surface-refinement.ts";
import {sunkenStairApproach} from "../src/sunken-stair-approach.ts";
import {buildSunkenStairShell,planSunkenStairInterior} from "../src/sunken-stair-plan.ts";
import {themedArtGeometry} from "../src/themed-art-geometry.ts";
import {wildernessCell} from "../src/wilderness.ts";
import {appendWildernessGeometry} from "../src/wilderness-geometry.ts";

const empty=():Geometry=>({positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()});
function setup(){
  const site=wildernessCell(828,31).find(s=>s.code===ASH_DUNGEON_ID);assert.ok(site);
  const approach=sunkenStairApproach(site);assert.ok(approach);
  const t=inspectionTile(approach.anchor.x,approach.anchor.z);assert.ok(t);
  const natural=rebuildNaturalSurface(t,empty());
  let data=buildTile(t,{skipBaseTerrain:natural.replaced});
  if(natural.replaced)data.terrain=natural.geometry;
  data=refineTileSurfacePresentation(t,data,natural.replaced,natural.waterBoundary4);
  appendWildernessGeometry(t,data);convertTileGeometryToEnu(t,data);
  const mouth=data.sunkenStairMouthReceipts?.find(r=>r.interiorId===ASH_DUNGEON_ID);assert.ok(mouth);
  assert.ok(data.inspectionStairTreads?.length);
  const frame=new LocalRenderFrame(approach.anchor.x,approach.anchor.z);
  const plan=planSunkenStairInterior(ASH_DUNGEON_SEED,approach);assert.ok(plan);
  const packet=prepareCaveMouthPacket(t,data,natural.replaced?natural.surfaceVertices:0,mouth,plan,frame,"sunken-stair",buildSunkenStairShell);
  assert.ok(packet);const ids=nearbyCaveSections(plan,ASH_DUNGEON_SECTION);
  const section=packet.section(ids);assert.ok(section);
  const install={stockShell:"sunken-stair-v1" as const,loadedSectionIds:section.loadedSectionIds,
    loadedSectionKey:section.loadedSectionKey,localGround:section.localGround,activeSolids:section.contact.solids};
  const commit:CaveDressingCommit={interiorId:mouth.interiorId,outsideSurfaceKey:mouth.tileKey,
    ownerSerial:16,displaySerial:16,collisionSerial:16,nativeSerial:53,
    sectionId:ASH_DUNGEON_SECTION,loadedSectionKey:section.loadedSectionKey,open:true,side:"underground",
    fixtures:{complete:true,nativeSerial:53,rects:[]}};
  return {mouth,packet,plan,ids,section,install,commit};
}
let shared:ReturnType<typeof setup>|undefined;
const fixture=()=>shared??=setup();

test("actual Ash native sloped floor and static masonry contact cues",()=>{
 const {mouth,packet,plan,section,commit}=fixture();
 const room=plan.rooms.find(r=>r.id===ASH_DUNGEON_SECTION)!;
 const rows=packet.ashDressing(ASH_DUNGEON_SEED,section,commit);
 const source={id:"sunken-stair/"+mouth.interiorId,serial:commit.nativeSerial,props:rows};
 const selected=new Set(rows.map(r=>r.id));
 const feet=packet.movement.project(room.point[0],room.point[1],section.localGround(room.point[0],room.point[1],mouth.interiorId)!.heightM);
 const view=packet.local(feet),patches=packet.contactCues(ASH_DUNGEON_SEED,section,commit,source,selected,view);
 assert.ok(patches.length>0);
 assert.ok(patches.every(p=>selected.has(p.id)&&p.indices.length===72));
 assert.deepEqual(packet.contactCues(ASH_DUNGEON_SEED,section,commit,source,new Set(),view),[]);
 assert.deepEqual(packet.contactCues(ASH_DUNGEON_SEED,section,commit,source,selected,view,selected),[]);
 assert.deepEqual(packet.contactCues(ASH_DUNGEON_SEED,{...section},commit,source,selected,view),[]);
 console.log(JSON.stringify(patches.map(p=>p.id)));
});
