import test from "node:test";
import assert from "node:assert/strict";
import {
  advanceFocusRoute, metricCursorAt, metricRoutePosition, OBSERVED_RESIDENT_WALK_MPS, prepareMetricRoute,
  type FocusFootprint,
} from "../src/focus-locomotion.ts";

const p = (eastM: number, northM = 0) => ({ eastM, northM });
const area: FocusFootprint = { origin: p(60), angleRad: 0, halfWidthM: 32, halfDepthM: 3,
  entryBufferM: 8, exitBufferM: 18 }; // entry x=20; exit x=110
const path = prepareMetricRoute([p(0), p(150)]), initial = metricCursorAt(path, 0);
const pace = { nearMps: OBSERVED_RESIDENT_WALK_MPS, farMps: 24 };
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);
const distance = (c: typeof initial) => metricRoutePosition(path, c).distanceM;

test("coarse fast movement intersects the offscreen buffer instead of skipping it", () => {
  const step = advanceFocusRoute(path, initial, 10, pace, area);
  close(distance(step), 20 + pace.nearMps * (10 - 20 / 24));
  assert.ok(step.insideFocus);
});
test("one ten-second step gives same progress as 600 steps despite fractional edge", () => {
  let state = initial;
  for (let i = 0; i < 600; i++) state = advanceFocusRoute(path, state, 1 / 60, pace, area);
  close(distance(state), distance(advanceFocusRoute(path, initial, 10, pace, area)));
});
test("losing focus does not relocate or catch up; far pace starts from current distance", () => {
  const before = advanceFocusRoute(path, initial, 2, pace, area);
  assert.strictEqual(advanceFocusRoute(path, before, 0, pace), before);
  close(distance(advanceFocusRoute(path, before, 1, pace)), distance(before) + 24);
});
test("hysteresis prevents rate flicker near the outer edge; two actual crossings use partial time slices", () => {
  const startingNear = metricCursorAt(path, 105, true);
  const final = advanceFocusRoute(path, startingNear, 10, pace, area);
  close(distance(final), 134);
  assert.equal(final.insideFocus, false);
  const impatient = { nearMps: 20, farMps: 30 };
  close(distance(advanceFocusRoute(path, initial, 6, impatient, area)), 135);
});
test("corners stay on the route and arrival only occurs once the complete length is walked", () => {
  const corner = prepareMetricRoute([p(24), p(25), p(25), p(25, 1)]);
  const from = metricCursorAt(corner, 0);
  const middle = advanceFocusRoute(corner, from, 2.7, pace, area);
  const end = advanceFocusRoute(corner, middle, 100, pace, area);
  const bend = metricRoutePosition(corner, middle);
  assert.equal(bend.eastM, 25); close(bend.northM, .5); close(bend.distanceM, 1.5); assert.equal(bend.arrived, false);
  assert.deepEqual(metricRoutePosition(corner, end), { eastM: 25, northM: 1, distanceM: 2, arrived: true });
});
test("a boundary coincident with a corner does not consume an extra near step", () => {
  const corner = prepareMetricRoute([p(109), p(110), p(118)]);
  const from = metricCursorAt(corner, 0, true);
  const next = advanceFocusRoute(corner, from, 1 / pace.nearMps + .25, pace, area);
  close(next.segmentDistanceM, 6);
  assert.equal(next.segment, 1);
  assert.equal(next.insideFocus, false);
});
test("a footprint rotated with the camera still classifies ranges in physical metres", () => {
  const turned = { ...area, origin: p(0, 60), angleRad: Math.PI / 2 };
  const north = prepareMetricRoute([p(0), p(0, 150)]);
  const next = advanceFocusRoute(north, metricCursorAt(north, 0), 10, pace, turned);
  close(metricRoutePosition(north, next).distanceM, distance(advanceFocusRoute(path, initial, 10, pace, area)));
});
test("a mere tangent does not consume near time; animal gait can supply a distinct rate", () => {
  const tangent = prepareMetricRoute([p(17), p(21, 44 / 3)]);
  const smallArea = { ...area, halfDepthM: 3 };
  const tangentAt = advanceFocusRoute(tangent, metricCursorAt(tangent, 0), .2, pace, smallArea);
  close(metricRoutePosition(tangent, tangentAt).distanceM, 4.8);
  const animal = { nearMps: 2.4, farMps: 60 };
  close(distance(advanceFocusRoute(path, metricCursorAt(path, 40), 5, animal, area)), 52);
});
test("invalid cursors and inverted hysteresis are rejected", () => {
  assert.throws(() => metricCursorAt(path, 151), RangeError);
  assert.throws(() => advanceFocusRoute(path, initial, 1, pace, { ...area, exitBufferM: 1 }), RangeError);
  assert.throws(() => advanceFocusRoute(path, { ...initial, segmentDistanceM: 150 }, 1, pace, area), RangeError);
});
