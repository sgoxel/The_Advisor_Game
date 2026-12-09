import assert from "node:assert/strict";
import test from "node:test";
import { localDayIndex, tickAtLocalTime } from "../src/clock.ts";
import { dogWalkStart, domesticDogAt } from "../src/domestic-dog.ts";
import { villages } from "../src/geography.ts";
import { sourceUnitsPerMetreAt } from "../src/physical-scale.ts";
import { wrapSourceX } from "../src/planet.ts";
import { featuresFor, tileForPosition } from "../src/world.ts";
import { certifiedDomesticDogOnOwnedFrontage, ownedDogFrontageCertificate, seededDogHousehold } from "../src/world-domestic-dog.ts";
import { withEmittedDogTerrainGrades } from "../src/dog-terrain-evidence.ts";
import type { DogRouteSnapshot } from "../src/dog-route-certificate.ts";

const place = villages[0], index = 37, h = seededDogHousehold(place, index)!;
const tile = tileForPosition(h.home.x, h.home.z, 13), emitted = featuresFor(tile);
const approach = emitted.find(f=>f.kind==="path" && f.ownerId===h.ownerId)!;
const to = (lateral: number, along: number) => {
  const u = sourceUnitsPerMetreAt(approach.z), yaw=approach.yawRad!;
  return { x: wrapSourceX(approach.x + (Math.cos(yaw)*lateral + Math.sin(yaw)*along)*u.x),
    z: approach.z + (-Math.sin(yaw)*lateral + Math.cos(yaw)*along)*u.z };
};

test("Alderwick home #37 can use only its actual owner-matched frontage and whole width", () => {
  assert.equal(place.name,"Alderwick");
  const cert = ownedDogFrontageCertificate(place,index,emitted);
  assert.ok(cert);
  assert.equal(cert(h.home,to(0,1),.45),true);
  assert.equal(cert(h.home,to(.20,1),.45),false,"centre still in the lane, but a paw can enter the neighbour strip");
  assert.equal(cert(h.home,to(-.20,1),.45),false);
  assert.equal(cert(h.home,to(0,3.55),.45),false,"swept end cannot spill into the public road");
  assert.equal(cert(to(0,1),h.home,.45),true);
  assert.equal(ownedDogFrontageCertificate(place,index,emitted.filter(f=>f!==approach)),null);
  assert.equal(ownedDogFrontageCertificate(place,index,[...emitted,approach]),null);
  for (const altered of [
    {...approach,code:`stale/${approach.code}`}, {...approach,ownerId:"neighbour"}, {...approach,x:approach.x+.1}, {...approach,footprintWidth:.15},
    {...approach,footprintDepth:0}, {...approach,yawRad:Math.PI+approach.yawRad!}
  ]) assert.equal(ownedDogFrontageCertificate(place,index,emitted.map(f=>f===approach?altered:f)),null);
});

test("owned frontage still needs a matching pet registration and independent access snapshot", () => {
  const base:DogRouteSnapshot={origin:h.home,ownerId:h.ownerId,homeId:h.homeId,settlementId:h.settlementId,
    minX:-8,minZ:-8,width:16,depth:16,cells:Array.from({length:256},()=>({
      access:"household",ownerId:h.ownerId,dry:true,clear:true,maxGrade:0
    }))};
  const snapshot=withEmittedDogTerrainGrades(h,base,tile);
  assert.ok(snapshot);
  const record={id:"controlled-frontage-dog",ownerId:h.ownerId,homeId:h.homeId,settlementId:h.settlementId};
  const route=[h.home,to(0,1)];
  const resolve=(r:typeof record|null,s:DogRouteSnapshot|null)=>certifiedDomesticDogOnOwnedFrontage(place,index,r,route,s,emitted);
  const dog=resolve(record,snapshot);
  assert.ok(dog && dog.lane.at(-1)!.distance>=3);
  const journey=Math.ceil(dog.lane.at(-1)!.distance/1.25);
  const start=dogWalkStart(dog,localDayIndex(tickAtLocalTime(3,43200,dog.lon),dog.lon),"morning");
  const ticks=[-1,1,journey,journey+18,journey*2+18].map(delta=>tickAtLocalTime(3,start+delta,dog.lon));
  const states=ticks.map(t=>domesticDogAt(dog,t));
  assert.deepEqual(states.map(s=>s.action),["home","outbound","sniff","returning","home"]);
  assert.deepEqual(states[0],states[4]);
  assert.deepEqual(states[2].position,states[3].position);
  const reconstructed=resolve(record,snapshot)!;
  for(const i of [4,2,0,3,1])assert.deepEqual(domesticDogAt(reconstructed,ticks[i]),states[i]);
  assert.equal(resolve(null,snapshot),null);
  assert.equal(resolve({...record,ownerId:"neighbour"},snapshot),null);
  assert.equal(resolve(record,null),null);
  const hole=[...snapshot.cells]; hole[8*16+8]=null;
  assert.equal(resolve(record,{...snapshot,cells:hole}),null);
  const wet=[...snapshot.cells]; wet[8*16+8]={...wet[8*16+8]!,dry:false};
  assert.equal(resolve(record,{...snapshot,cells:wet}),null);
  assert.equal(certifiedDomesticDogOnOwnedFrontage(place,index,record,[h.home,to(.25,1)],snapshot,emitted),null);
  console.log(`Alderwick #37 checks: ${dog.lane.at(-1)!.distance.toFixed(3)} m real frontage; occupancy and pet record remain controlled inputs`);
});
