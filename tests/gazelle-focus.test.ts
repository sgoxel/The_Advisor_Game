import test from "node:test";
import assert from "node:assert/strict";

Object.assign(globalThis,{__ADVISOR_SEED__:"ADVISOR-0126-KERRAN"});
test("Kerran gazelle completes the same legal walking lane at focus pace before grazing", async () => {
  const { WORLD_SEED }=await import("../src/config.ts");
  const { gazelleSiteAt, seededGazelleHerdAt }=await import("../src/world-gazelles.ts");
  const { gazelleAtLanePortion, gazelleForageIntentAt, gazelleStateAt }=await import("../src/gazelle-herd.ts");
  const { trackGazelleWalk }=await import("../src/gazelle-focus.ts");
  const { CANONICAL_PLANET_RADIUS, greatCircleDistance, normalizeLongitude }=await import("../src/planet.ts");
  assert.equal(WORLD_SEED,"ADVISOR-0126-KERRAN");
  const rad=Math.PI/180, focus={lat:-44.802688*rad,lon:-73.330601*rad};
  const herd=seededGazelleHerdAt(focus);
  assert.ok(herd?.code.includes(WORLD_SEED));
  assert.equal(herd.members.length,5);
  const member=herd.members.find(m=>m.code.endsWith("/4"));
  assert.ok(member?.forageWalk);
  const initial=170044;
  assert.deepEqual(gazelleForageIntentAt(member,initial),{
    action:"walk",portion:0,destination:1,onLane:true,yaw:member.forageWalk.yaw
  });
  const project=(p:{lat:number;lon:number})=>({
    eastM:normalizeLongitude(p.lon-member.position.lon)*Math.cos(member.position.lat)*CANONICAL_PLANET_RADIUS,
    northM:(p.lat-member.position.lat)*CANONICAL_PLANET_RADIUS,
  });
  const metres=(p:{lat:number;lon:number})=>greatCircleDistance(member.position,p);
  const laneLength=Math.hypot(member.forageWalk.east,member.forageWalk.north);
  assert.ok(Math.abs(laneLength-1.5)<.001);
  const native=gazelleStateAt(member,initial+4);
  assert.equal(native.action,"graze");
  assert.ok(Math.abs(metres(native.position)-1.5)<.001);
  const buffered={origin:{eastM:0,northM:0},angleRad:0,halfWidthM:1,halfDepthM:1,entryBufferM:2,exitBufferM:3};
  const follow=trackGazelleWalk(member,initial,project);
  assert.ok(follow);
  assert.equal(follow.walkDistanceM(),0);
  const halfway=follow.step(initial+15,buffered);
  assert.equal(halfway.action,"walk");
  assert.ok(Math.abs(follow.walkDistanceM()!-.75)<.001);
  assert.ok(Math.abs(metres(halfway.position)-.75)<.001);
  const ground=gazelleSiteAt(halfway.position);
  assert.ok(ground.dryNaturalGround&&ground.outsideSettlement);
  assert.ok(Math.abs(ground.elevation-halfway.position.elevation)<.005);
  const finish=follow.step(initial+30,buffered);
  assert.equal(finish.action,"graze");
  assert.equal(follow.walkDistanceM(),undefined);
  assert.ok(Math.abs(metres(finish.position)-1.5)<.001);
  const returning=follow.step(initial+304,buffered);
  assert.equal(returning.action,"walk");
  assert.ok(Math.abs(follow.walkDistanceM()!-.2)<.001);
  assert.equal(returning.yaw,(member.forageWalk.yaw+180)%360);
  assert.ok(metres(returning.position)>1.25,"native schedule cannot snap the returning gazelle home");
  assert.ok(metres(follow.step(initial+330,buffered).position)<.001);

  // At a real Kerran lane, its first 0.10 m is outside the offscreen buffer;
  // the next 1/24 s includes native and then near time, before the display edge.
  const along=(length:number)=>project(gazelleAtLanePortion(member,length/laneLength,0,"walk").position);
  const end=along(1.5);
  const edge={origin:along(1.1),angleRad:Math.atan2(end.northM,end.eastM),halfWidthM:.2,halfDepthM:.2,
    entryBufferM:.8,exitBufferM:.9};
  const crossing=trackGazelleWalk(member,initial,project);
  assert.ok(crossing);
  const before=crossing.step(initial+1,edge);
  assert.ok(Math.abs(metres(before.position)-(.1+(1/24-.1/9)*1.2))<.001);
  assert.deepEqual(crossing.step(initial+1),before,"camera replacement without elapsed time must not move the gazelle");
  const after=crossing.step(initial+2);
  assert.ok(Math.abs(metres(after.position)-metres(before.position)-.375)<.001);
  assert.equal(after.action,"walk");
  assert.ok(crossing.step(initial+9).action==="graze"&&crossing.matchesNative());
  assert.equal(herd.members.find(x=>x.code===member.code),member);
});
