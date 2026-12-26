import assert from "node:assert/strict";
import test from "node:test";
import {buildTile,type Geometry} from "../src/geometry-core.ts";
import {rebuildNaturalSurface} from "../src/natural-surface-mesh.ts";
import {refineTileSurfacePresentation} from "../src/surface-refinement.ts";
import {appendWildernessGeometry} from "../src/wilderness-geometry.ts";
import {convertTileGeometryToEnu,LocalRenderFrame} from "../src/render-frame.ts";
import {inspectionTile} from "../src/inspection-view.ts";
import {prepareCaveMouthPacket,caveMouthFootprint} from "../src/cave-runtime-packet.ts";
import {planCaveInterior,nearbyCaveSections} from "../src/cave-room-plan.ts";
import {buildCaveShell} from "../src/cave-shell-mesh.ts";
import {buildCaveContact} from "../src/cave-shell-contact.ts";
import {inspectionCollision} from "../src/inspection-contact.ts";
import {INSPECTION_BODY} from "../src/inspection-locomotion.ts";
import {CRYSTAL_CAVE_ID,CRYSTAL_CAVE_TILE,crystalCaveFixtures,crystalCaveAdmitted,bakeCrystalCave} from "../src/crystal-cave-pilot.ts";

test("actual Alderwick end cavern mineral wall, bounded ground light and same streamed physical return",t=>{
 const seed="ADVISOR-0126-ALDERWICK",x=-49311.80151002818,z=21600.567586849484,tile=inspectionTile(x,z)!;
 assert.equal(tile.key,CRYSTAL_CAVE_TILE);
 const empty:Geometry={positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()};
 const n=rebuildNaturalSurface(tile,empty);let data=buildTile(tile,{skipBaseTerrain:n.replaced});
 if(n.replaced)data.terrain=n.geometry;
 data=refineTileSurfacePresentation(tile,data,n.replaced,n.waterBoundary4);
 appendWildernessGeometry(tile,data);convertTileGeometryToEnu(tile,data);
 const mouth=data.caveMouthReceipts?.find(q=>q.interiorId===CRYSTAL_CAVE_ID);assert(mouth);
 const plan=planCaveInterior(seed,caveMouthFootprint(mouth))!;assert(crystalCaveAdmitted(mouth,plan));
 assert(!crystalCaveAdmitted({...mouth,tileKey:"wrong"},plan));
 const packet=prepareCaveMouthPacket(tile,data,n.replaced?n.surfaceVertices:0,mouth,plan,new LocalRenderFrame(x,z),"cave");assert(packet);
 assert(packet.first.hasCrystalMaterial);assert.equal(packet.first.crystalFixtures.length,0);
 const room=plan.rooms.at(-1)!,prior=plan.rooms.at(-2)!;
 const roster=nearbyCaveSections(plan,room.id),raw=buildCaveShell(plan,roster)!;
 const q=packet.section(roster);assert(q);assert.equal(q.crystalFixtures.length,2);
 assert.deepEqual(q.crystalFixtures,crystalCaveFixtures(raw));assert.deepEqual(packet.section([...roster].reverse())?.crystalFixtures,q.crystalFixtures);
 assert.equal(packet.section(packet.initial)?.crystalFixtures.length,0);
 const b=bakeCrystalCave(raw,q.crystalFixtures),rgb=raw.geometry.colors;
 assert.equal(b.indices.length-raw.geometry.indices.length,144*3);
 assert.deepEqual(b.positions.slice(0,raw.geometry.positions.length),raw.geometry.positions);
 assert.deepEqual(b.indices.slice(0,raw.geometry.indices.length),raw.geometry.indices);
 let litFloor=0,maxFloor=0,litFar=0,litGround=0;
 for(let i=0,k=0;i<raw.geometry.positions.length;i+=3,k+=4){
  const [a,y,c]=raw.geometry.positions.subarray(i,i+3),distance=Math.min(...q.crystalFixtures.map(f=>Math.hypot(a-f.head[0],y-f.head[1],c-f.head[2])));
  const gain=Math.max(...[0,1,2].map(j=>b.colors[k+j]-rgb[k+j])),alpha=b.colors[k+3];
  if(distance>=3.1||c<23){assert.equal(gain,0);assert.equal(alpha,0);litFar++;}
  if(raw.geometry.normals[i+1]>.9&&gain>0){litFloor++;maxFloor=Math.max(maxFloor,gain);if(alpha>0)litGround++;}
 }
 assert(litFloor>10&&litGround>10&&maxFloor>=10&&litFar>0);
 const rawContact=buildCaveContact(raw,packet.movement)!;
 const bounds={minX:-1e9,maxX:1e9,minY:-1e9,maxY:1e9,minZ:-1e9,maxZ:1e9};
 assert.equal(q.contact.solids(bounds,mouth.interiorId)!.length-rawContact.solids(bounds,mouth.interiorId)!.length,144);
 const collision=inspectionCollision({supports:(a,c)=>q.contact.ground(a,c,mouth.interiorId,100),solids:b=>q.contact.solids(b,mouth.interiorId)});
 const at=(r:number)=>{const a=prior.point[0]+(room.point[0]-prior.point[0])*r,c=prior.point[1]+(room.point[1]-prior.point[1])*r,g=q.localGround(a,c,mouth.interiorId);assert(g);return packet.movement.project(a,c,g.heightM)};
 let last=at(0);
 for(let i=1;i<=70;i++){const next=at(i/70);assert(collision.clear(last,next,INSPECTION_BODY));assert(collision.clear(next,last,INSPECTION_BODY));last=next;}
 assert(q.nativeFixtures?.rects.filter(r=>r.kind==="structure").length===2);
 assert.equal(q.localGround(room.point[0],room.point[1],"wrong"),undefined);
 t.diagnostic(JSON.stringify({owner:mouth.interiorId,room:room.id,crystals:q.crystalFixtures.map(f=>f.id),litFloor,litGround,maxFloor,litFar,trianglesAdded:144,bothWaySweeps:140}));
});
