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

test("actual Ash Sunken Stair cavern fits two seeded partly buried masonry pieces and keeps native collision and links intact",()=>{
  const {mouth,packet,plan,ids,section,install,commit}=fixture();
  const truth=section.geometry.indices.slice(),moves=packet.movement;
  // Current acquired aperture and staircase are still the native contact pair.
  const lip=moves.project(0,.22,0),lower=moves.project(0,7.22,-2.6);
  assert.ok(packet.first.contact.ground(lip.x,lip.z,mouth.interiorId,lip.y+.05));
  assert.ok(packet.first.contact.ground(lower.x,lower.z,mouth.interiorId,lower.y+.05));
  const rows=planAshDungeonDressing(ASH_DUNGEON_SEED,mouth,install,commit,moves);
  assert.deepEqual(rows.map(q=>q.art.kind),["carved-fragment","fallen-capital"]);
  assert.equal(new Set(rows.map(q=>q.id)).size,2);
  assert.deepEqual(planAshDungeonDressing(ASH_DUNGEON_SEED,mouth,install,commit,moves),rows);
  assert.deepEqual(planAshDungeonDressing("OTHER-SEED",mouth,install,commit,moves),[]);
  const again=packet.section([...ids].reverse());assert.ok(again);
  assert.deepEqual(planAshDungeonDressing(ASH_DUNGEON_SEED,mouth,{...install,
    loadedSectionIds:again.loadedSectionIds,localGround:again.localGround,activeSolids:again.contact.solids},commit,moves),rows);
  assert.deepEqual(section.geometry.indices,truth);
  const rooms=new Map(plan.rooms.map(r=>[r.id,r]));
  for(const row of rows){
    const {support:{x,z,floorBaseM,embedM,radiusM},art}=row,geo=themedArtGeometry(art);assert.ok(geo);
    assert.ok(geo.triangles<150);assert.ok(z>21&&embedM>0&&embedM<=.085);
    const [w,h,d]=geo.sizeM;
    const sampled: number[]=[];
    for(const a of [-.5,-.25,0,.25,.5])for(const b of [-.5,-.25,0,.25,.5]){
      const ground=section.localGround(x+a*w,z+b*d,mouth.interiorId);assert.ok(ground);
      assert.equal(ground.owner,ASH_DUNGEON_SECTION);assert.equal(ground.slope,.12);
      sampled.push(ground.heightM);
    }
    assert.equal(Math.min(...sampled),floorBaseM);
    assert.equal(row.y,mouth.thresholdHeightM+floorBaseM+h*.5);
    assert.deepEqual({x:row.x,z:row.z},moves.toSource(x,z));assert.equal(row.yaw,-mouth.yawRad);
    for(const link of plan.links){
      const [ax,az]=rooms.get(link.from)!.point,[bx,bz]=rooms.get(link.to)!.point;
      const dx=bx-ax,dz=bz-az,u=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz)));
      assert.ok(Math.hypot(x-ax-dx*u,z-az-dz*u)-radiusM-link.widthM*.5>.4,"do not narrow an authored route");
    }
    const corners=[-1,1].flatMap(a=>[-1,1].map(b=>moves.project(x+a*(w/2+.08),z+b*(d/2+.08),floorBaseM)));
    assert.deepEqual(section.contact.solids({minX:Math.min(...corners.map(p=>p.x)),maxX:Math.max(...corners.map(p=>p.x)),
      minZ:Math.min(...corners.map(p=>p.z)),maxZ:Math.max(...corners.map(p=>p.z)),
      minY:row.y-h*.5,maxY:row.y+h*.5+.08},mouth.interiorId),[]);
  }
});

test("Ash dressing refuses stairs, wrong roster, stale collision/lights, incomplete ground and occupied rim",()=>{
  const {mouth,packet,plan,install,commit}=fixture(),moves=packet.movement;
  for(const stale of [{...commit,open:false},{...commit,side:"surface" as const},{...commit,collisionSerial:15},
    {...commit,sectionId:plan.entranceId},
    {...commit,fixtures:{...commit.fixtures,complete:false}},
    {...commit,fixtures:{...commit.fixtures,nativeSerial:11}},
    {...commit,fixtures:{...commit.fixtures,rects:[{kind:"light" as const,x0:-6,x1:6,z0:21,z1:36}]}}]){
    assert.deepEqual(planAshDungeonDressing(ASH_DUNGEON_SEED,mouth,install,stale,moves),[]);
  }
  for(const invalid of [{...install,localGround:()=>undefined},{...install,activeSolids:()=>[{}]},
    {...install,loadedSectionIds:[ASH_DUNGEON_SECTION]}, {...install,activeSolids:()=>undefined}]){
    assert.deepEqual(planAshDungeonDressing(ASH_DUNGEON_SEED,mouth,invalid,commit,moves),[]);
  }
});
