import test from "node:test";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE} from "../src/planet.ts";
import assert from "node:assert/strict";
import type {Geometry} from "../src/geometry-core.ts";
import {buildTile} from "../src/geometry-core.ts";
import {rebuildNaturalSurface} from "../src/natural-surface-mesh.ts";
import {refineTileSurfacePresentation} from "../src/surface-refinement.ts";
import {appendWildernessGeometry} from "../src/wilderness-geometry.ts";
import {wildernessCell} from "../src/wilderness.ts";
import {inspectionTile} from "../src/inspection-view.ts";
import {convertTileGeometryToEnu,LocalRenderFrame} from "../src/render-frame.ts";
import {caveMouthFootprint,prepareCaveMouthPacket} from "../src/cave-runtime-packet.ts";
import {withoutCaveLeaf} from "../src/cave-open-packet.ts";
import {sunkenStairApproach} from "../src/sunken-stair-approach.ts";
import {buildSunkenStairShell,planSunkenStairInterior} from "../src/sunken-stair-plan.ts";

const makeEmpty=():Geometry=>({positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()});
const seed="ADVISOR-0126-ALDERWICK";
test("both actual Sunken Stair leaves stage a physical stair packet without mutating old exterior treads",()=>{
 for(const [gx,gz,id] of [[828,31,1],[830,31,2]]){
   const site=wildernessCell(gx,gz).find(s=>s.code.endsWith("/"+id))!;
   const approach=sunkenStairApproach(site)!;
   const tile=inspectionTile(approach.anchor.x,approach.anchor.z)!;
   const frame=new LocalRenderFrame(approach.anchor.x,approach.anchor.z);
   const natural=rebuildNaturalSurface(tile,makeEmpty());
   let data=buildTile(tile,{skipBaseTerrain:natural.replaced});
   if(natural.replaced)data.terrain=natural.geometry;
   data=refineTileSurfacePresentation(tile,data,natural.replaced,natural.waterBoundary4);
   appendWildernessGeometry(tile,data);
   convertTileGeometryToEnu(tile,data);
   const leaf=data.sunkenStairMouthReceipts?.find(r=>r.interiorId===site.code);
   assert(leaf,"use the actual fine worker leaf receipt");
   assert.equal(leaf.sourceX,approach.anchor.x);
   assert.equal(leaf.sourceZ,approach.anchor.z);
   assert.equal(withoutCaveLeaf(data,leaf,tile.key,"mine"),undefined);
   assert.equal(withoutCaveLeaf(data,{...leaf},tile.key,"sunken-stair"),undefined);
   const raw=data.structures.indices.slice();
   const plan=planSunkenStairInterior(seed,approach)!;
   const packet=prepareCaveMouthPacket(tile,data,natural.replaced?natural.surfaceVertices:0,leaf,plan,frame,"sunken-stair",buildSunkenStairShell);
   assert(packet,"require both clipped terrain and built contact");
   assert.equal(packet.structures.indices.length,data.structures.indices.length-30);
   assert.deepEqual(data.structures.indices,raw);
   assert.ok(data.inspectionStairTreads?.length);
   assert.equal(packet.initial.length,2);
   const below=(a:number,b:number)=>{const q=packet.movement.project(a,b,0);return packet.first.contact.ground(q.x,q.z,caveMouthFootprint(leaf).interiorId,q.y+.3);};
   const lip=below(0,.22),landing=below(0,7.22);
   assert(lip&&landing);
   assert.ok(Math.abs(lip.heightM-landing.heightM-2.6)<1e-7);
   assert.equal(below(0,29),undefined);
 }
});
import {guardSunkenSkirt,sunkenSkirtUniforms} from "../src/sunken-stair-skirts.ts";
test("only below-grade vertical seam fragments inside each Sunken Stair envelope can be masked",()=>{
 for(const [gx,id,zSkirt] of [[828,1,11.138],[830,2,7.494]]){
   const site=wildernessCell(gx,31).find(s=>s.code.endsWith("/"+id))!,approach=sunkenStairApproach(site)!;
   const tile=inspectionTile(approach.anchor.x,approach.anchor.z)!;
   const frame=new LocalRenderFrame(approach.anchor.x-20,approach.anchor.z+3);
   const ground=site.canonicalPosition.elevation;
   const leaf={interiorId:site.code,tileKey:tile.key,sourceX:approach.anchor.x,sourceZ:approach.anchor.z,
     yawRad:site.yaw,thresholdHeightM:ground,widthM:3.6,heightM:3.4,closedStructureRange:[0,30] as const};
   const plan=planSunkenStairInterior(seed,approach)!;
   const uniforms=sunkenSkirtUniforms(leaf,plan,frame);assert(uniforms);
   const p=(a:number,b:number,y:number)=>{const source=approach.point(a,b);const r=frame.sourceToRender(source.x,source.z,ground+y);
     return {x:r.x*SCALE,y:r.y*SCALE,z:r.z*SCALE};};
   assert.equal(guardSunkenSkirt(uniforms,p(0,zSkirt,-.35),0),true);
   assert.equal(guardSunkenSkirt(uniforms,p(0,zSkirt,-.35),1),false,"preserve solid top surfaces");
   assert.equal(guardSunkenSkirt(uniforms,p(0,zSkirt,.15),0),false,"preserve walls above outside ground");
   assert.equal(guardSunkenSkirt(uniforms,p(0,-1,-.35),0),false,"preserve exterior approach");
   assert.equal(guardSunkenSkirt(uniforms,p(19,zSkirt,-.35),0),false,"preserve unrelated seams");
   assert.equal(guardSunkenSkirt({...uniforms,origin:new Float32Array(4)},p(0,zSkirt,-.35),0),false,"ordinary map/exit has no mask");
 }
});
