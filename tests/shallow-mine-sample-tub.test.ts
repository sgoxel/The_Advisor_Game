import assert from "node:assert/strict";
import test from "node:test";
import {buildTile,type Geometry} from "../src/geometry-core.ts";
import {rebuildNaturalSurface} from "../src/natural-surface-mesh.ts";
import {refineTileSurfacePresentation} from "../src/surface-refinement.ts";
import {appendWildernessGeometry} from "../src/wilderness-geometry.ts";
import {convertTileGeometryToEnu,LocalRenderFrame} from "../src/render-frame.ts";
import {inspectionTile} from "../src/inspection-view.ts";
import {caveMouthFootprint,prepareCaveMouthPacket} from "../src/cave-runtime-packet.ts";
import {nearbyCaveSections} from "../src/cave-room-plan.ts";
import {planMineInterior} from "../src/mine-route-plan.ts";
import {buildMineShell} from "../src/mine-shell-geometry.ts";
import {fitMineGradePlane,mineGradeBottom,SHALLOW_ORE_TUB as r} from "../src/mine-grade-rack.ts";
import {themedArtGeometry} from "../src/themed-art-geometry.ts";
import {planUndergroundThemedDressing} from "../src/underground-themed-dressing.ts";

test("shallow native WORK seats one compact ore sample tub, without touching rails, supports or haul path",()=>{
  const x=-49486.180145587496,z=7858.221464643144,t=inspectionTile(x,z);assert.ok(t);
  const empty:Geometry={positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()};
  const nat=rebuildNaturalSurface(t,empty);
  let data=buildTile(t,{skipBaseTerrain:nat.replaced});if(nat.replaced)data.terrain=nat.geometry;
  data=refineTileSurfacePresentation(t,data,nat.replaced,nat.waterBoundary4);
  appendWildernessGeometry(t,data);convertTileGeometryToEnu(t,data);
  const mouth=data.mineMouthReceipts?.find(m=>m.interiorId===r.interiorId);assert.ok(mouth);
  const foot=caveMouthFootprint(mouth),mine=planMineInterior(r.seed,foot);assert.ok(mine);
  assert.equal(mine.variant,"shallow-braced");
  const packet=prepareCaveMouthPacket(t,data,nat.replaced?nat.surfaceVertices:0,mouth,mine.shell,
    new LocalRenderFrame(x,z),"mine",(_p,ids)=>buildMineShell(mine,ids));assert.ok(packet);
  const ids=nearbyCaveSections(mine.shell,mine.workChamber),section=packet.section(ids);assert.ok(section?.nativeFixtures);
  const {rects,timber}=section.nativeFixtures;
  assert.equal(timber.length,6);assert.equal(rects.filter(q=>q.kind==="rail").length,2);
  const stamp={interiorId:r.interiorId,outsideSurfaceKey:t.key,ownerSerial:1,displaySerial:1,collisionSerial:1,
    nativeSerial:5,sectionId:mine.workChamber,loadedSectionKey:section.loadedSectionKey,open:true,side:"underground" as const,
    fixtures:{complete:true,nativeSerial:5,rects:[]}};
  const [row,...other]=packet.dressing(r.seed,section,stamp);assert.ok(row);assert.equal(other.length,0);
  const radius=Math.hypot(r.widthM/2+.08,r.depthM/2+.08),room=mine.shell.rooms.find(q=>q.id===mine.workChamber)!;
  const radial=Math.hypot(r.x,r.z-room.point[1]);
  assert.ok(radial-radius-2.85/2>.34);
  assert.ok(room.radiusM-.12-radial-radius>.1);
  assert.ok(rects.every(q=>r.x+radius<=q.x0-.65||r.x-radius>=q.x1+.65||
    r.z+radius<=q.z0-.65||r.z-radius>=q.z1+.65));
  let contacts=0;
  const fit=fitMineGradePlane(r,mine.workChamber,(x,z)=>{
    contacts++;return section.localGround(x,z,r.interiorId);
  });
  assert.ok(fit);assert.equal(contacts,25);assert.ok(Math.abs(fit.grade-.18)<1e-9);
  assert.equal(row.model,r.model);assert.equal(row.y,mouth.thresholdHeightM+fit.floorYM);
  assert.equal(row.yaw,-mouth.yawRad);assert.deepEqual({x:row.x,z:row.z},packet.movement.toSource(r.x,r.z));
  const corners=[-1,1].flatMap(a=>[-1,1].map(b=>packet.movement.project(r.x+a*(r.widthM/2+.08),r.z+b*(r.depthM/2+.08),fit.floorYM)));
  assert.deepEqual(section.contact.solids({minX:Math.min(...corners.map(p=>p.x)),maxX:Math.max(...corners.map(p=>p.x)),
    minZ:Math.min(...corners.map(p=>p.z)),maxZ:Math.max(...corners.map(p=>p.z)),
    minY:row.y,maxY:row.y+r.heightM+.08},r.interiorId),[]);
  const rebuilt=packet.section([...ids].reverse());assert.ok(rebuilt);
  assert.deepEqual(packet.dressing(r.seed,rebuilt,stamp),[row]);
  for(const bad of [{...stamp,side:"surface" as const},{...stamp,collisionSerial:2},{...stamp,sectionId:mine.entryChamber},
    {...stamp,fixtures:{...stamp.fixtures,nativeSerial:4}},{...stamp,fixtures:{...stamp.fixtures,rects:[
      {kind:"rail" as const,x0:r.x-.02,x1:r.x+.02,z0:r.z-.02,z1:r.z+.02}]}}]){
    assert.deepEqual(packet.dressing(r.seed,section,bad),[]);
  }
  assert.deepEqual(packet.dressing(r.seed,packet.first,stamp),[]);
  assert.deepEqual(packet.dressing(r.seed,{...section},stamp),[]);
  const raw=planUndergroundThemedDressing({seed:r.seed,kind:"mine",mouth:foot,native:{kind:"installed-underground-section",
    interiorId:r.interiorId,sectionId:mine.workChamber,outsideSurfaceKey:t.key,serial:5,
    ground:(x,z,id)=>{const q=section.localGround(x,z,id);return q?{...q,slope:.19}:undefined;}},
    keepouts:{interiorId:r.interiorId,sectionId:mine.workChamber,serial:5,complete:true,rects}});
  assert.deepEqual(raw,[]);
});

test("the tub is a low-poly hollow wood-and-iron mesh with an actual incline-matched sole",()=>{
  for(const variant of [0,1]){
    const g=themedArtGeometry({family:"natural",kind:r.model,variant});assert.ok(g);
    assert.ok(g.triangles<=160);assert.deepEqual(g.sizeM,[r.widthM,r.heightM,r.depthM]);
    let sole=0;
    for(let i=0;i<g.positions.length;i+=3){
      const y=g.positions[i+1],z=g.positions[i+2];
      if(g.normals[i+1]<-.9&&y<-.30){
        assert.equal(y,mineGradeBottom(r,z));sole++;
      }
    }
    assert.equal(sole,24);
    assert.ok(g.uvs.some((u,i)=>i%2===0&&u>1/3&&u<2/3));
  }
});
