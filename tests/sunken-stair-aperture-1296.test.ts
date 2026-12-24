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
import {caveMouthFootprint,cavePortalFrame,prepareCaveMouthPacket} from "../src/cave-runtime-packet.ts";
import {buildCaveShell} from "../src/cave-shell-mesh.ts";
import {captureInspectionTileSource} from "../src/inspection-detail-cache.ts";
import {buildInspectionNativeIndex} from "../src/inspection-native-index.ts";
import {guardSunkenAperture,sunkenApertureUniforms} from "../src/sunken-stair-aperture.ts";
import {SUNKEN_APERTURE_GLSL,SUNKEN_APERTURE_WGSL} from "../src/sunken-stair-aperture-shader.ts";
import {sunkenStairApproach,SUNKEN_STAIR_LANDING_START_M,SUNKEN_STAIR_LANDING_END_M,SUNKEN_STAIR_APERTURE_DEPTH_M} from "../src/sunken-stair-approach.ts";
import {buildSunkenStairShell,planSunkenStairInterior,sunkenStairFloor} from "../src/sunken-stair-plan.ts";

const makeEmpty=():Geometry=>({positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()});
const seed="ADVISOR-0126-ALDERWICK";
function vertical(g:Geometry,project:(x:number,y:number,z:number)=>{x:number;inward:number;y:number},a:number,b:number,filter?:(i:number)=>boolean){
 const res:number[]=[];
 const p=g.positions;
 for(let i=0;i<g.indices.length;i+=3){
  if(filter&&!filter(i))continue;
  const q=[0,1,2].map(j=>{const k=g.indices[i+j]*3;return project(p[k],p[k+1],p[k+2])});
  const d=q[0],u=q[1],v=q[2],ux=u.x-d.x,uz=u.inward-d.inward,vx=v.x-d.x,vz=v.inward-d.inward;
  const det=ux*vz-uz*vx;if(Math.abs(det)<1e-10)continue;
  const x=a-d.x,z=b-d.inward,A=(x*vz-z*vx)/det,B=(ux*z-uz*x)/det;
  if(A>=-1e-6&&B>=-1e-6&&A+B<=1+1e-6)res.push(d.y+A*(u.y-d.y)+B*(v.y-d.y));
 }
 return [...new Set(res.map(y=>Math.round(y*1000)/1000))].sort((a,b)=>a-b);
}


function triangleValues(g:Geometry,ranges:readonly (readonly [number,number])[]){
 return ranges.flatMap(([a,b])=>Array.from(g.indices.slice(a,b)).flatMap(i=>[...g.positions.slice(i*3,i*3+3),...g.normals.slice(i*3,i*3+3),...g.colors.slice(i*4,i*4+4)]));
}
for(const [gx,gz,id] of [[828,31,1],[830,31,2]]) test("actual native descent "+gx+": open roof/aperture, treads and neighboring contact preserved",()=>{
 const site=wildernessCell(gx,gz).find(s=>s.code.endsWith("/"+id))!;
 const approach=sunkenStairApproach(site)!;
 const tile=inspectionTile(approach.anchor.x,approach.anchor.z)!;
 const frame=new LocalRenderFrame(approach.anchor.x,approach.anchor.z);
 const natural=rebuildNaturalSurface(tile,makeEmpty());
 let data=buildTile(tile,{skipBaseTerrain:natural.replaced});
 if(natural.replaced)data.terrain=natural.geometry;
 data=refineTileSurfacePresentation(tile,data,natural.replaced,natural.waterBoundary4);
 appendWildernessGeometry(tile,data);convertTileGeometryToEnu(tile,data);
 const leaf=data.sunkenStairMouthReceipts?.find(r=>r.interiorId===site.code);assert(leaf);
 const plan=planSunkenStairInterior(seed,approach)!;
 const originalTop=natural.replaced?natural.surfaceVertices:0;
 const stockIndex=captureInspectionTileSource(originalTop,data);assert(stockIndex);
 const originalContact=buildInspectionNativeIndex(...stockIndex.layerArgs);assert(originalContact);
 const packet=prepareCaveMouthPacket(tile,data,originalTop,leaf,plan,frame,"sunken-stair",buildSunkenStairShell);assert(packet);
 const basis=cavePortalFrame(leaf,new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2))!;
 const local=(x:number,y:number,z:number)=>{const p=basis.local(x*SCALE,z*SCALE);return {x:p.acrossM,inward:p.inwardM,y:y*SCALE-leaf.thresholdHeightM}};
 const nativeShell=buildSunkenStairShell(plan,packet.initial)!;
 const closedRoof=buildCaveShell(plan,packet.initial,{stepsEndM:SUNKEN_STAIR_LANDING_START_M,heightM:b=>sunkenStairFloor(b)!,slope:b=>b<SUNKEN_STAIR_LANDING_END_M?0:.12});assert(closedRoof);
 // Every physical tread and riser is byte-for-byte unchanged.
 assert.deepEqual(triangleValues(nativeShell.geometry,nativeShell.supports),triangleValues(closedRoof.geometry,closedRoof.supports));
 assert.deepEqual(triangleValues(nativeShell.geometry,nativeShell.stepRisers),triangleValues(closedRoof.geometry,closedRoof.stepRisers));
 assert(nativeShell.geometry.indices.length<closedRoof.geometry.indices.length);
 const unmodifiedTriangles=(g:Geometry)=>{
  const rows:string[]=[];for(let i=0;i<g.indices.length;i+=3){
   const p=[0,1,2].map(j=>Array.from(g.positions.slice(g.indices[i+j]*3,g.indices[i+j]*3+3)));
   if(p.every(v=>v[2]>=SUNKEN_STAIR_LANDING_START_M))rows.push(JSON.stringify(p));
  }return rows;
 };
 assert.deepEqual(unmodifiedTriangles(nativeShell.geometry),unmodifiedTriangles(closedRoof.geometry));
 const aperture=packet.opening;assert.equal(aperture.halfWidth,1.55);assert.equal(aperture.depth,SUNKEN_STAIR_APERTURE_DEPTH_M);
 // A ray through the actual fine mesh cannot meet terrain anywhere above the 13
 // descending treads; legacy shell roof is independently visible in the same ray.
 let n=0,outer=0;
 for(let b=.25;b<SUNKEN_STAIR_LANDING_START_M;b+=.5)for(const a of [-1.25,.11,1.25]){
  const stock=vertical(data.terrain,local,a,b);assert(stock.length>0,"real stock top");
  assert.deepEqual(vertical(packet.terrain,local,a,b),[],"native fine render opening");
  const old=vertical(closedRoof.geometry,(x,y,z)=>({x,inward:z,y}),a,b);
  const next=vertical(packet.first.geometry,local,a,b);
  assert.equal(old.length,2,"legacy opaque roof plus tread");
  assert.equal(next.length,1,"only actual tread");
  assert(Math.abs(next[0]-sunkenStairFloor(b)!)<.0011);
  const p=basis.project(a,b,0),q=packet.movement.project(a,b,0);
  assert(originalContact.support(p.x,p.z));
  assert.equal(packet.collision.support(p.x,p.z),undefined,"no phantom top collision in aperture");
  assert(Math.abs(packet.first.contact.ground(q.x,q.z,leaf.interiorId,q.y+.1)!.heightM-(leaf.thresholdHeightM+sunkenStairFloor(b)!))<.001);
  const ceiling=leaf.thresholdHeightM+old[1],size=.03;
  assert.equal(packet.first.contact.solids({minX:q.x-size,maxX:q.x+size,minZ:q.z-size,maxZ:q.z+size,minY:ceiling-.02,maxY:ceiling+.02},leaf.interiorId)?.length,0,"no invisible shell roof");
  n++;
  for(const x of [-1.72,1.72]){
   const a0=vertical(data.terrain,local,x,b),a1=vertical(packet.terrain,local,x,b);assert.deepEqual(a1,a0);
   const side=basis.project(x,b,0);const before=originalContact.support(side.x,side.z),after=packet.collision.support(side.x,side.z);assert.equal(Boolean(before),Boolean(after));if(before&&after){assert.equal(after.walkable,before.walkable);assert(Math.abs(after.heightM-before.heightM)<.001);assert(Math.abs(after.slope-before.slope)<.001);}
   if(a0.length)outer++;
  }
 }
 assert.equal(n,42);assert(outer>0);
 // The covered landing and native side walls remain.
 const covered=vertical(packet.first.geometry,local,.11,7.25);assert.equal(covered.length,2);
 const q=packet.movement.project(.11,7.25,0),oldRoof=leaf.thresholdHeightM+covered[1];
 assert(packet.first.contact.solids({minX:q.x-.03,maxX:q.x+.03,minZ:q.z-.03,maxZ:q.z+.03,minY:oldRoof-.02,maxY:oldRoof+.02},leaf.interiorId)?.length);
 assert.equal(packet.first.contact.ground(...[packet.movement.project(0,29,0).x,packet.movement.project(0,29,0).z,leaf.interiorId,leaf.thresholdHeightM] as const),undefined);
 // Render-only background aperture uses exactly those native bounds under
 // render-frame rebase; outside neighbors, closed and mismatched owner fail.
 for(const renderFrame of [frame,new LocalRenderFrame(approach.anchor.x-20,approach.anchor.z+3)]){
  const u=sunkenApertureUniforms(leaf,plan,renderFrame,aperture);assert(u);
  const p=(a:number,b:number)=>{const src=approach.point(a,b),r=renderFrame.sourceToRender(src.x,src.z,leaf.thresholdHeightM);return {x:r.x*SCALE,z:r.z*SCALE};};
  for(const [a,b,expected] of [[0,.25,true],[1.5,6.75,true],[0,7.29,true],[1.56,3,false],[0,7.40,false],[0,-.05,false]] as const)
   assert.equal(guardSunkenAperture(u,p(a,b)),expected);
  assert.equal(guardSunkenAperture({...u,origin:new Float32Array(4)},p(0,3)),false);
  assert.equal(sunkenApertureUniforms({...leaf,interiorId:leaf.interiorId+"-foreign"},plan,renderFrame,aperture),undefined);
  assert.equal(sunkenApertureUniforms(leaf,plan,renderFrame,{...aperture,depth:8}),undefined);
 }
 console.log(JSON.stringify({id:leaf.interiorId,anchor:[leaf.sourceX,leaf.sourceZ,leaf.thresholdHeightM],yaw:leaf.yawRad,verifiedTreads:n,neighborProbes:outer,removedRoofTriangles:(closedRoof.geometry.indices.length-nativeShell.geometry.indices.length)/3}));
});
test("coarse-only shader masks precisely the native rectangular aperture in GLSL and WGSL",()=>{
 for(const code of [SUNKEN_APERTURE_GLSL,SUNKEN_APERTURE_WGSL]){assert.match(code,/FORWARD_PASS/);assert.match(code,/abs\(shaftLocal\.x\)<(?:uniform\.)?stairApertureBounds\.x/);assert.match(code,/shaftLocal\.y>(?:uniform\.)?stairApertureBounds\.y&&shaftLocal\.y<(?:uniform\.)?stairApertureBounds\.z/);assert.match(code,/discard/);}
});
