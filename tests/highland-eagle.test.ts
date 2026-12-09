import assert from "node:assert/strict";
import { test } from "node:test";
import { localDayIndex, tickAtLocalTime } from "../src/clock.ts";
import { positionToEnu } from "../src/planet.ts";
import { eagleFlightPhase, eagleSoaringStart, highlandEagleAt, resolveHighlandEagle, type EagleAirspace, type EagleCliff } from "../src/highland-eagle.ts";

const cliff: EagleCliff = { id: "fixture/ridge/a", terrain: "cliff", ledgeId: "fixture/support",
  contact: { lon: .2, lat: .37, elevation: 317 }, insideSettlement: false, openBearing: 0 };
const air: EagleAirspace = { cliffId: cliff.id, origin: cliff.contact,
  coverage: { min: { east: -4, north: -4, up: -5 }, max: { east: 55, north: 75, up: 34 } },
  obstacles: [{ ledgeId: cliff.ledgeId, min: { east: -2, north: -1, up: -18 }, max: { east: 2, north: 1, up: 0 } }] };
const resolve = (c: EagleCliff, a: EagleAirspace | null, seed = "ADVISOR-0126-ALDERWICK") =>
  resolveHighlandEagle(c, a, seed, "v5");

test("the fixed cliff supports one SEED-bound eagle; unsuitable habitat or unverified rock does not", () => {
  const eagle = resolve(cliff, air);
  assert.ok(eagle);
  assert.deepEqual(resolve({ ...cliff }, { ...air }), eagle);
  assert.notEqual(resolve(cliff, air, "different-seed")?.code, eagle.code);
  assert.equal(resolve({ ...cliff, terrain: "grassland" }, air), null);
  assert.equal(resolve({ ...cliff, insideSettlement: true }, air), null);
  assert.equal(resolve(cliff, null), null);
  assert.equal(resolve(cliff, { ...air, origin: { ...air.origin, elevation: 318 } }), null);
  assert.equal(resolve(cliff, { ...air, obstacles: [] }), null);
  const support = air.obstacles[0];
  assert.equal(resolve(cliff, { ...air, obstacles: [{ ...support, max: { ...support.max, up: .06 } }] }), null);
  assert.equal(resolve(cliff, { ...air, obstacles: [support, support] }), null);
});

test("continuous clearance rejects a narrow obstacle outside the crow envelope and partial airspace", () => {
  // Centreline to the right-hand obstacle remains > 0.60 m away;
  // a full-span eagle intersects it between the takeoff and soaring knots.
  const obstacle = { min: { east: .94, north: 20.1, up: 12 }, max: { east: .98, north: 20.2, up: 15 } };
  assert.ok(resolve(cliff, { ...air, obstacles: [...air.obstacles, {
    min: { ...obstacle.min, east: 1.40 }, max: { ...obstacle.max, east: 1.44 },
  }] }));
  assert.equal(resolve(cliff, { ...air, obstacles: [...air.obstacles, obstacle] }), null);
  assert.equal(resolve(cliff, { ...air, coverage: {
    ...air.coverage, max: { ...air.coverage.max, north: 68.4 },
  } }), null);
});

test("guarded departure, soar, approach and return are order-independent at fixed Fantasy ticks", () => {
  const e = resolve(cliff, air)!;
  const day = 3;
  const start = eagleSoaringStart(e, localDayIndex(tickAtLocalTime(day, 12 * 3600, cliff.contact.lon), cliff.contact.lon));
  const ticks = [-1, 0, 16, 47, 48, 149].map(n => tickAtLocalTime(day, start + n, cliff.contact.lon));
  const walk = ticks.map(t => highlandEagleAt(e, t));
  assert.deepEqual(walk.map(q => q.action), ["perch", "takeoff", "soar", "land", "perch", "perch"]);
  assert.deepEqual(walk[0], walk[4]);
  assert.ok(walk[2].position.elevation > cliff.contact.elevation + 20);
  assert.ok(walk[3].position.elevation < cliff.contact.elevation + 6);
  const reloaded = resolve(cliff, air)!;
  for (const i of [4, 5, 2, 0, 3, 1]) assert.deepEqual(highlandEagleAt(reloaded, ticks[i]), walk[i]);
  assert.equal(highlandEagleAt(e, tickAtLocalTime(day, 18 * 3600, cliff.contact.lon)).action, "perch");
});

test("a controlled stagger that cannot finish its last loop by dusk stays perched", () => {
  const dusk = 17 * 3600, morning = 8 * 3600;
  // Synthetic schedule offsets, not a search over world IDs, seeds or game times.
  assert.equal(eagleFlightPhase(dusk - 30, morning + 120), null);
  assert.equal(eagleFlightPhase(dusk - 1, morning + 120), null);
  assert.equal(eagleFlightPhase(dusk - 48, morning + 102), 0);
  assert.equal(eagleFlightPhase(dusk - 1, morning + 102), 47);
  assert.equal(eagleFlightPhase(dusk, morning + 102), null);
});

test("distance-paced flight stays in the original sweep and brakes across eight steps", () => {
  const e = resolve(cliff, air)!;
  const day = 3;
  const start = eagleSoaringStart(e, localDayIndex(tickAtLocalTime(day, 12 * 3600, cliff.contact.lon), cliff.contact.lon));
  const states = Array.from({ length: 49 }, (_, t) =>
    highlandEagleAt(e, tickAtLocalTime(day, start + t, cliff.contact.lon)));
  const points = states.map(s => positionToEnu(s.position, cliff.contact));
  type Point = typeof points[number];
  const minus = (a: Point, b: Point) => ({ east: a.east - b.east, north: a.north - b.north, up: a.up - b.up });
  const dot = (a: Point, b: Point) => a.east * b.east + a.north * b.north + a.up * b.up;
  const length = (a: Point) => Math.hypot(a.east, a.north, a.up);
  for (const p of points) {
    assert.ok(e.route.slice(1).some((b, i) => {
      const v = minus(b, e.route[i]), delta = minus(p, e.route[i]);
      const t = Math.max(0, Math.min(1, dot(v, delta) / dot(v, v)));
      return length(minus(delta, { east: t * v.east, north: t * v.north, up: t * v.up })) < .001;
    }), "Each tick must remain on a certified segment");
  }
  const steps = points.slice(1).map((p, i) => length(minus(p, points[i])));
  const cruise = steps.slice(6, 40);
  const ratio = Math.max(...cruise) / Math.min(...cruise);
  assert.ok(ratio < 1.15, `Cruise step ratio: ${ratio}`);
  assert.deepEqual(states.slice(40, 48).map(s => s.action), Array(8).fill("land"));
  assert.deepEqual(states[48].position, cliff.contact);
  assert.equal(states[48].ledgeId, cliff.ledgeId);
  const approach = steps.slice(40);
  assert.ok(approach.every((step, i) => i === 0 || step < approach[i - 1]));
  assert.ok(approach[7] < .30 && points[47].up < .15);
  console.log(`Eagle fixed-loop metrics: cruise ratio ${ratio.toFixed(4)}, final 3 heights ${points.slice(45, 48).map(p => p.up.toFixed(3)).join(", ")} m, last step ${approach[7].toFixed(3)} m`);
});
