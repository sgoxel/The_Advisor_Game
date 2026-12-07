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
  assert.ok(sampled <= 21, "one valid local group is resolved with bounded lookups");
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
