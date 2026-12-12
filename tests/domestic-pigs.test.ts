import assert from "node:assert/strict";
import { test } from "node:test";
import { climateSampleAt } from "../src/climate.ts";
import { tickAtLocalTime } from "../src/clock.ts";
import { pigSounderForPasture, pigsAt, type OwnedPigPasture, type PigEnclosure } from "../src/domestic-pigs.ts";
import { villages } from "../src/geography.ts";
import { greatCircleDistance, sourceToLonLat, wrapSourceX } from "../src/planet.ts";
import { sourceUnitsPerMetreAt } from "../src/physical-scale.ts";
import { settlementExteriorFor } from "../src/settlement-exterior.ts";
import { featuresFor, finalSurfaceAt, finalSurfaceLocalSlopeAt } from "../src/world.ts";

const example: OwnedPigPasture = { pastureId: "fixed-field", ownerId: "fixed-owner", farmsteadId: "fixed-farm",
  centre: { x: 0, z: 0 }, widthM: 26, depthM: 32, yawRad: 0 };
const penFor = (p: OwnedPigPasture): PigEnclosure => ({
  pastureId: p.pastureId, farmsteadId: p.farmsteadId, ownerId: p.ownerId, id: "controlled-sty",
  yard: { minX: -9, maxX: 9, minZ: -8, maxZ: 8 },
  sty: { minX: -8, maxX: 8, minZ: -7, maxZ: -3 },
  wallow: { minX: -8, maxX: 8, minZ: 3, maxZ: 7 },
});
const stockFor = (p: OwnedPigPasture, count = 4) => ({
  pastureId: p.pastureId, farmsteadId: p.farmsteadId, ownerId: p.ownerId, penId: penFor(p).id, count,
});
const flat = { at: ({ z }: { z: number }) => ({ terrain: "grassland" as const,
  clear: true, elevation: 5, grade: 0, mudDepthM: z >= 3 ? .12 : 0 }), routeClear: () => true };

test("four pigs use separate rest, root and wallow positions on the fixed SEED field with a controlled lease and enclosure", () => {
  const village = villages.find(p => p.name === "Deep Sablewell")!;
  const place = settlementExteriorFor(village), fieldId = `${village.code}/PLOT/FIELD/1`;
  const tile = { level: 0, x: 0, z: 0, key: "controlled-deep-sablewell", minX: village.x - 48, minZ: village.z - 48, size: 96 };
  const features = featuresFor(tile);
  const field = features.find(p => p.code.endsWith(`/${fieldId}`))!;
  const farm = place.plots.find(p => p.service === "farmstead")!;
  assert.ok(features.some(p => p.code.endsWith(`/${farm.id}`) && p.ownerId === farm.ownerId));
  assert.equal(field.fieldForm, "pasture");
  assert.equal(field.ownerId, undefined, "a generated field alone is not a confirmed pig lease");
  const p = { pastureId: fieldId, ownerId: farm.ownerId!, farmsteadId: farm.id, centre: { x: field.x, z: field.z },
    widthM: field.widthM!, depthM: field.depthM!, yawRad: field.yawRad! };
  const scale = sourceUnitsPerMetreAt(field.z), c = Math.cos(p.yawRad), s = Math.sin(p.yawRad);
  const canonicalAt = ({ x, z }: { x: number; z: number }) => {
    const u = wrapSourceX(field.x + (x * c + z * s) * scale.x), v = field.z + (-x * s + z * c) * scale.z;
    const surface = finalSurfaceAt(u, v);
    return { ...flat.at({ z }), elevation: surface.surfaceHeight, grade: finalSurfaceLocalSlopeAt(u, v),
      terrain: climateSampleAt(sourceToLonLat(u, v), surface.surfaceHeight).terrainClass,
      clear: surface.walkable && surface.water.kind === "none" && surface.deckHeight === null && surface.traversal === "open"
        && surface.reservedUse === village.code };
  };
  // The plant/obstacle and mud overlays are controlled test inputs, not SEED pen evidence.
  const coverage = () => true;
  assert.equal(pigSounderForPasture(p, null, stockFor(p), { at: canonicalAt, routeClear: coverage }), null);
  const sounder = pigSounderForPasture(p, penFor(p), stockFor(p), { at: canonicalAt, routeClear: coverage });
  assert.ok(sounder);
  assert.equal(new Set(sounder.members.map(pig => pig.code)).size, 4);
  const positions = new Set<string>();
  for (let second = 0; second < 330; second += 2) {
    const states = pigsAt(sounder, tickAtLocalTime(3, 7 * 3600 + second, sounder.frame.lon));
    for (const [i, a] of states.entries()) {
      positions.add(a.action);
      for (const b of states.slice(i + 1)) assert.ok(greatCircleDistance(a.position, b.position) > 1.99);
    }
  }
  assert.deepEqual([...positions].sort(), ["rest", "root", "walk", "wallow"]);
  assert.ok(pigsAt(sounder, tickAtLocalTime(3, 22 * 3600, sounder.frame.lon)).every(a => a.action === "rest"));
});

test("unknown ownership, insufficient space, illegal ground and unavailable mud admit no pigs", () => {
  const p = example, pen = penFor(p), stock = stockFor(p);
  for (const invalid of [null, { ...stock, ownerId: "other" }, { ...stock, penId: "other" },
    { ...stock, count: 7 }, { ...stock, count: 1 }]) assert.equal(pigSounderForPasture(p, pen, invalid, flat), null);
  for (const invalid of [null, { ...pen, farmsteadId: "other" },
    { ...pen, sty: { ...pen.sty, minX: -10 } }, { ...pen, wallow: { ...pen.wallow, maxZ: 25 } }]) {
    assert.equal(pigSounderForPasture(p, invalid, stock, flat), null);
  }
  for (const bad of [{ grade: Math.tan(13 * Math.PI / 180) }, { terrain: "desert" as const }, { clear: false },
    { mudDepthM: .23 }, { mudDepthM: 0 }, { elevation: Infinity }]) {
    assert.equal(pigSounderForPasture(p, pen, stock, { ...flat, at: point => ({ ...flat.at(point), ...bad }) }), null);
  }
  assert.equal(pigSounderForPasture(p, pen, stock, { ...flat, at: () => null }), null);
  assert.equal(pigSounderForPasture({ ...p, depthM: 160 }, { ...pen,
    yard: { ...pen.yard, maxZ: 72 }, wallow: { ...pen.wallow, minZ: 63, maxZ: 70 } }, stock, flat), null);
  // An obstruction lies between probes; both endpoints are clear.
  assert.equal(pigSounderForPasture(p, pen, stock, { ...flat,
    routeClear: (a, b, margin) => { assert.equal(margin, .6); return !(a.z < .22 && b.z > .22); } }), null);
});

test("Fantasy time determines order-independent state with no overnight jump", () => {
  const build = (count: number) => pigSounderForPasture(example, penFor(example), stockFor(example, count), flat)!;
  const sounder = build(4), restored = build(4);
  assert.deepEqual(sounder, restored);
  const larger = build(6);
  assert.deepEqual(larger.members.slice(0, 4), sounder.members);
  const samples = [21600, 25275, 25452, 25314, 64800, 86399, 86400]
    .map(s => tickAtLocalTime(3, s, sounder.frame.lon));
  const expected = samples.map(t => pigsAt(sounder, t));
  for (const i of [6, 2, 4, 1, 0, 5, 3]) assert.deepEqual(pigsAt(restored, samples[i]), expected[i]);
  assert.deepEqual(expected[0], expected[4]);
  assert.deepEqual(expected[5], expected[6]);
  assert.throws(() => pigsAt(sounder, NaN), RangeError);
});
