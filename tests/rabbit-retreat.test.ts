import assert from "node:assert/strict";
import { test } from "node:test";
import { WORLD_FOUNDATION_VERSION, WORLD_SEED } from "../src/config.ts";
import { canonicalCell, enuToPosition, positionToEnu as offset, type LonLat } from "../src/planet.ts";
import { isRabbitHabitat, proveRabbitRetreat, RABBIT_TERRITORY_LEVEL, type RabbitSite } from "../src/rabbit-warren.ts";
import { rabbitSiteAt, seededRabbitSceneWarrenAt } from "../src/world-rabbit-warrens.ts";

const origin = { lon: .001, lat: .001, elevation: 10 }, seed = "test", generation = "v1";
const territory = canonicalCell(origin.lon, origin.lat, RABBIT_TERRITORY_LEVEL, seed, generation).id;
const dry: RabbitSite = { terrain: "meadow", dryNaturalGround: true, outsideSettlement: true,
  waterClearanceM: 80, gradient: 0, elevation: 10 };
const at = (east: number, north: number) => enuToPosition({ east, north, up: 0 }, origin);

test("clear retreat chooses straight away first and remains metered", () => {
  const r = proveRabbitRetreat(origin, 1, 0, territory, seed, generation, () => dry);
  assert.equal(r.kind, "away");
  assert.ok(r.path);
  assert.equal(r.path.east, 7.5);
  assert.ok(Math.abs(r.path.north) < 1e-10);
  assert.equal(r.path.heights.length, 31);
  assert.equal(r.path.travelSeconds, 90);
});

test("flooded, occupied or owned ground interrupts the line; try a lateral escape, not a jump", () => {
  for (const blocked of [{ waterClearanceM: 39 }, { dryNaturalGround: false }, { outsideSettlement: false }]) {
    const sample = (p: LonLat) => {
      const q = offset({ ...p, elevation: origin.elevation }, origin);
      return q.east > .8 && Math.abs(q.north) < .5 ? { ...dry, ...blocked } : dry;
    };
    const r = proveRabbitRetreat(origin, 1, 0, territory, seed, generation, sample);
    assert.equal(r.kind, "lateral");
    assert.ok(r.path && r.path.east >= -1e-10 && Math.abs(r.path.north) > 4);
    const path = r.path;
    for (let i = 0; i < path.heights.length; i++) {
      const t = i / (path.heights.length - 1);
      assert.ok(isRabbitHabitat(sample(at(path.east * t, path.north * t))));
    }
    assert.deepEqual(proveRabbitRetreat(origin, 1, 0, territory, seed, generation, sample), r);
  }
  const passage = [[at(1.1, -.2), at(1.1, .2)]];
  assert.equal(proveRabbitRetreat(origin, 1, 0, territory, seed, generation, () => dry, passage).kind, "lateral");
});

test("hold if all lawful directions are too short, the start is occupied, or the territory does not match", () => {
  const island = (p: LonLat) => {
    const { east, north } = offset({ ...p, elevation: origin.elevation }, origin);
    return { ...dry, dryNaturalGround: Math.hypot(east, north) < 1.5 };
  };
  assert.deepEqual(proveRabbitRetreat(origin, 1, 0, territory, seed, generation, island), { kind: "hold", path: null });
  assert.equal(proveRabbitRetreat(origin, 1, 0, territory, seed, generation, () => dry, [[at(.3, 0)]]).kind, "hold");
  assert.equal(proveRabbitRetreat(origin, 1, 0, "other", seed, generation, () => dry).kind, "hold");
  assert.equal(proveRabbitRetreat(origin, 0, 0, territory, seed, generation, () => dry).kind, "hold");
});

test("real Deep Sablewell rabbit has a lawful away path from its actual above-ground landing", () => {
  const warren = seededRabbitSceneWarrenAt({ lon: -3.036145383153004, lat: .6628480840180732 });
  assert.ok(warren && "entrance" in warren);
  const { entrance } = warren, member = entrance.approaches.find(r => r.rabbitCode.endsWith("/8"));
  assert.ok(member?.forage);
  const from = member.points.at(-1)!, occupied = entrance.approaches.filter(a => a !== member).map(a => a.points),
    { east, north } = member.forage,
    r = proveRabbitRetreat(from, east, north, warren.territory, WORLD_SEED, WORLD_FOUNDATION_VERSION, rabbitSiteAt, occupied);
  assert.equal(r.kind, "away");
  assert.ok(r.path);
  const path = r.path;
  assert.ok(path.east * east + path.north * north > 0);
  assert.equal(Math.round(Math.hypot(path.east, path.north) * 100), 750);
  for (let i = 0; i < path.heights.length; i++) {
    const t = i / (path.heights.length - 1),
      p = enuToPosition({ east: path.east * t, north: path.north * t, up: 0 }, from), site = rabbitSiteAt(p);
    assert.ok(isRabbitHabitat(site));
    assert.ok(Math.abs(path.heights[i] - site.elevation) < .01);
  }
});
