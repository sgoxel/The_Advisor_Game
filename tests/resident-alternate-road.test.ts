import assert from "node:assert/strict";
import test from "node:test";
import { tickAtLocalTime } from "../src/clock.ts";
import { greatCircleDistance, sourceToLonLat } from "../src/planet.ts";
import { planResidentAlternateRoad } from "../src/resident-alternate-road.ts";
import { indexResidentObstacles } from "../src/resident-obstacles.ts";
import { transportObstacleFrame, prepareTransportObstruction, residentTransportJourneyAt, type ValidatedResidentJourney } from "../src/resident-transport-journey.ts";
import type { FinalSurface } from "../src/final-surface.ts";

const p = (x: number, z: number) => ({ x, z, position: sourceToLonLat(x, z), elevationM: 5 });
const a = p(0, 0), b = p(2, 0), u = p(0, 2), z = p(2, 2);
const nodes = new Map(Object.entries({ a, b, u, z }));
const metres = (a: ReturnType<typeof p>, b: ReturnType<typeof p>) => greatCircleDistance(a.position, b.position);
const roads = new Map([["AB", "a", "b"], ["AU", "a", "u"], ["BZ", "b", "z"], ["UZ", "u", "z"]]
  .map(([code, from, to]) => [code, {
    code, from, to, centerline: [nodes.get(from)!, nodes.get(to)!],
    surfaceLengthM: metres(nodes.get(from)!, nodes.get(to)!),
  }] as const));
const links = (without?: string) => new Map([...nodes.keys()].map(node =>
  [node, [...roads.values()].filter(edge => edge.code !== without && (edge.from === node || edge.to === node)).map(edge => ({ edge }))]));
const stations = [a, p(.25, 0), p(.75, 0), b, z], cumulativeMetres = [0];
for (let i = 1; i < stations.length; i++) cumulativeMetres.push(cumulativeMetres[i - 1] + metres(stations[i - 1], stations[i]));
const journey: ValidatedResidentJourney = {
  residentCode: "original-resident", siteNode: "z", departedTick: 1, originLongitude: 0,
  edgeCodes: ["AB", "BZ"], stations, cumulativeMetres, distanceM: cumulativeMetres.at(-1)!,
};
const project = transportObstacleFrame(a), centre = project(p(1, 0)),
  fact = { id: "road-block", activeFrom: 10, activeUntil: 40,
    footprint: { a: centre, b: centre, radiusM: .5 } },
  overlay = indexResidentObstacles([fact]);
const dryRoad = (x: number, z: number, blocked = false) => {
  const groundMaterialOwnerId = Math.abs(x) <= 1e-7 ? "AU" : "UZ";
  return {
    walkable: true, surfaceHeight: 5, groundHeight: 5, deckHeight: null, traversal: "road",
    water: { kind: blocked ? "river" : "none" },
    contributingModifierIds: ["AU", "UZ"], groundMaterialOwnerId,
  } as unknown as FinalSurface;
};
const query: Parameters<typeof planResidentAlternateRoad>[0] = {
  journey, originalFrom: "a", blockedRoadCode: "AB", stopDistanceM: metres(a, p(.85, 0)),
  tick: 20, clearanceM: .25, overlay, project, roads, nodes, adjacency: links(), sample: dryRoad,
};

test("bounded fallback backtracks from the actual stop to a proven junction, then walks the alternate", () => {
  const result = planResidentAlternateRoad(query);
  assert.ok(result);
  assert.equal(result.upstream, "a");
  assert.deepEqual(result.edgeCodes, ["AU", "UZ"]);
  assert.equal(result.residentCode, journey.residentCode);
  assert.equal(result.siteNode, journey.siteNode);
  assert.ok(Math.abs(result.points[0].x - .85) < 1e-7);
  assert.deepEqual(result.points[1], { x: .75, z: 0 }, "uses existing route corner before rejoining graph");
  assert.ok(result.points.some(point => Math.abs(point.x) < 1e-8 && Math.abs(point.z) < 1e-8));
  assert.deepEqual(result.points.at(-1), { x: 2, z: 2 });
  assert.ok(result.distanceM > metres(a, u) + metres(u, z));
  assert.deepEqual(journey.edgeCodes, ["AB", "BZ"], "the original route and SEED graph are unchanged");
  assert.deepEqual(planResidentAlternateRoad(query), result);
});

test("either a disconnect, new physical obstruction, or an unbridged water cut leaves the real stop intact", () => {
  assert.equal(planResidentAlternateRoad({ ...query, adjacency: links("AU") }), null);
  assert.equal(planResidentAlternateRoad({ ...query, sample: (x, z) =>
    dryRoad(x, z, Math.abs(x) < 1e-8 && z > .25 && z < 1.75) }), null);
  const retreatBlock = project(p(.375, 0));
  const backtrackBlocked = indexResidentObstacles([fact, { id: "second-block", activeFrom: 10, activeUntil: 40,
    footprint: { a: retreatBlock, b: retreatBlock, radiusM: .2 } }]);
  assert.equal(planResidentAlternateRoad({ ...query, overlay: backtrackBlocked }), null);
});


test("alternate starts only after a hit, takes real Fantasy time, and does not snap back on removal", () => {
  const departedTick = tickAtLocalTime(1, 8 * 3600, journey.originLongitude),
    original = { ...journey, departedTick };
  const roadContext = { originalFrom: query.originalFrom, roads, nodes, adjacency: links(), sample: dryRoad };
  const timeline = prepareTransportObstruction(original, {
    origin: a, roadCode: "AB", clearanceM: .25,
    fact: { ...fact, activeFrom: departedTick + 5, activeUntil: departedTick + 30 },
  }, undefined, roadContext);
  assert.ok(timeline);
  assert.deepEqual(timeline.at(departedTick + 5), residentTransportJourneyAt(original, departedTick + 5));
  const before = timeline.at(departedTick + 29), after = timeline.at(departedTick + 30);
  assert.ok(before.alternateRoad && after.alternateRoad, "clearing the log does not snap a moving actor back to the old road");
  assert.equal(timeline.canPreviewOnRoad(departedTick + 13, departedTick + 30), false);
  const everySecond = Array.from({ length: 110 }, (_, i) => timeline.at(departedTick + i));
  assert.ok(everySecond.some(s => s.alternateRoad && s.z > 0), "walks the actual new road geometry");
  assert.ok(everySecond.every((s, i) => i === 0 || s.residentCode === original.residentCode &&
    greatCircleDistance(sourceToLonLat(s.x, s.z), sourceToLonLat(everySecond[i - 1].x, everySecond[i - 1].z)) < 1.00001));
  const arrived = everySecond.find(s => s.status === "arrived"),
    expected = residentTransportJourneyAt(original, departedTick + 110);
  assert.ok(arrived);
  assert.equal(arrived.z, expected.z);
  assert.equal(arrived.x, expected.x);
  assert.ok(everySecond.findIndex(s => s.status === "arrived") > Math.ceil(original.distanceM));
});
