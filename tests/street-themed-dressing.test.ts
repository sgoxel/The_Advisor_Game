import assert from "node:assert/strict";
import test from "node:test";
import {roads,villages,roadDistanceAt} from "../src/geography.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M,wrapSourceX} from "../src/planet.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
import {roadWidthM,ROAD_SHOULDER_M} from "../src/road-dimensions.ts";
import {settlementExteriorFor} from "../src/settlement-exterior.ts";
import {streetDressingReceipts,streetDressingModelSize} from "../src/street-themed-dressing.ts";
import {buildTile} from "../src/geometry.ts";
import {featuresFor,finalSurfaceAt,tileForPosition,WORLD_SEED} from "../src/world.ts";

const place=villages[0];
assert.equal(place.name,"Alderwick");
assert.equal(WORLD_SEED,"ADVISOR-0126-ALDERWICK");
const owners=featuresFor(tileForPosition(place.x,place.z,14),true);
const forge=owners.find(x=>x.kind==="service"&&x.service==="blacksmith");
assert(forge);
const tile=tileForPosition(forge.x,forge.z,15),features=featuresFor(tile,true);
const input={seed:WORLD_SEED,ownerCode:forge.code,plan:settlementExteriorFor(place),survey:{tile,features},roads};
const found=()=>streetDressingReceipts(input);
const same=(a:number,b:number)=>Math.abs(a-b)<1e-7;
test("actual Alderwick forge and exact front access route yield five distinct dry service-verge props",()=>{
 const out=found();
 const owners=new Map(out.map(p=>{const fine=tileForPosition(p.x,p.z,17);return [fine.key,fine];}));
 const actual=[...owners.values()].flatMap(fine=>(buildTile(fine,{skipBaseTerrain:true}).streetDressing??[]).filter(r=>r.ownerCode===forge!.code));
 assert.equal(new Set(actual.map(p=>p.id)).size,out.length);
 assert.deepEqual(actual.map(p=>p.id).sort(),out.map(p=>p.id).sort());
 assert.equal(buildTile(tile,{skipBaseTerrain:true}).streetDressing,undefined,"coarser block never duplicates fine receipts");
 assert.deepEqual(out.map(r=>r.kind),["delivery-crate","barrel","basket","signpost","street-bench"]);
 assert.equal(new Set(out.map(r=>r.id)).size,5);
 const route=features.find(x=>x.code===out[0].routeCode);
 assert(route?.serviceEntrancePath);
 const fromDoor=sourceUnitsPerMetreAt(forge.entranceZ!),heading=route.yawRad!,c=Math.cos(heading),s=Math.sin(heading);
 const local=({x,z}:{x:number;z:number})=>{
  const east=wrapSourceX(x-forge.entranceX!)/fromDoor.x,north=(z-forge.entranceZ!)/fromDoor.z;
  return {x:east*c-north*s,z:east*s+north*c};
 };
 const dist=(p:{x:number;z:number},a:{x:number;z:number},b:{x:number;z:number})=>{
  const dx=b.x-a.x,dz=b.z-a.z,v=dx*dx+dz*dz,t=v?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.z-a.z)*dz)/v)):0;
  return Math.hypot(p.x-a.x-dx*t,p.z-a.z-dz*t);
 };
 for(const r of out){
  const [w,,d]=streetDressingModelSize(r.model);
  const p=local(r),rFoot=Math.hypot(w/2+.08,d/2+.08);
  assert(Math.abs(p.x)-rFoot>=.95&&p.z-rFoot>0&&p.z+rFoot<route.length!*M,"entire footprint clears the original walkway");
  assert(same(r.yaw,heading)&&r.physics==="static-dressing");
  assert.equal(r.routeCode,route.code);
  const surface=finalSurfaceAt(r.x,r.z);
  assert.equal(surface.water.kind,"none");assert.equal(surface.deckHeight,null);assert.equal(surface.traversal,"open");
  assert.equal(surface.reservedUse,place.code);assert(same(r.y,surface.groundHeight));
  for(const street of input.plan.streets)for(let i=1;i<street.points.length;i++){
   assert(dist(p,local(street.points[i-1]),local(street.points[i]))>street.width*M/2+rFoot,"no overlap with original street");
  }
  for(const road of roads){
   const margin=(roadWidthM(road)/2+ROAD_SHOULDER_M+rFoot+.22)/M;
   assert.ok(roadDistanceAt(r.x,r.z,road,margin)>=margin,"physically off the external road and shoulder");
  }
 }
});

test("clone, order reversal and parent coverage do not reseed props; stale, duplicated or ungrounded routes fail closed",()=>{
 const out=found(),route=features.find(x=>x.code===out[0].routeCode)!;
 const rearranged={...input,survey:{tile:{...tile},features:[...features].reverse().map(x=>({...x}))}};
 assert.deepEqual(streetDressingReceipts(rearranged),out);
 for(const altered of [
  features.filter(f=>f!==route), [...features,route], [...features,forge],
  features.map(f=>f===route?{...f,z:f.z+.08}:f),
  features.map(f=>f===route?{...f,widthM:1.6}:f),
 ])assert.deepEqual(streetDressingReceipts({...input,survey:{tile,features:altered}}),[]);
 assert.deepEqual(streetDressingReceipts({...input,seed:"wrong"}),[]);
 assert.deepEqual(streetDressingReceipts({...input,roads:[]}),[]);
 assert.deepEqual(streetDressingReceipts({...input,survey:{tile:{...tile,size:.40,minX:forge.x-.15,minZ:forge.z-.15},features}}),[]);
 assert.deepEqual(streetDressingReceipts({...input,vetoSupport:()=>true}),[]);
 const wet=out[0],m=sourceUnitsPerMetreAt(wet.z);
 const after=streetDressingReceipts({...input,vetoSupport:(x,z)=>Math.hypot(wrapSourceX(x-wet.x)/m.x,(z-wet.z)/m.z)<.2});
 assert(!after.some(r=>r.id===wet.id));
 for(const sameProp of after.filter(r=>out.some(x=>x.id===r.id)))assert.deepEqual(sameProp,out.find(x=>x.id===sameProp.id));
});

test("real Alderwick butcher apron does not get forge ore or a new slot",()=>{
 const butcher=owners.find(x=>x.kind==="service"&&x.service==="butcher");assert(butcher);
 const tile=tileForPosition(butcher.x,butcher.z,15),features=featuresFor(tile,true);
 assert(features.some(f=>f.kind==="path"&&f.serviceEntrancePath&&f.ownerId===butcher.ownerId));
 const out=streetDressingReceipts({...input,ownerCode:butcher.code,survey:{tile,features}});
 assert.deepEqual(out,[],"existing constrained butcher has no admitted stock footprint");
});
