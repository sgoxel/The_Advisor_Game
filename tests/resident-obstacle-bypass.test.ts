import assert from "node:assert/strict";
import test from "node:test";
import { indexResidentObstacles } from "../src/resident-obstacles.ts";
import { planResidentObstacleBypass } from "../src/resident-obstacle-bypass.ts";

const p = (eastM: number, northM: number) => ({ eastM, northM });
const log = { id: "fallen-log", footprint: { a: p(5, -1), b: p(5, 1), radiusM: .25 }, activeFrom: 10, activeUntil: 30 };
const start = p(4.4, 0), rejoin = p(8, 0), clearanceM = .3;
const overlay = indexResidentObstacles([log]);

test("same-road bypass keeps exact endpoints and tests only the selected safe local legs", () => {
  const checked: unknown[] = [];
  const detour = planResidentObstacleBypass(start, rejoin, log, overlay, 12, clearanceM,
    (a, b) => { checked.push([a, b]); return true; });
  assert.ok(detour);
  assert.deepEqual(detour.points[0], start);
  assert.deepEqual(detour.points.at(-1), rejoin);
  assert.equal(detour.side, "left", "equal-length solutions tie left deterministically");
  assert.equal(checked.length, 3, "no repeated legality scans of the accepted road");
  assert.ok(detour.lengthM > rejoin.eastM - start.eastM);
  for (let i = 1; i < detour.points.length; i++)
    assert.deepEqual(overlay.blockingIds(detour.points[i - 1], detour.points[i], 12, clearanceM), []);
});

test("left bank refusal selects right; both banks refused produce no fabricated bypass", () => {
  const dryRight = (a: ReturnType<typeof p>, b: ReturnType<typeof p>) => a.northM <= 0 && b.northM <= 0;
  assert.equal(planResidentObstacleBypass(start, rejoin, log, overlay, 12, clearanceM, dryRight)?.side, "right");
  assert.equal(planResidentObstacleBypass(start, rejoin, log, overlay, 12, clearanceM, () => false), null);
});

test("a second obstruction on the bypass counts; an inactive log or unsafe rejoin cannot reroute", () => {
  const stone = { ...log, id: "stone", footprint: { a: p(6, 1.8), b: p(6, 1.8), radiusM: .25 } };
  const indexed = indexResidentObstacles([stone, log]);
  assert.equal(planResidentObstacleBypass(start, rejoin, log, indexed, 12, clearanceM, () => true)?.side, "right");
  assert.equal(planResidentObstacleBypass(start, p(5.3, 0), log, indexed, 12, clearanceM, () => true), null);
  assert.equal(planResidentObstacleBypass(start, rejoin, log, indexed, 30, clearanceM, () => true), null);
  assert.equal(planResidentObstacleBypass(start, p(40, 0), log, indexed, 12, clearanceM, () => true), null);
});
