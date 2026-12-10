import test from "node:test";
import assert from "node:assert/strict";
Object.assign(globalThis,{__ADVISOR_SEED__:"ADVISOR-0126-KERRAN"});

test("Kerran frog finishes its real-time hop before croaking, on the certified dry bank",async()=>{
  const { WORLD_SEED } = await import("../src/config.ts");
  const { tickAtLocalTime } = await import("../src/clock.ts");
  const { CANONICAL_PLANET_RADIUS, greatCircleDistance, normalizeLongitude } = await import("../src/planet.ts");
  const { wildFrogChorusNearFocus, worldFrogBankAt } = await import("../src/world-wild-frogs.ts");
  const { wildFrogIntentAt, frogOffset } = await import("../src/wild-frog-chorus.ts");
  const { trackWildFrogChorus } = await import("../src/wild-frog-focus.ts");
  const rad=Math.PI/180;
  const focus={lat:-44.81144*rad,lon:-73.50566*rad};
  assert.equal(WORLD_SEED,"ADVISOR-0126-KERRAN");
  const chorus=wildFrogChorusNearFocus(focus,12);
  assert.ok(chorus?.code.includes(WORLD_SEED));
  const frog=chorus.members[0], noon=tickAtLocalTime(2,12*3600,chorus.shore.lon);
  const tick=Array.from({length:90},(_,i)=>noon+i).find(t=>{
    const p=wildFrogIntentAt(chorus,t)[0];
    return p.action==="hop" && p.away && p.fraction===0;
  });
  assert.ok(tick!==undefined);
  const metric = (p:{lat:number;lon:number})=>({
    eastM: normalizeLongitude(p.lon-frog.bank.lon)*Math.cos(frog.bank.lat)*CANONICAL_PLANET_RADIUS,
    northM: (p.lat-frog.bank.lat)*CANONICAL_PLANET_RADIUS
  });
  const area = {origin:metric(frog.bank), angleRad:0, halfWidthM:1, halfDepthM:1, entryBufferM:3, exitBufferM:4};
  const hop=trackWildFrogChorus(chorus,tick,metric);
  const dist=(state:ReturnType<typeof hop.read>[0])=>greatCircleDistance(frog.bank,state.position);
  const apex=hop.step(tick+7,area)[0];
  assert.ok(apex.liftM>.128 && apex.liftM<=.13, String(apex.liftM));
  assert.equal(wildFrogIntentAt(chorus,tick+7)[0].action,"croak");
  assert.equal(apex.action,"hop");
  assert.ok(Math.abs(dist(apex)-7/12)<.001);
  const ground=worldFrogBankAt(apex.position);
  assert.equal(ground.water,null);
  assert.equal(ground.walkable,true);
  assert.equal(hop.step(tick+14,area)[0].action,"hop");
  const landed=hop.step(tick+15,area)[0];
  assert.equal(landed.action,"croak");
  assert.equal(landed.liftM,0);
  assert.ok(Math.abs(dist(landed)-1.2)<.001);
  assert.equal(landed.code,frog.code);

  const edge=trackWildFrogChorus(chorus,tick,metric);
  const lanePoint=(meters:number)=>metric(frogOffset(frog.bank,chorus.towardWater+Math.PI,meters));
  const tip=lanePoint(1.2);
  const strip={origin:lanePoint(1.15),angleRad:Math.atan2(tip.northM,tip.eastM),
    halfWidthM:.15,halfDepthM:.2,entryBufferM:.9,exitBufferM:1};
  const a=edge.step(tick+1,strip)[0];
  assert.ok(Math.abs(dist(a)-(.1+1/24))<.002,
    `First 0.1 m at native pace, remaining tick at near pace; got ${dist(a)}`);
  const same=edge.step(tick+1)[0];
  assert.deepEqual(same,a,"changing camera without elapsed time cannot move an airborne frog");
  const b=edge.step(tick+2)[0];
  assert.ok(Math.abs(dist(b)-dist(a)-.2)<.001);
  assert.ok(b.liftM>a.liftM);
  assert.deepEqual(edge.read().map(x=>x.code),chorus.members.map(x=>x.code));
});
