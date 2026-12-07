import assert from "node:assert/strict";
import { test } from "node:test";
import { firstFaunaApproach, type TimedFootPoint } from "../src/fauna-approach.ts";

const p = (tick: number, eastM: number, northM: number): TimedFootPoint => ({ tick, eastM, northM });
const one = p(0, -12, 0), two = p(24, 12, 0), rabbit = [p(0, 0, 3), p(24, 0, 3)];

test("same-time swept approach finds a close pass that both endpoints miss", () => {
  const hit = firstFaunaApproach([one, two], rabbit, 4);
  assert.ok(hit);
  assert.ok(Math.abs(hit.tick - (12 - Math.sqrt(7))) < 1e-10);
  assert.ok(Math.abs(hit.separationM - 4) < 1e-10);
  assert.ok(hit.awayEast > 0 && Math.abs(hit.awayNorth - .75) < 1e-10, "away from the person, not the camera");
  const split = firstFaunaApproach([one, p(8, -4, 0), p(16, 4, 0), two], rabbit, 4);
  assert.ok(split);
  for (const key of ["tick", "separationM", "awayEast", "awayNorth"] as const)
    assert.ok(Math.abs(split[key] - hit[key]) < 1e-10);
});

test("honours actual corners and only compares overlapping Fantasy times", () => {
  assert.equal(firstFaunaApproach([one, p(12, 0, -9), two], rabbit, 4), null);
  assert.equal(firstFaunaApproach([one, two], [p(5, 0, -4), p(6, 0, 4)], 4), null);
  assert.equal(firstFaunaApproach([one, two], [p(10, 0, 3), p(14, 0, 3)], 3), null, "tangent does not enter");
});

test("stationary, receding and animal-only approaches do not trigger", () => {
  const resident = [p(0, 0, 0), p(24, 0, 0)], inbound = [p(0, -10, 0), p(24, 2, 0)];
  assert.equal(firstFaunaApproach(resident, inbound, 4), null);
  assert.equal(firstFaunaApproach([p(0, 0, 0), p(24, 0, -12)], rabbit, 4), null);
  assert.equal(firstFaunaApproach([p(0, 0, 0), p(24, 6, 0)], inbound, 4), null,
    "the animal catches a resident who is already walking away");
  assert.equal(firstFaunaApproach([], rabbit, 4), null);
  assert.throws(() => firstFaunaApproach([two, one], rabbit, 4), RangeError);
});

test("a boundary crossing is resolved using the outgoing corner direction", () => {
  const animal = [p(0, 0, 0), p(24, 0, 0)], boundary = p(8, -4, 0);
  assert.equal(firstFaunaApproach([one, boundary, p(24, -20, 0)], animal, 4), null);
  assert.equal(firstFaunaApproach([one, boundary, two], animal, 4)?.tick, 8);
});

test("real Falconham walking window gives the same probe event with or without local focus", async () => {
  const [{ LazySimulation }, { villages }, { positionToEnu, sourceToLonLat, greatCircleDistance }] = await Promise.all([
    import("../src/simulation.ts"), import("../src/geography.ts"), import("../src/planet.ts"),
  ]);
  const place = villages.find(v => v.name === "Falconham");
  assert.ok(place);
  const simulation = new LazySimulation(), tick = 51091, last = tick + 24, code = `${place.code}/RESIDENT/70`;
  simulation.setFocus(place);
  const window = () => {
    const start = simulation.projectedResidentByCode(code, tick), end = simulation.projectedResidentByCode(code, last);
    assert.ok(start?.grounded && end?.grounded && !start.indoors && !end.indoors);
    assert.equal(start.activity, "commute");
    assert.equal(end.activity, "commute");
    assert.ok(start.walkAhead && start.walkAhead.length === 2, "use a real segment without a discarded corner");
    assert.ok(greatCircleDistance(sourceToLonLat(start.walkAhead[0].x, start.walkAhead[0].z), start.position) < .05);
    assert.ok(greatCircleDistance(sourceToLonLat(start.walkAhead[1].x, start.walkAhead[1].z), end.position) < .05);
    const stop = positionToEnu(end.position, start.position), span = Math.hypot(stop.east, stop.north);
    assert.ok(span > 20 && span < 25);
    return { route: [p(tick, 0, 0), p(last, stop.east, stop.north)], span, stop,
      at: (t: number) => {
        const point = simulation.projectedResidentByCode(code, t);
        assert.ok(point?.grounded && !point.indoors && point.activity === "commute");
        const enu = positionToEnu(point.position, start.position);
        return p(t, enu.east, enu.north);
      } };
  };
  const { route, span, stop, at } = window(),
    e = stop.east / 2 - stop.north * 3 / span, n = stop.north / 2 + stop.east * 3 / span,
    // Test probe only: this fixture does not introduce a rabbit in town.
    probe = [p(tick, e, n), p(last, e, n)],
    result = firstFaunaApproach(route, probe, 4);
  assert.ok(result && result.tick > tick && result.tick < last);
  assert.ok(route.every(q => Math.hypot(q.eastM - e, q.northM - n) > 4));
  const dense = firstFaunaApproach([at(tick), at(tick + 6), at(tick + 12), at(tick + 18), at(last)], probe, 4);
  assert.ok(dense && Math.abs(dense.tick - result.tick) < .02);
  const other = villages.find(v => v.country !== place.country);
  assert.ok(other);
  simulation.setFocus(other);
  simulation.advance(last);
  assert.deepEqual(firstFaunaApproach(window().route, probe, 4), result);
});
