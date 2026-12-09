import assert from "node:assert/strict";
import test from "node:test";

// Standalone world selection before any SEED-dependent modules are evaluated.
Object.assign(globalThis, { __ADVISOR_SEED__: "ADVISOR-0126-KERRAN" });

test("Kerran ordinary commute consumes its authorized route at the two real rates, with no reset", async () => {
  const { WORLD_SEED } = await import("../src/config.ts");
  const { villages } = await import("../src/geography.ts");
  const { tickAtLocalTime, TIME_SCALE } = await import("../src/clock.ts");
  const { residentAt } = await import("../src/simulation.ts");
  const { residentFocusRoute, trackResidentRoutineWalk, residentFocusFootprintForView } = await import("../src/resident-focus-route.ts");
  assert.equal(WORLD_SEED, "ADVISOR-0126-KERRAN");
  const place = villages[0], index = 1; // Source-verified garden→inn departure in the reference Kerran visit.
  const tick = tickAtLocalTime(2, 17 * 3600, place.canonicalPosition.lon);
  const leg = (() => {
    let found: Parameters<typeof residentFocusRoute>[1] | undefined;
    const routine = residentAt(place, index, tick, undefined, value => { found = value; });
    assert.equal(routine.activity, "commute");
    assert.equal(routine.grounded, true);
    assert.equal(routine.indoors, false);
    assert.ok(found);
    assert.equal(found.residentCode, routine.code);
    assert.equal(found.startTick, tick);
    assert.equal(found.lengthM, routine.travelDistanceM);
    assert.deepEqual(routine, residentAt(place, index, tick)); // Optional descriptor doesn't alter workers/snapshots.
    return found;
  })();
  const { CANONICAL_METRES_PER_SOURCE_UNIT: mpu } = await import("../src/planet.ts");
  const walk = residentFocusRoute(place, leg), start = walk.at(walk.start);
  assert.equal(start.grounded, true);
  assert.equal(start.arrived, false);
  const area = residentFocusFootprintForView(place, {
    x: start.x, z: start.z, yaw: .22, halfHeight: 10 / mpu, aspect: 780 / 520, cameraSideReach: 0,
  }, { entryBufferM: 18, exitBufferM: 24 });
  assert.ok(Math.hypot(area.origin.eastM - start.eastM, area.origin.northM - start.northM) < 1e-6);
  assert.ok(Math.abs(area.halfWidthM - 15) < 1e-6);
  const observed = walk.advance(walk.start, 10, area);
  assert.equal(observed.blocked, false);
  assert.equal(observed.position.arrived, false);
  assert.ok(Math.abs(observed.position.distanceM - 50 / 9) < 1e-6);
  const atHandoff = walk.advance(observed.cursor, 0);
  assert.deepEqual(atHandoff.position, observed.position);
  const unobserved = walk.advance(observed.cursor, 1);
  assert.equal(unobserved.blocked, false);
  assert.ok(Math.abs(unobserved.position.distanceM - observed.position.distanceM - TIME_SCALE) < 1e-6);
  // A catch-up inferred from the fantasy schedule would be >200m ahead here.
  const legacy = residentAt(place, index, tick + 10 * TIME_SCALE);
  assert.ok((legacy.travelProgress ?? 0) * leg.lengthM > 200);
  assert.equal(unobserved.position.arrived, false);

  // The session ledger carries the real slowed position when the fast analytic
  // routine advances. Focus changes and offered schedules do not reset its feet.
  const tracked = trackResidentRoutineWalk(place, leg, tick);
  const laterTick = tick + 10 * TIME_SCALE;
  const near = tracked.advanceTo(laterTick, area);
  assert.deepEqual(near.position, observed.position);
  assert.equal(tracked.replaceLeg({ ...leg, startTick: laterTick, distanceM: 0 }), false);
  assert.deepEqual(tracked.advanceTo(laterTick).position, near.position);
  const far = tracked.advanceTo(laterTick + TIME_SCALE);
  assert.deepEqual(far.position, unobserved.position);
  assert.throws(() => tracked.advanceTo(tick), RangeError);
  const beforeReplan = tracked.read();
  const remaining = leg.lengthM - beforeReplan.position.distanceM;
  const tail = [{ eastM: beforeReplan.position.eastM, northM: beforeReplan.position.northM },
    ...leg.path.slice(beforeReplan.cursor.segment + 1)];
  assert.equal(tracked.replaceLeg({ ...leg, startTick: beforeReplan.tick, path: tail,
    distanceM: 0, lengthM: remaining, durationFantasySeconds: Math.max(60, remaining) }), true);
  const resumed = tracked.read();
  assert.equal(resumed.position.x, beforeReplan.position.x);
  assert.equal(resumed.position.z, beforeReplan.position.z);
  assert.equal(resumed.position.arrived, false);
  assert.equal(resumed.tick, beforeReplan.tick);
});
