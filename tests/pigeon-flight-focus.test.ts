import test from "node:test";
import assert from "node:assert/strict";
Object.assign(globalThis,{__ADVISOR_SEED__:"ADVISOR-0126-KERRAN"});

test("Kerran pigeon completes its existing certified 3D flight before perching",async()=>{
  const { WORLD_SEED }=await import("../src/config.ts");
  const { villages }=await import("../src/geography.ts");
  const { seededPigeonFlockForSettlement }=await import("../src/world-settlement-pigeons.ts");
  const { pigeonSettlementNear }=await import("../src/pigeon-focus.ts");
  const { pigeonAtFlightProgress,pigeonFlightIntents,pigeonsAt }=await import("../src/settlement-pigeons.ts");
  const { trackPigeonFlight }=await import("../src/pigeon-flight-focus.ts");
  const { CANONICAL_PLANET_RADIUS,greatCircleDistance,normalizeLongitude,lonLatToSource }=await import("../src/planet.ts");
  assert.equal(WORLD_SEED,"ADVISOR-0126-KERRAN");
  const village=villages.find(v=>v.name==="Alderwick"&&v.code.includes(WORLD_SEED));
  assert.ok(village);
  const flock=seededPigeonFlockForSettlement(village);
  assert.ok(flock?.code.includes(WORLD_SEED));
  assert.equal(flock.members.length,3);
  const origin=flock.roost.origin, src=lonLatToSource(origin.lon,origin.lat);
  assert.equal(pigeonSettlementNear(src.x,src.z),village.code);
  const i=flock.members.findIndex(b=>b.code.endsWith("/0/2")),bird=flock.members[i];
  assert.ok(bird);
  const tick=151933;
  assert.deepEqual(pigeonFlightIntents(flock,tick)[i],{airborne:true,progress:0});
  const project=(p:{lat:number;lon:number})=>({
    eastM:normalizeLongitude(p.lon-origin.lon)*Math.cos(origin.lat)*CANONICAL_PLANET_RADIUS,
    northM:(p.lat-origin.lat)*CANONICAL_PLANET_RADIUS,
  });
  const focus={origin:{eastM:0,northM:0},angleRad:0,halfWidthM:4,halfDepthM:4,entryBufferM:4,exitBufferM:5};
  const length=(t:number)=> {
    let a=pigeonAtFlightProgress(flock,bird,0,"fly").position,total=0;
    for(let j=1;j<=200;j++){
      const b=pigeonAtFlightProgress(flock,bird,t*j/200,"fly").position;
      total+=Math.hypot(greatCircleDistance(a,b),b.elevation-a.elevation);a=b;
    }
    return total;
  };
  const follow=trackPigeonFlight(flock,tick,project);
  const halfSecond=follow.step(tick+12,focus)[i];
  assert.notEqual(halfSecond.action,"perch");
  assert.equal(pigeonsAt(flock,tick+12)[i].action,"perch");
  const progress=Math.asin((halfSecond.position.elevation-origin.elevation)/bird.liftM)/Math.PI;
  assert.ok(Math.abs(length(progress)-2)<.02);
  let after=12;
  for(;after<120;after++)if(follow.step(tick+after,focus)[i].action==="perch")break;
  assert.ok(Math.abs(after/24-length(1)/4)<.06);
  const landed=follow.read()[i], start=pigeonsAt(flock,tick)[i];
  assert.deepEqual(landed.position,start.position);
  assert.equal(landed.code,start.code);

  const originXY=project(start.position), early=project(pigeonAtFlightProgress(flock,bird,1/48,"fly").position);
  const heading=Math.atan2(early.northM-originXY.northM,early.eastM-originXY.eastM);
  const edge={origin:{eastM:originXY.eastM+1.3*Math.cos(heading),northM:originXY.northM+1.3*Math.sin(heading)},
    angleRad:heading,halfWidthM:.25,halfDepthM:.5,entryBufferM:.8,exitBufferM:.9};
  const boundary=trackPigeonFlight(flock,tick,project);
  const first=boundary.step(tick+1,edge)[i], shifted=project(first.position);
  const distance=(shifted.eastM-originXY.eastM)*Math.cos(heading)+(shifted.northM-originXY.northM)*Math.sin(heading);
  assert.ok(distance>.25&&distance<.5,"changes pace after entering the buffer, before the visible contour");
  assert.ok(first.position.elevation>origin.elevation);
  assert.equal(first.code,bird.code);
  const handoff=trackPigeonFlight(flock,tick,project);
  const inFlight=handoff.step(tick+6,focus)[i];
  assert.notEqual(inFlight.action,"perch");
  assert.deepEqual(handoff.step(tick+6)[i],inFlight);
  const far=handoff.step(tick+7)[i];
  const p1=Math.asin((inFlight.position.elevation-origin.elevation)/bird.liftM)/Math.PI;
  const p2=Math.asin((far.position.elevation-origin.elevation)/bird.liftM)/Math.PI;
  assert.ok(Math.abs(p2-p1-1/12)<1e-6);
  assert.equal(far.code,inFlight.code);
  assert.deepEqual(handoff.step(tick+25).map(s=>s.code),flock.members.map(b=>b.code));
});
