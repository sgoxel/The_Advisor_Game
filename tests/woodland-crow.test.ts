import test from "node:test";
import assert from "node:assert/strict";
import { localDayIndex, tickAtLocalTime } from "../src/clock.ts";
import { enuToPosition, positionToEnu } from "../src/planet.ts";
import { resolveWoodlandCrow, woodlandCrowAt, woodlandCrowCommute, type CrowHabitat,
  type CrowPerch } from "../src/woodland-crow.ts";

// Deliberately controlled geometry, not a claim about world-emitted branches.
const edge = { code: "TEST/WOODLAND-GLADE", origin: { lon: Math.PI - 0.000001, lat: .38, elevation: 58 } };
const at = (east: number, north: number, up: number) => enuToPosition({ east, north, up }, edge.origin);
const branch = (treeCode: string, east: number, north = 0, up = 8): CrowPerch =>
  ({ treeCode, branchCode: treeCode + "/outer", contact: at(east, north, up) });
const a = branch("tree-a", 0), b = branch("tree-b", 24), c = branch("tree-c", 12, -18);
const habitat: CrowHabitat = {
  isWoodlandEdge: e => e.code === edge.code,
  isBranchContact: p => p === a || p === b || p === c,
  isAirSegmentClear: (_, u, v, r) => Math.min(u.up, v.up) > r,
};
const resolve = (perches: readonly CrowPerch[] = [a, b], h = habitat, seed = "ADVISOR-CONTROLLED") =>
  resolveWoodlandCrow(edge, perches, seed, "test-generation", h);

test("crow keeps the same pair and canonical identity across candidate order, including the longitude seam", () => {
  const crow = resolve([a, b, c]);
  assert.ok(crow);
  assert.deepEqual(resolve([c, a, b]), crow);
  assert.notEqual(resolve([c, a, b], habitat, "OTHER-SEED")?.code, crow.code);
  assert.ok(b.contact.lon < 0);
  assert.ok(resolve([a, b]));
  assert.notEqual(crow.a.treeCode, crow.b.treeCode);
});

test("crow refuses uncertain habitats, unsupported perches, one tree, ambiguous IDs and over-budget candidates", () => {
  assert.equal(resolve([a,b], { ...habitat, isWoodlandEdge: () => false }), null);
  assert.equal(resolve([a,b], { ...habitat, isBranchContact: p => p === a }), null);
  assert.equal(resolve([a, { ...b, treeCode: a.treeCode }], { ...habitat, isBranchContact: () => true }), null);
  assert.equal(resolve([a,b,{ ...a, contact: at(4,0,8) }]), null);
  assert.equal(resolve(Array.from({ length: 9 }, (_,i) => branch("overflow" + i, i))), null);
  assert.equal(resolve([a,branch("out-of-range", 82)], { ...habitat, isBranchContact: () => true }), null);
  assert.equal(resolve([a,branch("above", 24,0,16)], { ...habitat, isBranchContact: () => true }), null);
});

test("crow certifies the full swept path and only authorizes support exceptions at the endpoints", () => {
  let count = 0;
  const crow = resolve([a,b], { ...habitat, isAirSegmentClear: (e, u, v, radius, departure, arrival) => {
    assert.equal(e, edge);
    assert.equal(radius,.6);
    assert.equal(departure !== null,count === 0);
    assert.equal(arrival !== null,count === 23);
    assert.ok(Math.hypot(v.east-u.east,v.north-u.north) < 1.01);
    count++;
    return true;
  }});
  assert.ok(crow);
  assert.equal(count,24);
  assert.equal(resolve([a,b], { ...habitat, isAirSegmentClear: (_,u,v,r) =>
    // An intervening hazard straddles east 11.4 m, between path points.
    Math.min(u.east, v.east) - r > 11.4 || Math.max(u.east, v.east) + r < 11.4 }), null);
  assert.equal(resolve([a,b,c], { ...habitat, isAirSegmentClear: (_,u,v) =>
    // a-b fails, at least one route via c avoids the tiny central obstruction.
    !(Math.min(u.east,v.east) <= 12 && Math.max(u.east,v.east) >= 12 &&
      Math.max(u.north,v.north) >= -0.3 && Math.min(u.north,v.north) <= 0.3) }) !== null, true);
});

test("same Fantasy tick gives the same state after skipped time and out-of-order queries", () => {
  const crow = resolve(); assert.ok(crow);
  const noon = tickAtLocalTime(1, 12 * 3600, edge.origin.lon);
  const { out, back } = woodlandCrowCommute(crow, localDayIndex(noon,edge.origin.lon));
  const atTime = (phase: number) => woodlandCrowAt(crow,noon+phase);
  const airborne = atTime(out+5);
  assert.equal(airborne.action,"fly");
  const high = positionToEnu(airborne.position,edge.origin).up;
  assert.ok(high > 12 && high < 13);
  const secondPerch = atTime(out+10);
  assert.equal(secondPerch.action,"perch");
  assert.equal(secondPerch.branchCode,crow.b.branchCode);
  assert.deepEqual(secondPerch.position,crow.b.contact);
  assert.deepEqual(atTime(back+5).position, airborne.position);
  assert.ok(Math.abs(Math.abs(atTime(back+5).bearing - airborne.bearing) - Math.PI) < 1e-8);
  assert.equal(atTime(back+8).action,"land");
  assert.deepEqual(atTime(back+10).position,crow.a.contact);
  assert.equal(atTime(out).action,"takeoff");
  assert.deepEqual(atTime(out).position,crow.a.contact);
  assert.deepEqual(atTime(out+5),airborne);
});

test("dawn, dusk, night and the next day start on the same persistent roost", () => {
  const crow = resolve(); assert.ok(crow);
  for (const [day,second] of [[2,0],[2,6*3600+3599],[2,7*3600],[2,18*3600],[2,86399],[3,0],[3,7*3600]]) {
    const result = woodlandCrowAt(crow,tickAtLocalTime(day,second,edge.origin.lon));
    assert.equal(result.code,crow.code); assert.equal(result.action,"perch");
    assert.deepEqual(result.position,crow.a.contact);
  }
  for (const tick of [-1,.5,Infinity,NaN]) assert.throws(() => woodlandCrowAt(crow,tick), RangeError);
});
