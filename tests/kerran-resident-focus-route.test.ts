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
  const restoredHold = trackResidentRoutineWalk(place,leg,tick);
  assert.ok(restoredHold.replayTo(laterTick,near.cursor));
  const held = restoredHold.read();
  assert.equal(restoredHold.replayHeldTo(laterTick+TIME_SCALE,{...held.cursor,segmentDistanceM:held.cursor.segmentDistanceM+0.001}),false);
  assert.deepEqual(restoredHold.read(),held);
  assert.equal(restoredHold.replayHeldTo(laterTick+TIME_SCALE,held.cursor),true);
  assert.deepEqual(restoredHold.read().position,held.position);
  assert.equal(restoredHold.read().tick,laterTick+TIME_SCALE);
  const far = tracked.advanceTo(laterTick + TIME_SCALE);
  assert.deepEqual(far.position, unobserved.position);
  assert.throws(() => tracked.advanceTo(tick), RangeError);
  const beforeReplan = tracked.read();
  const remaining = leg.lengthM - beforeReplan.position.distanceM;
  const tail = [{ eastM: beforeReplan.position.eastM, northM: beforeReplan.position.northM },
    ...leg.path.slice(beforeReplan.cursor.segment + 1)];
  const remainingPath=tracked.remainingPath();
  assert.deepEqual(remainingPath[0],tail[0]);assert.deepEqual(remainingPath.at(-1),leg.path.at(-1));
  assert.ok(Math.abs(remainingPath.slice(1).reduce((m,p,i)=>m+Math.hypot(p.eastM-remainingPath[i].eastM,p.northM-remainingPath[i].northM),0)-remaining)<1e-6);
  assert.deepEqual(tracked.read(),beforeReplan); // read-only event dependency, never changes feet or tick.
  assert.equal(tracked.replaceLeg({ ...leg, startTick: beforeReplan.tick, path: tail,
    distanceM: 0, lengthM: remaining, durationFantasySeconds: Math.max(60, remaining) }), true);
  const resumed = tracked.read();
  assert.equal(resumed.position.x, beforeReplan.position.x);
  assert.equal(resumed.position.z, beforeReplan.position.z);
  assert.equal(resumed.position.arrived, false);
  assert.equal(resumed.tick, beforeReplan.tick);
  assert.deepEqual(tracked.remainingPath()[0],tail[0]);
  assert.deepEqual(tracked.remainingPath().at(-1),tail.at(-1));
});

test("Kerran Simulation carries unselected resident feet across worker lag, missing snapshots and focus loss", async () => {
  const { WORLD_SEED } = await import("../src/config.ts");
  const { villages } = await import("../src/geography.ts");
  const { tickAtLocalTime, TIME_SCALE } = await import("../src/clock.ts");
  const { LazySimulation, residentAt, offsetForSource } = await import("../src/simulation.ts");
  const { CANONICAL_METRES_PER_SOURCE_UNIT: mpu } = await import("../src/planet.ts");
  assert.equal(WORLD_SEED, "ADVISOR-0126-KERRAN");
  const place = villages[0], index = 1;
  const startTick = tickAtLocalTime(2, 17 * 3600, place.canonicalPosition.lon);
  const baseline = residentAt(place, index, startTick), { code } = baseline;
  const camera = { x: baseline.x, z: baseline.z, yaw: .22,
    halfHeight: 10 / mpu, aspect: 1.5, entryBufferM: 18, exitBufferM: 24 };
  const localQuery = { x: camera.x, z: camera.z, radius: 120 / mpu, limit: 4 };
  const scene = new LazySimulation();
  scene.stepResidentFocus(startTick, camera, ["invalid/RESIDENT/1234", code, code]);
  assert.equal(scene.residentFocusWalkCount, 1);
  const nearTick = startTick + 10 * TIME_SCALE;
  scene.stepResidentFocus(nearTick, camera);
  const slow = scene.projectedResidentByCode(code)!;
  assert.equal(slow.activity, "commute");
  assert.equal(slow.indoors, false);
  assert.ok(Math.abs(slow.travelProgress! * slow.travelDistanceM! - 50 / 9) < 1e-6);
  assert.equal(slow.walkAhead, undefined, "no stale 24x renderer window");
  assert.notDeepEqual(slow.position, residentAt(place, index, nearTick).position);
  assert.deepEqual(scene.projectResidentView([baseline], startTick, localQuery), [slow]);
  assert.deepEqual(scene.projectResidentView([], startTick, localQuery), [slow], "a delayed route missing from worker results remains actual");
  assert.deepEqual(scene.projectResidentView([], startTick, { ...localQuery, limit: 0 }), []);
  // A progressive worker can already have drawn more identities than one
  // batch. Tracking a single real walker must not trim unrelated street actors.
  const crowd = Array.from({ length: 12 }, (_, i) => ({ ...baseline, code: `query-fixture-${i}` }));
  assert.equal(scene.projectResidentView(crowd, startTick, localQuery).length, 12);
  assert.deepEqual(scene.projectResidentView([baseline], startTick, { ...localQuery, x: camera.x + 1000 / mpu }), []);
  scene.stepResidentFocus(nearTick, undefined);
  assert.deepEqual(scene.projectedResidentByCode(code)!.position, slow.position);
  scene.stepResidentFocus(nearTick + TIME_SCALE, camera, [code]);
  const far = scene.projectedResidentByCode(code)!;
  assert.ok(Math.abs(far.travelProgress! * far.travelDistanceM! - (50 / 9 + TIME_SCALE)) < 1e-6);
  const toOffset = (p: typeof slow) => offsetForSource(place, p.x, p.z);
  const a = toOffset(slow), b = toOffset(far);
  assert.ok(Math.hypot(a.eastM - b.eastM, a.northM - b.northM) <= TIME_SCALE + 1e-6);
  scene.stepResidentFocus(nearTick + TIME_SCALE, undefined);
  assert.deepEqual(scene.projectedResidentByCode(code)!.position, far.position);
  assert.throws(() => scene.stepResidentFocus(startTick, camera), RangeError);
  scene.stepResidentFocus(nearTick + 15 * TIME_SCALE, undefined);
  const arrived = scene.projectedResidentByCode(code)!;
  assert.notEqual(arrived.activity, "commute");
  assert.equal(scene.residentFocusWalkCount, 0, "release only after genuine convergence");
  assert.deepEqual(arrived, residentAt(place, index, scene.tick));
});

test("Kerran due breakfast does not put a delayed guard inside before reaching the home entrance", async () => {
  const { WORLD_SEED } = await import("../src/config.ts");
  const { villages } = await import("../src/geography.ts");
  const { tickAtLocalTime, TIME_SCALE } = await import("../src/clock.ts");
  const { LazySimulation, residentAt } = await import("../src/simulation.ts");
  const { CANONICAL_METRES_PER_SOURCE_UNIT: mpu } = await import("../src/planet.ts");
  assert.equal(WORLD_SEED, "ADVISOR-0126-KERRAN");
  const place = villages[0], index = 7, lon = place.canonicalPosition.lon;
  const departure = tickAtLocalTime(2, 6 * 3600, lon);
  const breakfast = tickAtLocalTime(2, 6 * 3600 + 25 * 60, lon);
  const baseline = residentAt(place, index, departure), { code } = baseline;
  assert.equal(baseline.activity, "commute");
  assert.equal(residentAt(place, index, breakfast).activity, "breakfast");
  assert.equal(residentAt(place, index, breakfast).indoors, true);
  const camera = { x: baseline.x, z: baseline.z, yaw: 0,
    halfHeight: 45 / mpu, aspect: 1.5, entryBufferM: 18, exitBufferM: 24 };
  const scene = new LazySimulation();
  scene.stepResidentFocus(departure, camera, [code]);
  // Regular fantasy-time samples; no arrival based on a deadline or snapshot.
  for (let tick = departure + TIME_SCALE; tick < breakfast; tick += TIME_SCALE)
    scene.stepResidentFocus(tick, camera);
  scene.stepResidentFocus(breakfast, camera);
  const delayed = scene.projectedResidentByCode(code)!;
  assert.equal(delayed.grounded, true);
  assert.equal(delayed.indoors, false);
  assert.equal(delayed.activity, "commute");
  assert.ok(Math.abs(delayed.travelProgress! * delayed.travelDistanceM! - 625 / 18) < 1e-6);
  assert.equal(await scene.tryBeginSelfDirectedSiteVisit(code, { from: "", to: "", edgeCodes: [] }), null);
  assert.deepEqual(await scene.considerAdvisorSiteVisit(code), {
    started: false, message: "The resident is still walking to their current destination.",
  }, "the player is told what the actual resident is doing, not the already-indoors schedule");
  assert.equal(scene.preparedSiteVisitFor(code), undefined);
  scene.stepResidentFocus(breakfast, undefined);
  assert.deepEqual(scene.projectedResidentByCode(code)!.position, delayed.position);
  scene.stepResidentFocus(breakfast + 15 * TIME_SCALE, undefined);
  const home = scene.projectedResidentByCode(code)!;
  assert.equal(home.indoors, true);
  assert.equal(home.activity, "breakfast");
  assert.equal(scene.residentFocusWalkCount, 0);
});

test("Kerran long tick interval replans at the due routine boundary, not at the next frame", async () => {
  const { WORLD_SEED } = await import("../src/config.ts");
  const { villages } = await import("../src/geography.ts");
  const { tickAtLocalTime, TIME_SCALE } = await import("../src/clock.ts");
  const { LazySimulation, residentAt, offsetForSource } = await import("../src/simulation.ts");
  const { CANONICAL_METRES_PER_SOURCE_UNIT: mpu } = await import("../src/planet.ts");
  assert.equal(WORLD_SEED, "ADVISOR-0126-KERRAN");
  const place = villages[0], lon = place.canonicalPosition.lon;
  const { createCampaign } = await import("../src/campaign.ts");
  const campaign = createCampaign(Date.UTC(2026, 11, 9, 12));
  const departure = tickAtLocalTime(2, 39420, lon), change = tickAtLocalTime(2, 45000, lon);
  const initial = residentAt(place, 54, departure), { code } = initial;
  const area = { x: initial.x, z: initial.z, yaw: 0, halfHeight: 220 / mpu, aspect: 1.5, entryBufferM: 18, exitBufferM: 24 };
  const precise = new LazySimulation(), coarse = new LazySimulation();
  for (const s of [precise, coarse]) s.stepResidentFocus(departure, area, [code]);
  precise.stepResidentFocus(change - TIME_SCALE, area);
  const before = precise.projectedResidentByCode(code)!;
  assert.equal(before.activity, "commute");
  assert.equal(before.indoors, false);
  precise.stepResidentFocus(change, area);
  const atChange = precise.projectedResidentByCode(code)!;
  assert.equal(atChange.activity, "commute");
  assert.equal(atChange.indoors, false);
  assert.match(atChange.route, /RESIDENCE\/54\/ENTRANCE$/);
  assert.ok(atChange.travelProgress! < .000001, "new route starts at the actual feet when lunch becomes due");
  const a = offsetForSource(place, before.x, before.z), b = offsetForSource(place, atChange.x, atChange.z);
  assert.ok(Math.hypot(a.eastM - b.eastM, a.northM - b.northM) <= 0.556,
    "that change spent only the elapsed second and did not jump home");
  precise.stepResidentFocus(change + TIME_SCALE, area);
  coarse.stepResidentFocus(change + TIME_SCALE, area);
  const reference = precise.projectedResidentByCode(code)!, fromCoarse = coarse.projectedResidentByCode(code)!;
  assert.equal(fromCoarse.route, reference.route);
  assert.equal(fromCoarse.indoors, false);
  assert.ok(Math.abs(fromCoarse.travelProgress! - reference.travelProgress!) < 1e-9);
  const c = offsetForSource(place, fromCoarse.x, fromCoarse.z), d = offsetForSource(place, reference.x, reference.z);
  assert.ok(Math.hypot(c.eastM - d.eastM, c.northM - d.northM) < .00001,
    "a long sample and a step exactly at the routine boundary reach the same lawful point");

  const saved = change + TIME_SCALE;
  const receipt = JSON.parse(JSON.stringify(precise.residentFocusCheckpoint(campaign)));
  assert.equal(receipt.walks[0].replans.length, 1);
  const replan = receipt.walks[0].replans[0];
  assert.equal(replan.tick, change, "record the switch from the actual feet at lunchtime");
  assert.deepEqual(Object.keys(replan.from).sort(), ["segment", "segmentDistanceM"]);
  const reopened = new LazySimulation();
  assert.equal(reopened.restoreResidentFocusCheckpoint(campaign, receipt, saved), true);
  assert.deepEqual(reopened.projectedResidentByCode(code), reference);
  assert.deepEqual(reopened.residentFocusCheckpoint(campaign), receipt, "a subsequent save preserves the verified history");
  precise.stepResidentFocus(saved, undefined);
  precise.stepResidentFocus(saved + TIME_SCALE, undefined);
  const reopenedLater = new LazySimulation();
  assert.equal(reopenedLater.restoreResidentFocusCheckpoint(campaign, receipt, saved + TIME_SCALE), true);
  assert.deepEqual(reopenedLater.projectedResidentByCode(code), precise.projectedResidentByCode(code));
  assert.equal(reopenedLater.projectedResidentByCode(code)!.indoors, false);

  for (const replans of [
    [],
    [{ ...replan, tick: replan.tick - TIME_SCALE }],
    [{ ...replan, routeStamp: replan.routeStamp ^ 1 }],
    [{ ...replan, from: { ...replan.from, segmentDistanceM: -1 } }],
    [replan, replan],
  ]) {
    const candidate = new LazySimulation();
    assert.equal(candidate.restoreResidentFocusCheckpoint(campaign,
      { ...receipt, walks: [{ ...receipt.walks[0], replans }] }, saved), false);
    assert.equal(candidate.tick, 0);
    assert.equal(candidate.residentFocusWalkCount, 0);
  }
});

test("Kerran same-leg campaign receipt restores actual feet and advances closed time at the distant rate", async () => {
  const { WORLD_SEED } = await import("../src/config.ts");
  const { createCampaign } = await import("../src/campaign.ts");
  const { villages } = await import("../src/geography.ts");
  const { tickAtLocalTime, TIME_SCALE } = await import("../src/clock.ts");
  const { LazySimulation, residentAt } = await import("../src/simulation.ts");
  const { CANONICAL_METRES_PER_SOURCE_UNIT: mpu } = await import("../src/planet.ts");
  assert.equal(WORLD_SEED, "ADVISOR-0126-KERRAN");
  const campaign = createCampaign(Date.UTC(2026, 11, 9, 12));
  const place = villages[0], index = 1;
  const start = tickAtLocalTime(2, 17 * 3600, place.canonicalPosition.lon);
  const baseline = residentAt(place, index, start), { code } = baseline;
  const camera = { x: baseline.x, z: baseline.z, yaw: .22,
    halfHeight: 10 / mpu, aspect: 1.5, entryBufferM: 18, exitBufferM: 24 };
  const run = new LazySimulation();
  run.stepResidentFocus(start, camera, [code]);
  const saved = start + 10 * TIME_SCALE;
  run.stepResidentFocus(saved, camera);
  const receipt = JSON.parse(JSON.stringify(run.residentFocusCheckpoint(campaign)));
  assert.equal(receipt.walks.length, 1);
  assert.deepEqual(Object.keys(receipt.walks[0]).sort(), ["code", "cursor", "replans", "routeStamp", "tick"]);
  const justOpened = new LazySimulation();
  assert.equal(justOpened.restoreResidentFocusCheckpoint(campaign, receipt, saved), true);
  assert.deepEqual(justOpened.projectedResidentByCode(code), run.projectedResidentByCode(code));
  assert.equal(justOpened.carriesResidentFocusWalk(code), true);
  const later = saved + TIME_SCALE;
  run.stepResidentFocus(saved, undefined);
  run.stepResidentFocus(later, undefined);
  const reopened = new LazySimulation();
  assert.equal(reopened.restoreResidentFocusCheckpoint(campaign, receipt, later), true);
  assert.deepEqual(reopened.projectedResidentByCode(code), run.projectedResidentByCode(code));
  assert.notDeepEqual(reopened.projectedResidentByCode(code)!.position, residentAt(place, index, later).position);
  assert.ok(Math.abs(reopened.projectedResidentByCode(code)!.travelProgress! *
    reopened.projectedResidentByCode(code)!.travelDistanceM! - (50 / 9 + TIME_SCALE)) < 1e-6);
  const afterArrival = saved + 15 * TIME_SCALE;
  const converged = new LazySimulation();
  run.stepResidentFocus(afterArrival, undefined);
  assert.equal(converged.restoreResidentFocusCheckpoint(campaign, receipt, afterArrival), true);
  assert.equal(converged.residentFocusWalkCount, 0);
  assert.deepEqual(converged.projectedResidentByCode(code), run.projectedResidentByCode(code));

  // Verify precedence at the two independent-save boundary. A minimal
  // journal port stands for an ALREADY revalidated event; this test does not
  // claim that Kerran offers a lawful macro bridge journey at this location.
  const withRestoredJournal = (decidedTick: number) => {
    const reopened = new LazySimulation();
    Object.assign(reopened, { siteVisitJournal: {
      eventFor: (subject: string) => subject === code ? { decidedTick } : undefined,
    } });
    return reopened;
  };
  const afterAccepted = withRestoredJournal(saved);
  assert.equal(afterAccepted.restoreResidentFocusCheckpoint(campaign, receipt, later), true);
  assert.equal(afterAccepted.carriesResidentFocusWalk(code), false, "a committed journey wins over the preceding walk");
  assert.equal(withRestoredJournal(saved - 1).restoreResidentFocusCheckpoint(campaign, receipt, later), false,
    "a later routine receipt contradicts a journey already accepted before it");

  for (const [record, data] of [
    [createCampaign(campaign.createdAtMs + 1), receipt],
    [{ ...campaign, seed: "ADVISOR-0126-ELSEWHERE" }, receipt],
    [campaign, { ...receipt, tick: afterArrival + 1 }],
    [campaign, { ...receipt, foundation: "unknown-foundation" }],
    [campaign, { ...receipt, walks: [receipt.walks[0], receipt.walks[0]] }],
    [campaign, { ...receipt, walks: [receipt.walks[0], { ...receipt.walks[0], code: "no-such-place/RESIDENT/1" }] }],
    [campaign, { ...receipt, walks: [{ ...receipt.walks[0], routeStamp: 0 }] }],
    [campaign, { ...receipt, walks: [{ ...receipt.walks[0], cursor: { segment: 0, segmentDistanceM: -1 } }] }],
    [campaign, { ...receipt, walks: [{ ...receipt.walks[0], cursor: { segment: 99999, segmentDistanceM: 0 } }] }],
  ] as const) {
    const candidate = new LazySimulation();
    assert.equal(candidate.restoreResidentFocusCheckpoint(record, data, afterArrival), false);
    assert.equal(candidate.tick, 0);
    assert.equal(candidate.residentFocusWalkCount, 0, "validation cannot partially publish a good earlier row");
  }
});
