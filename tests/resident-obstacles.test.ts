import test from "node:test";
import assert from "node:assert/strict";
import { indexResidentObstacles, type ResidentObstacle } from "../src/resident-obstacles.ts";

const p = (eastM: number, northM: number) => ({ eastM, northM });
const obstacle = (
  id: string, a: ReturnType<typeof p>, b = a, radiusM = 0.25,
  activeFrom = 10, activeUntil?: number,
): ResidentObstacle => ({ id, footprint: { a, b, radiusM }, activeFrom, activeUntil });

test("a swept walk detects a thin log between safe endpoint positions, in either direction", () => {
  const from = p(-5, 0), to = p(5, 0);
  const index = indexResidentObstacles([obstacle("log", p(0, -2), p(0, 2), 0.1)]);
  assert.deepEqual(index.blockingIds(from, from, 10, 0.3), []);
  assert.deepEqual(index.blockingIds(to, to, 10, 0.3), []);
  assert.deepEqual(index.blockingIds(from, to, 10, 0.3), ["log"]);
  assert.deepEqual(index.blockingIds(to, from, 10, 0.3), ["log"]);
});

test("walker clearance detects exact contact but not a near miss or a disjoint collinear log", () => {
  const index = indexResidentObstacles([
    obstacle("touch", p(2, 0.75), undefined, 0.25),
    obstacle("near-miss", p(2, 0.751), undefined, 0.25),
    obstacle("collinear-but-distant", p(6, 0), p(7, 0)),
  ]);
  assert.deepEqual(index.blockingIds(p(0, 0), p(4, 0), 10, 0.5), ["touch"]);
});

test("activation and removal are keyed only to fantasy time; far objects are not hits", () => {
  const index = indexResidentObstacles([
    obstacle("cart", p(8, 0), undefined, 0.125, 40, 45),
    obstacle("distant", p(8, 500)),
  ]);
  const query = (tick: number) => index.blockingIds(p(7, 0), p(9, 0), tick, 0);
  assert.deepEqual(query(39), []);
  assert.deepEqual(query(40), ["cart"]);
  assert.deepEqual(query(44), ["cart"]);
  assert.deepEqual(query(45), []);
});

test("a long footprint is deduplicated across cells and IDs are stable under reversed input order", () => {
  const facts = [obstacle("z-log", p(-20, 0), p(20, 0)), obstacle("a-rock", p(8, 0))];
  for (const ordered of [facts, [...facts].reverse()]) {
    assert.deepEqual(indexResidentObstacles(ordered).blockingIds(p(-24, 0), p(24, 0), 10, 0.5),
      ["a-rock", "z-log"]);
  }
});

test("mutating input objects does not move accepted facts inside an existing snapshot", () => {
  const point = p(1, 0);
  const index = indexResidentObstacles([obstacle("crate", point)]);
  point.eastM = 100;
  assert.deepEqual(index.blockingIds(p(0, 0), p(2, 0), 10, 0), ["crate"]);
});

test("invalid inputs and oversize queries are rejected rather than reported as clear", () => {
  const fact = obstacle("duplicate", p(1, 0));
  assert.throws(() => indexResidentObstacles([fact, fact]), RangeError);
  assert.throws(() => indexResidentObstacles([obstacle("reversed", p(1, 0), undefined, 0.2, 40, 39)]), RangeError);
  const index = indexResidentObstacles([fact]);
  assert.throws(() => index.blockingIds(p(0, 0), p(1, 0), 10.5, 0), RangeError);
  assert.throws(() => index.blockingIds(p(0, 0), p(NaN, 0), 10, 0), RangeError);
  assert.throws(() => index.blockingIds(p(0, 0), p(10000, 10000), 10, 0), RangeError);
});

test("the first contact is nearest in travel order, not first by ID, and stops on the clear side", () => {
  const facts = [obstacle("a-far", p(8, 0)), obstacle("z-near", p(3, 0))];
  const index = indexResidentObstacles(facts);
  const from = p(0, 0), to = p(10, 0);
  const hit = index.firstContact(from, to, 10, 0.25);
  assert.ok(hit?.lastClear);
  assert.equal(hit.obstacleId, "z-near");
  assert.ok(Math.abs(hit.contactFraction - 0.25) < 1e-8);
  assert.ok(hit.lastClear.eastM < 2.5 && hit.lastClear.eastM > 2.499999);
  assert.deepEqual(index.blockingIds(from, hit.lastClear, 10, 0.25), []);
  assert.equal(index.firstContact(to, from, 10, 0.25)?.obstacleId, "a-far");
});

test("overlapping the starting point returns no invented clear point and ties use stable IDs", () => {
  const facts = [obstacle("z-log", p(0, 0)), obstacle("a-log", p(0, 0))];
  for (const ordered of [facts, [...facts].reverse()]) {
    const index = indexResidentObstacles(ordered);
    assert.deepEqual(index.firstContact(p(0, 0), p(2, 0), 10, 0), {
      obstacleId: "a-log", contactFraction: 0, lastClear: null, lastClearFraction: null,
    });
    assert.equal(index.firstContact(p(-2, 0), p(2, 0), 10, 0)?.obstacleId, "a-log");
  }
});

test("a bent walk window ignores shortcut collisions and stops on the correct path leg", () => {
  const path = [p(0, 0), p(0, 5), p(5, 5)];
  const chordOnly = obstacle("chord-only", p(2.5, 2.5));
  const index = indexResidentObstacles([chordOnly]);
  assert.equal(index.firstContact(path[0], path[2], 10, 0)?.obstacleId, "chord-only");
  assert.equal(index.firstContactOnPath(path, 10, 0), null);
  const onSecondLeg = obstacle("second-leg", p(3, 5));
  const second = indexResidentObstacles([chordOnly, onSecondLeg]).firstContactOnPath(path, 10, 0);
  assert.equal(second?.legIndex, 1);
  assert.equal(second?.obstacleId, "second-leg");
  assert.equal(second?.lastClear?.northM, 5);
});
