import assert from "node:assert/strict";
import {test} from "node:test";
import {tickAtLocalTime} from "../src/clock.ts";
import {villages} from "../src/geography.ts";
import {buildPropForTest} from "../src/geometry.ts";
import {greatCircleDistance,lonLatToSource,positionToEnu,sourceToLonLat,type CanonicalPosition} from "../src/planet.ts";
import {settlementExteriorFor} from "../src/settlement-exterior.ts";
import {pigeonsAt,resolvePigeonFlock} from "../src/settlement-pigeons.ts";
import {featuresFor,finalSurfaceAt,tileForPosition} from "../src/world.ts";

test("fixed Deep Sablewell roost sits on the real emitted well roof, not a fabricated building",()=>{
  const village=villages.find(v=>v.name==="Deep Sablewell")!;
  const plot=settlementExteriorFor(village).plots.find(p=>p.kind==="well")!;
  // Ask for the already-assigned plot through its fixed placement candidates;
  // this isn't a search for birds, times or locations in normal gameplay.
  const well=plot.candidates.flatMap(p=>featuresFor(tileForPosition(p.x,p.z)))
    .find(f=>f.kind==="well"&&f.code.endsWith("/"+plot.id));
  assert.ok(well);
  const geometry=buildPropForTest(well).structures;
  const ys=Array.from(geometry.positions).filter((_,i)=>i%3===1),roofHeight=Math.max(...ys);
  assert.equal(roofHeight,3.25);
  const underneath=finalSurfaceAt(well.x,well.z);
  assert.equal(underneath.water.kind,"none");
  assert.equal(underneath.groundHeight,well.y);
  const origin={...sourceToLonLat(well.x,well.z),elevation:well.y+roofHeight}, yawRad=well.yawRad??0;
  const roost={origin,yawRad,placeCode:village.code,featureCode:well.code,widthM:3,depthM:3};
  const modeledObstacles=(p:CanonicalPosition)=>{
    const {east,north}=positionToEnu({...p,elevation:origin.elevation},origin),
      c=Math.cos(yawRad),s=Math.sin(yawRad);
    if(Math.abs(east*c+north*s)<=1.5&&Math.abs(east*s-north*c)<=1.5) return origin.elevation;
    const {x,z}=lonLatToSource(p.lon,p.lat);
    return finalSurfaceAt(x,z).surfaceHeight;
  };
  // The exact roof and final terrain are real; this controlled slice does
  // not yet certify clearance against nearby buildings, trees or traffic.
  const flock=resolvePigeonFlock(roost,modeledObstacles);
  assert.ok(flock);
  assert.equal(flock.roost.featureCode,well.code);
  for(const bird of pigeonsAt(flock,tickAtLocalTime(3,10800,origin.lon))){
    assert.equal(bird.position.elevation,origin.elevation);
    assert.ok(greatCircleDistance(bird.position,origin)<.82);
  }
  assert.equal(resolvePigeonFlock(roost,p=>greatCircleDistance(p,origin)>2?origin.elevation+4:modeledObstacles(p)),null);
});
