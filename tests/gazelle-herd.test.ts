import assert from "node:assert/strict";
import { test } from "node:test";
import { tickAtLocalTime } from "../src/clock.ts";
import { GAZELLE_TERRITORY_LEVEL, gazelleStateAt, isGazelleHabitat, resolveGazelleHerd, type GazelleSite } from "../src/gazelle-herd.ts";
import { villages } from "../src/geography.ts";
import { canonicalCell, cubeFaceToUnit, greatCircleDistance, unitToLonLat } from "../src/planet.ts";
import { gazelleSiteAt } from "../src/world-gazelles.ts";

const VALID: GazelleSite = { terrain: "dry-woodland", freshwaterM: 400, gradient: .10,
  dryNaturalGround: true, outsideSettlement: true, elevation: 112 };
const SEED = "gazelle-test", GEN = "v1", LEVEL = GAZELLE_TERRITORY_LEVEL;
const point = {lon: .7, lat: .3}, cell = canonicalCell(point.lon, point.lat, LEVEL, SEED, GEN);
const within = (u: number, v: number) => unitToLonLat(cubeFaceToUnit(cell.face,
  2 * (cell.u + u) / 2 ** LEVEL - 1, 2 * (cell.v + v) / 2 ** LEVEL - 1));

test("gazelle territory produces a spaced, stable group independent of query order and focus point", () => {
  let sampled = 0;
  const herd = resolveGazelleHerd(within(.15, .15), SEED, GEN, () => { sampled++; return VALID; });
  assert.ok(herd);
  assert.ok(sampled <= 9 + 12 + 8*6, "one valid local group is resolved with bounded lookups");
  assert.equal(herd.territory, cell.id);
  assert.ok(herd.members.length >= 5 && herd.members.length <= 8);
  assert.equal(new Set(herd.members.map(m => m.code)).size, herd.members.length);
  assert.deepEqual(resolveGazelleHerd(within(.85, .85), SEED, GEN, () => VALID), herd);
  assert.notEqual(resolveGazelleHerd(point, "other-seed", GEN, () => VALID)?.code, herd.code);
  for (const [i, member] of herd.members.entries()) {
    assert.equal(member.position.elevation, 112);
    assert.ok(greatCircleDistance(member.position, herd.anchor) < 10);
    for (const other of herd.members.slice(i+1)) assert.ok(greatCircleDistance(member.position, other.position) >= 2.99);
  }
  const tick = (second: number) => tickAtLocalTime(3, second, herd.anchor.lon);
  const morning = Array.from({length: 8}, (_, i) => tick(7*3600 + i*60));
  const result = morning.map(t => herd.members.map(m => gazelleStateAt(m, t)));
  assert.ok(result.some(states => states.some(s => s.action === "graze")));
  assert.ok(herd.members.every(m => gazelleStateAt(m, tick(12*3600)).action === "rest"));
  assert.deepEqual([...morning].reverse().map(t => herd.members.map(m => gazelleStateAt(m, t))).reverse(), result);
  assert.throws(() => gazelleStateAt(herd.members[0], -1), RangeError);
});

test("wrong habitat, wet or reserved ground, and an overcrowded patch fail closed", () => {
  assert.ok(isGazelleHabitat(VALID));
  for (const fields of [{ terrain: "polar-ice" as const }, { freshwaterM: 400.01 }, { freshwaterM: Infinity },
    { outsideSettlement: false }, { dryNaturalGround: false }, { gradient: Math.tan(21*Math.PI/180) }]) {
    assert.equal(resolveGazelleHerd(point, SEED, GEN, () => ({...VALID, ...fields})), null);
  }
  let sampled = 0;
  assert.equal(resolveGazelleHerd(point, SEED, GEN, p => {
    sampled++;
    return {...VALID, dryNaturalGround: [.25,.50,.75].some(u => [.25,.50,.75].some(v =>
      greatCircleDistance(p, within(u, v)) < 4))};
  }), null);
  assert.ok(sampled <= 9 + 9*12);
  const village = villages.find(p => p.name === "Deep Sablewell")!;
  assert.equal(isGazelleHabitat(gazelleSiteAt(village.canonicalPosition)), false,
    "the real SEED settlement centre is not a wild gazelle site");
});

test("controlled herd takes exclusive short routes, grazes and returns without view updates", () => {
  const herd = resolveGazelleHerd(point, SEED, GEN, () => VALID)!;
  assert.ok(herd.members.every(m => m.forageWalk));
  const time = (second: number) => tickAtLocalTime(3, second, herd.anchor.lon);
  const member = herd.members[0];
  let start = 5*3600;
  while (start < 6*3600 && gazelleStateAt(member,time(start)).action !== "walk") start++;
  assert.ok(start < 6*3600,"find the fixed controlled route's outbound phase");
  const state = (elapsed: number) => gazelleStateAt(member,time(start+elapsed));
  assert.ok(greatCircleDistance(state(0).position,member.position) < 1e-7);
  assert.equal(state(1).action,"walk");
  assert.equal(state(4).action,"graze");
  const radius = greatCircleDistance(state(4).position,member.position);
  assert.ok(radius >= .55 && radius <= 1.501);
  assert.ok(greatCircleDistance(state(1).position,member.position) > .12);
  assert.equal(state(300).action,"walk");
  assert.equal((state(300).yaw+180)%360,state(0).yaw);
  assert.ok(greatCircleDistance(state(303).position,state(1).position) < 1e-7);
  assert.deepEqual(state(304).position,member.position);
  const fixed = state(2);
  state(500);
  assert.deepEqual(state(2),fixed);
  for (let s=0;s<900;s+=2) {
    const positions=herd.members.map(m=>gazelleStateAt(m,time(5*3600+s)).position);
    for (const [i,a] of positions.entries()) for (const b of positions.slice(i+1))
      assert.ok(greatCircleDistance(a,b)>=1.59);
  }
  for (const close of [9*3600,20*3600]) for (const m of herd.members) {
    assert.deepEqual(gazelleStateAt(m,time(close)).position,m.position);
    assert.ok(greatCircleDistance(gazelleStateAt(m,time(close-1)).position,m.position) <= .38);
  }
});

test("a blocked route holds the established herd instead of crossing wet ground or a step", () => {
  const herd = resolveGazelleHerd(point,SEED,GEN,()=>VALID)!;
  const onStandingSite = (p: typeof point) => [herd.anchor,...herd.members.map(m=>m.position)]
    .some(q=>greatCircleDistance(p,q)<.07);
  for (const blockage of [{dryNaturalGround:false},{elevation:115}] as const) {
    const blocked=resolveGazelleHerd(point,SEED,GEN,p=>({...VALID,...(onStandingSite(p)?{}:blockage),
      freshwaterM:greatCircleDistance(p,herd.anchor)<1?399:400}));
    // Allow the fixture to retain the actual initial members, never admit a route across the obstacle.
    assert.ok(blocked);
    assert.deepEqual(blocked.members.map(m=>m.code),herd.members.map(m=>m.code));
    assert.ok(blocked.members.every(m=>!m.forageWalk));
  }
});
