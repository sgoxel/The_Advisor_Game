import assert from "node:assert/strict";
import test from "node:test";
import {borderWatchtowerGrassGuard} from "../src/border-watchtower-grass.ts";
import {pilotBorderWatchtowerSource,towerLocalToSource} from "../src/border-watchtower-source.ts";
import {inspectionTile,inspectionHalo} from "../src/inspection-view.ts";
import {makeBillboardPlacementGuard} from "../src/billboard-placement-guard.ts";
import {heroGroundCoverForTile} from "../src/hero-ground-cover.ts";
import {billboardGuardRadius,wideGrassGuardRadius} from "../src/ground-billboard-data.ts";
import {wrapSourceX} from "../src/planet.ts";
import {buildTowerFloorMesh,towerFloorSlice} from "../src/fortification-tower-floor.ts";
import {WORLD_SURFACE} from "../src/world-metal.ts";

test("exact physical tower footprint excludes only intersecting native grass cards in existing ground guard",()=>{
 const p=pilotBorderWatchtowerSource()!,tile=inspectionTile(p.centre.x,p.centre.z)!;
 const halo=inspectionHalo(tile)!;
 const distance=(q:{x:number;z:number})=>{
  const a=wrapSourceX(q.x-p.centre.x)/p.unitsX,b=(q.z-p.centre.z)/p.unitsZ,
    x=a*p.axisAlong.x+b*p.axisAlong.z,z=a*p.axisInward.x+b*p.axisInward.z;
  return Math.hypot(Math.max(0,Math.abs(x)-3.5),Math.max(0,Math.abs(z)-3.5));
 };
 const plain=()=>false;
 let inside=0,exterior=0;
 // Every root within max guard reach must be in one of the two covered
 // exact patch owners; the native sampled grid covers the seam.
 for(let x=-7;x<=7;x+=.125)for(let z=-7;z<=7;z+=.125){
  const q=towerLocalToSource(p,x,z),owner=inspectionTile(q.x,q.z)!;
  if(distance(q)<=3.35){
   assert(borderWatchtowerGrassGuard(owner,plain)(q.x,q.z,3.3));
   inside++;
  }else{assert(!borderWatchtowerGrassGuard(owner,plain)(q.x,q.z,3.3));exterior++;}
 }
 assert(inside>0&&exterior>0);
 let removed=0,preserved=0,shrunk=0;
 for(const row of halo){
  const base=makeBillboardPlacementGuard(row),mask=borderWatchtowerGrassGuard(row,base.blocked);
  const previous=heroGroundCoverForTile(row,undefined,base.blocked,base.settlementCoverAt).plants,
    next=heroGroundCoverForTile(row,undefined,mask,base.settlementCoverAt).plants;
  const old=new Map(previous.map(q=>[q.variant,q]));
  const fresh=new Map(next.map(q=>[q.variant,q]));
  for(const q of previous){
   const current=fresh.get(q.variant),radius=billboardGuardRadius(q);
   if(distance(q)>radius+.05){assert.deepEqual(current,q);preserved++;}
   else if(!current)removed++;else if(current.radiusM<q.radiusM)shrunk++;
  }
  for(const q of next){
   assert(old.has(q.variant));
   assert(distance(q)>billboardGuardRadius(q)+.05);
   // Existing wide-card recheck runs the same mask with wider radius.
   if(distance(q)<=wideGrassGuardRadius(q)+.05)assert(mask(q.x,q.z,wideGrassGuardRadius(q)));
  }
 }
 console.log({inside,exterior,removed,preserved,shrunk});
 assert(removed>0&&preserved>100);
 const ground=towerFloorSlice(p,0)!,m=buildTowerFloorMesh(ground);
 const slab=ground.floorPanels[0];assert.deepEqual(slab,[-3.15,-3.15,3.15,3.15]);
 const slabFaces=m.supports.find(([a,b])=>b-a===6&&Array.from(m.geometry.indices.slice(a,b)).every(i=>Math.abs(m.geometry.positions[i*3+1])<1e-7));
 assert(slabFaces);
 for(const i of m.geometry.indices.slice(slabFaces[0],slabFaces[1]))assert.equal(m.geometry.colors[i*4+3],WORLD_SURFACE.stone);
 assert(p.foundationYM>p.roadApproach.at(-1)!.y);
});
