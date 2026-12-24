import assert from "node:assert/strict";
import test from "node:test";
import {wildernessCell} from "../src/wilderness.ts";
import {sunkenStairApproach} from "../src/sunken-stair-approach.ts";
import {inspectionTile} from "../src/inspection-view.ts";
import {buildTile,type Geometry} from "../src/geometry-core.ts";
import {rebuildNaturalSurface} from "../src/natural-surface-mesh.ts";
import {refineTileSurfacePresentation} from "../src/surface-refinement.ts";
import {appendWildernessGeometry} from "../src/wilderness-geometry.ts";
import {convertTileGeometryToEnu,LocalRenderFrame} from "../src/render-frame.ts";
import {cavePortalFrame,prepareCaveMouthPacket} from "../src/cave-runtime-packet.ts";
import {buildSunkenStairShell,planSunkenStairInterior,sunkenStairFloor} from "../src/sunken-stair-plan.ts";
import {makeSunkenShaftCoping,appendSunkenShaftCoping} from "../src/sunken-shaft-coping.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE} from "../src/planet.ts";

const seed="ADVISOR-0126-ALDERWICK";
const empty=():Geometry=>({positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()});
for(const [gx,gz,id] of [[828,31,1],[832,32,1],[833,30,2]])test("native actual dungeon shoulder coping "+gx,()=>{
 const site=wildernessCell(gx,gz).find(s=>s.code.endsWith("/"+id))!,approach=sunkenStairApproach(site)!;
 const tile=inspectionTile(approach.anchor.x,approach.anchor.z)!,frame=new LocalRenderFrame(approach.anchor.x,approach.anchor.z);
 const natural=rebuildNaturalSurface(tile,empty());let data=buildTile(tile,{skipBaseTerrain:natural.replaced});
 if(natural.replaced)data.terrain=natural.geometry;
 data=refineTileSurfacePresentation(tile,data,natural.replaced,natural.waterBoundary4);appendWildernessGeometry(tile,data);convertTileGeometryToEnu(tile,data);
 const leaf=data.sunkenStairMouthReceipts?.find(r=>r.interiorId===site.code);assert(leaf);
 const plan=planSunkenStairInterior(seed,approach)!;
 const packet=prepareCaveMouthPacket(tile,data,natural.replaced?natural.surfaceVertices:0,leaf,plan,frame,"sunken-stair",buildSunkenStairShell);assert(packet);
 const basis=cavePortalFrame(leaf,new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2))!;
 const terrain=(a:number,b:number)=>{const p=basis.project(a,b,0),g=packet.collision.support(p.x,p.z);return g&&g.heightM-leaf.thresholdHeightM;};
 const raw=buildSunkenStairShell(plan,packet.initial)!;const coat=makeSunkenShaftCoping(raw,terrain);assert(coat);const coated=appendSunkenShaftCoping(raw,coat);
 assert.notEqual(coated,raw,"actual admitted pair of coping shoulders");
 assert.equal(coated.geometry.indices.length-raw.geometry.indices.length,528);
 assert.deepEqual(coated.geometry.positions.subarray(0,raw.geometry.positions.length),raw.geometry.positions);
 assert.deepEqual(coated.geometry.indices.subarray(0,raw.geometry.indices.length),raw.geometry.indices);
 assert.equal(coated.supports,raw.supports);assert.equal(coated.stepRisers,raw.stepRisers);
 const extra=coated.geometry.positions.subarray(raw.geometry.positions.length);
 assert(extra.length>0);for(let i=0;i<extra.length;i+=3){assert(Math.abs(extra[i])>=1.494&&Math.abs(extra[i])<=1.681);assert(extra[i+2]>=0&&extra[i+2]<=7);}
 for(const side of [-1,1]){
  // Coping top straight and continuous: shared vertex height at all stations.
  const top:number[]=[];for(let b=0;b<=7;b+=.5){let high=-Infinity;for(let i=0;i<extra.length;i+=3)if(Math.sign(extra[i])===side&&Math.abs(extra[i+2]-b)<.001)high=Math.max(high,extra[i+1]);assert(Number.isFinite(high));top.push(high);}
  assert(top.every((v,i)=>i<2||Math.abs(v-2*top[i-1]+top[i-2])<.00001));
  // Runtime section actually contains exactly these vertex positions (ENU projection).
  for(let i=0;i<extra.length;i+=3){const p=basis.project(extra[i],extra[i+2],extra[i+1]),idx=i+raw.geometry.positions.length;

   const vertices=packet.first.geometry.positions;assert(Math.abs(vertices[idx]*SCALE-p.x)<.001&&Math.abs(vertices[idx+1]*SCALE-p.y)<.001&&Math.abs(vertices[idx+2]*SCALE-p.z)<.001);
  }
  const p=packet.movement.project(side*1.495,3,top[6]-.02);
  const box={minX:p.x-.015,maxX:p.x+.015,minY:p.y-.02,maxY:p.y+.02,minZ:p.z-.015,maxZ:p.z+.015};
  assert(packet.first.contact.solids(box,leaf.interiorId)?.length,"paired actual native contact on new rim");
  assert.equal(packet.first.contact.solids(box,leaf.interiorId+"foreign")?.length,undefined);
  const surface=basis.project(side*1.68,3,top[6]-.06);
  assert(packet.collision.obstacles({minX:surface.x-.02,maxX:surface.x+.02,minY:surface.y-.02,maxY:surface.y+.02,minZ:surface.z-.02,maxZ:surface.z+.02})?.length,"same rim blocks exterior motion");
 }
 for(let b=.25;b<7;b+=.5){
   const p=packet.movement.project(0,b,0),g=packet.first.contact.ground(p.x,p.z,leaf.interiorId,p.y+.01);
   assert(g&&Math.abs(g.heightM-leaf.thresholdHeightM-sunkenStairFloor(b)!)<.001);
   const box={minX:p.x-.2,maxX:p.x+.2,minY:g.heightM+.2,maxY:g.heightM+1.9,minZ:p.z-.03,maxZ:p.z+.03};
   assert.equal(packet.first.contact.solids(box,leaf.interiorId)?.length,0);
 }
 assert.equal(makeSunkenShaftCoping(raw,(a,b)=>b===3?undefined:terrain(a,b)),undefined,"missing actual edge leaves stock entrance");
 assert.equal(makeSunkenShaftCoping(raw,()=>8),undefined,"out of scope elevation refused");
 assert(packet.first.geometry.indices.length>=coated.geometry.indices.length);
 const laterIds=[plan.entranceId,plan.rooms.find(r=>r.role==="hall")!.id],later=packet.section(laterIds);assert(later);
 const laterRaw=buildSunkenStairShell(plan,laterIds)!;
 for(let i=0;i<extra.length;i+=3){const p=basis.project(extra[i],extra[i+2],extra[i+1]),idx=i+laterRaw.geometry.positions.length,q=later.geometry.positions;
   assert(Math.abs(q[idx]*SCALE-p.x)<.001&&Math.abs(q[idx+1]*SCALE-p.y)<.001&&Math.abs(q[idx+2]*SCALE-p.z)<.001,"exact owner rim remains during section streaming");
 }
 console.log({site:site.code,addedTriangles:(coated.geometry.indices.length-raw.geometry.indices.length)/3});
});
