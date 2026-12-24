import test from "node:test";
import assert from "node:assert/strict";
import {MINE_SURFACE_KIND,unpackMineSurface} from "../src/mine-surface-encoding.ts";
import {wildernessCell} from "../src/wilderness.ts";
import {sunkenStairApproach} from "../src/sunken-stair-approach.ts";
import {planSunkenStairInterior,buildSunkenStairShell} from "../src/sunken-stair-plan.ts";
import {nearbyCaveSections} from "../src/cave-room-plan.ts";
import {buildTile,type Geometry} from "../src/geometry-core.ts";
import {rebuildNaturalSurface} from "../src/natural-surface-mesh.ts";
import {refineTileSurfacePresentation} from "../src/surface-refinement.ts";
import {appendWildernessGeometry} from "../src/wilderness-geometry.ts";
import {convertTileGeometryToEnu,LocalRenderFrame} from "../src/render-frame.ts";
import {finalSurfaceAt} from "../src/world.ts";
import {inspectionTile} from "../src/inspection-view.ts";
import {prepareCaveMouthPacket} from "../src/cave-runtime-packet.ts";
import {buildCaveContact} from "../src/cave-shell-contact.ts";
import {inspectionCollision} from "../src/inspection-contact.ts";
import {beginInspection,stepInspection,INSPECTION_BODY} from "../src/inspection-locomotion.ts";
const seed="ADVISOR-0126-ALDERWICK";
const empty=():Geometry=>({positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()});
const inputs=[[828,31,1,"sunken-stair","CAVERN"],[832,32,1,"forgotten-vault","RELIQUARY"],[833,30,2,"buried-gate","FALLEN-GATE-HALL"]] as const;
const frame={project:(x:number,z:number,y:number)=>({x,y,z}),local:(x:number,z:number)=>({acrossM:x,inwardM:z})};
test("three exact seeded exterior receipts propagate distinct native plans, surfaces and actual physical architecture",t=>{
 const halls=[];
 for(const [gx,gz,index,kind,expected] of inputs){
  const site=wildernessCell(gx,gz).find(s=>s.code.endsWith("/"+index))!;
  const approach=sunkenStairApproach(site)!;assert.equal(approach.archetype,kind);
  const tile=inspectionTile(approach.anchor.x,approach.anchor.z)!;
  const natural=rebuildNaturalSurface(tile,empty());let data=buildTile(tile,{skipBaseTerrain:natural.replaced});
  if(natural.replaced)data.terrain=natural.geometry;data=refineTileSurfacePresentation(tile,data,natural.replaced,natural.waterBoundary4);appendWildernessGeometry(tile,data);convertTileGeometryToEnu(tile,data);
  const mouth=data.sunkenStairMouthReceipts?.find(r=>r.interiorId===site.code);assert(mouth);assert.equal(mouth.dungeonArchetype,kind);
  const plan=planSunkenStairInterior(seed,approach)!;assert.equal(plan.dungeonArchetype,kind);assert.deepEqual(plan,planSunkenStairInterior(seed,approach));
  const hall=plan.rooms.find(r=>r.role==="hall")!;assert(hall.id.endsWith(expected));halls.push(hall.point);
  const view=new LocalRenderFrame(mouth.sourceX,mouth.sourceZ),n=natural.replaced?natural.surfaceVertices:0;
  assert.equal(prepareCaveMouthPacket(tile,data,n,mouth,{...plan,dungeonArchetype:kind==="buried-gate"?"forgotten-vault":"buried-gate"},view,"sunken-stair",buildSunkenStairShell),undefined);
  const packet=prepareCaveMouthPacket(tile,data,n,mouth,plan,view,"sunken-stair",buildSunkenStairShell);assert(packet);assert.equal(packet.initial.length,2);
  assert.equal(packet.structures.indices.length,data.structures.indices.length-30);
  const loaded=nearbyCaveSections(plan,hall.id);assert(loaded.length<=7);
  const shell=buildSunkenStairShell(plan,loaded)!;assert(shell);
  const section=packet.section(loaded);assert(section);assert.deepEqual(section.loadedSectionIds,[...loaded].sort());
  assert(section.dungeonLightMaxRouteGapM!==null&&section.dungeonLightMaxRouteGapM<=9.8);
  assert(section.dungeonLights.length>0&&section.dungeonLights.every(l=>loaded.includes(l.owner)));
  assert(packet.first.dungeonLights.length>0&&packet.first.dungeonLights.every(l=>packet.initial.includes(l.owner)));
  assert(section.geometry.colors.some((v,i)=>i%4===3&&unpackMineSurface(v).kind===MINE_SURFACE_KIND.fixture&&unpackMineSurface(v).emission>0));
  const again=buildSunkenStairShell(plan,loaded)!;assert.deepEqual(shell.geometry,again.geometry);
  assert(shell.geometry.colors.every((v,i)=>i%4!==3||unpackMineSurface(v).kind===MINE_SURFACE_KIND.stone));
  assert(shell.geometry.indices.length<=24000*6);assert(shell.geometry.colors.some((c,i)=>i%4!==3&&c>80));
  let minimumCover=Infinity;
  for(let i=0;i<shell.geometry.positions.length;i+=3){const [a,y,z]=shell.geometry.positions.subarray(i,i+3);if(z<10||shell.geometry.normals[i+1]>-.6)continue;
    const p=packet.movement.toSource(a,z),g=finalSurfaceAt(p.x,p.z).groundHeight;minimumCover=Math.min(minimumCover,g-mouth.thresholdHeightM-y);}
  t.diagnostic(JSON.stringify({kind,minimumCover}));
  if(kind!=="sunken-stair")assert(minimumCover>=0,"new themed vault/gate roof must stay below original source terrain");
  const fixtures=shell.dungeonFixtures??[];
  if(kind!=="sunken-stair"){
   assert(!(buildSunkenStairShell(plan,packet.initial)?.dungeonFixtures?.length),"unloaded hall features do not emit globally");
   assert.equal(fixtures.length,2,"actual safe paired architectural fixtures, no label-only theme");
   assert(fixtures.every(f=>f.kind===(kind==="forgotten-vault"?"stone-reliquary":"broken-gateway-jamb")));
   const contact=buildCaveContact(shell,frame)!;
   for(const f of fixtures){const p={x:f.x,y:f.y,z:f.z},bounds={minX:p.x-.1,maxX:p.x+.1,minY:p.y,maxY:p.y+.8,minZ:p.z-.1,maxZ:p.z+.1};
    assert(contact.solids(bounds,idOf(plan))?.length,"fixture is actually part of native contact");}
   const other=planSunkenStairInterior(seed,{...approach,interiorId:site.code+"/UNWITNESSED"})!;
   const old=planSunkenStairInterior(seed,{...approach,interiorId:site.code+"/UNWITNESSED",archetype:"sunken-stair"})!;
   assert.equal(other.dungeonArchetype,kind);assert.deepEqual(other.rooms.map(r=>r.point),old.rooms.map(r=>r.point),"unwitnessed volume retains old envelope");
   // Run from the genuine landing to the main hall and back on the actual
   // native shell, avoiding all static fixtures on ordinary centreline.
   const all=buildSunkenStairShell(plan,plan.rooms.map(r=>r.id))!,q=buildCaveContact(all,frame)!;
   const world=inspectionCollision({supports:(x,z,roof)=>q.ground(x,z,site.code,roof??1),solids:b=>q.solids(b,site.code)});
   let pose=beginInspection(0,.42,Math.PI,world)!;assert(pose);
   for(let i=0;i<600&&pose.feet.z<hall.point[1];i++)pose=stepInspection(pose,{forward:true,back:false,left:false,right:false},1/30,world);
   assert(pose.grounded&&pose.feet.z>=hall.point[1],JSON.stringify(pose));
   for(let i=0;i<600&&pose.feet.z>.42;i++)pose=stepInspection(pose,{forward:false,back:true,left:false,right:false},1/30,world);
   assert(pose.grounded&&pose.feet.z<=.42,JSON.stringify(pose));
  }
  t.diagnostic(JSON.stringify({kind,name:site.name,owner:site.code,anchor:approach.anchor,yaw:site.yaw,hall:hall.point,fixtures,active:loaded.length,triangles:shell.geometry.indices.length/3}));
 }
 assert.equal(new Set(halls.map(p=>p[1])).size,3);
});
const idOf=(plan:{interiorId:string})=>plan.interiorId;
