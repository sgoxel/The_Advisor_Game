import assert from "node:assert/strict";
import test from "node:test";
import {WORLD_SEED} from "../src/config.ts";
import {villages} from "../src/geography.ts";
import {canonicalSettlementPopulation,settlementHomeFor} from "../src/settlement-exterior.ts";
import {seededDogHousehold,ownedDogHomeObstacle,certifiedDomesticDogForSettlementHome} from "../src/world-domestic-dog.ts";
import {featuresFor,tileForPosition,resolvedSettlementHomeDoorFor} from "../src/world.ts";

test("local SEED household ownership resolves actual emitted houses; absent source never creates a domestic animal",t=>{
 const place=villages[0],count=Math.min(8,canonicalSettlementPopulation(place));assert(count>0);
 let owners=0,nativeHomes=0,negative=0;
 for(let index=0;index<count;index++){
  const home=seededDogHousehold(place,index);if(!home)continue;
  owners++;assert.deepEqual(seededDogHousehold(place,index),home);
  const plot=settlementHomeFor(place,index);assert.equal(home.ownerId,plot.ownerId);assert.equal(home.homeId,plot.id);assert.equal(home.settlementId,place.code);
  const door=resolvedSettlementHomeDoorFor(place,index);assert(door);
  const facts=featuresFor(tileForPosition(home.home.x,home.home.z,13)),obstacle=ownedDogHomeObstacle(place,index,facts);
  if(obstacle){nativeHomes++;assert(obstacle.widthM>0&&obstacle.depthM>0);assert.equal(obstacle.yawRad,home.facingRad);}
  assert.equal(ownedDogHomeObstacle(place,index,[]),null);
  const record={id:"test-only-registered-dog",ownerId:home.ownerId,homeId:home.homeId,settlementId:home.settlementId};
  assert.equal(certifiedDomesticDogForSettlementHome(place,index,null,[],null,facts),null);
  assert.equal(certifiedDomesticDogForSettlementHome(place,index,record,[],null,facts),null);negative+=3;
 }
 assert.equal(seededDogHousehold(place,-1),null);assert.equal(seededDogHousehold(place,canonicalSettlementPopulation(place)),null);
 assert(owners>0&&nativeHomes>0,"actual bounded source must supply a positive household and emitted house");
 t.diagnostic(JSON.stringify({seed:WORLD_SEED,checked:count,owners,nativeHomes,negative:negative+2}));
});
