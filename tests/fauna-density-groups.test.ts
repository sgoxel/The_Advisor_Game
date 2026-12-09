import assert from "node:assert/strict";
import test from "node:test";
import { tickAtLocalTime } from "../src/clock.ts";
import {
  resolveDensitySpeciesGroup, type DensityGroupAnchor, type DensitySpeciesTerrain,
} from "../src/fauna-density-groups.ts";
import { GAZELLE_FOOTPRINT_M, gazelleStateAt, type GazelleSite } from "../src/gazelle-herd.ts";
import { greatCircleDistance } from "../src/planet.ts";
import type { RabbitSite } from "../src/rabbit-warren.ts";

const slot: DensityGroupAnchor = {
  groupId: "TEST-SEED/PLANET/v5/F3/L11/1110/992/FAUNA-DENSITY/v1/GROUP/1",
  territory: "TEST-SEED/PLANET/v5/F3/L11/1110/992",
  position: { lon: -1.17, lat: -.27 },
};

const dryRabbit: RabbitSite = {
  terrain: "dry-woodland", dryNaturalGround: true, outsideSettlement: true,
  waterClearanceM: 80, elevation: 14, gradient: .015,
};
const dryGazelle: GazelleSite = {
  terrain: "dry-woodland", dryNaturalGround: true, outsideSettlement: true,
  freshwaterM: 160, elevation: 14, gradient: .015,
};
const cleanTerrain: DensitySpeciesTerrain = {
  rabbit: () => dryRabbit, gazelle: () => dryGazelle, legOutsideRoad: () => true,
};

test("one exact world slot admits three distinct terrestrial rabbits and truthful footprint, without changing legacy IDs", () => {
  const result = resolveDensitySpeciesGroup(slot, "rabbit", cleanTerrain);
  assert.equal(result?.species, "rabbit");
  if (!result || result.species !== "rabbit") assert.fail("need a valid rabbit result");
  assert.equal(result.memberCount, 3);
  assert.equal(result.group.rabbits.length, 3);
  assert.equal(result.group.territory, slot.territory);
  assert.equal(result.group.code, slot.groupId + "/rabbits");
  assert.ok(result.group.rabbits.every(r => r.code.startsWith(result.group.code + "/")));
  assert.equal(new Set(result.group.rabbits.map(r => r.code)).size, 3);
  for (const [i, animal] of result.group.rabbits.entries()) {
    assert.equal(animal.position.elevation, 14);
    assert.ok(greatCircleDistance(slot.position, animal.position) + .2 <= result.footprintM + 1e-7);
    for (const other of result.group.rabbits.slice(i + 1)) {
      assert.ok(greatCircleDistance(animal.position, other.position) > 2);
    }
  }
  resolveDensitySpeciesGroup({ ...slot, groupId: slot.groupId + "/unrelated" }, "gazelle", cleanTerrain);
  assert.deepEqual(resolveDensitySpeciesGroup(slot, "rabbit", cleanTerrain), result);
});

test("supplemental gazelles retain normal analytic grazing movement and separation without a clock-dependent owner", () => {
  const roads: Array<{ distance: number; radius: number }> = [];
  const world: DensitySpeciesTerrain = {
    ...cleanTerrain,
    legOutsideRoad(a, b, radius) { roads.push({ distance: greatCircleDistance(a, b), radius }); return true; },
  };
  const result = resolveDensitySpeciesGroup(slot, "gazelle", world);
  if (!result || result.species !== "gazelle") assert.fail("need a valid gazelle result");
  assert.ok(result.memberCount >= 5 && result.memberCount <= 8);
  assert.equal(result.group.members.length, result.memberCount);
  const animal = result.group.members.find(m => m.forageWalk);
  if (!animal?.forageWalk) assert.fail("need a real walking member");
  const dayStart = tickAtLocalTime(3, 5 * 3600, animal.position.lon);
  const walkingAt = Array.from({ length: 425 }, (_, i) => dayStart + i)
    .find(t => gazelleStateAt(animal, t).action === "walk" &&
      greatCircleDistance(gazelleStateAt(animal, t).position, animal.position) > .05);
  if (walkingAt === undefined) assert.fail("movement must not collapse into a standing model");
  const walked = gazelleStateAt(animal, walkingAt);
  assert.equal(walked.action, "walk");
  assert.equal(walked.position.elevation, 14);
  assert.notDeepEqual(walked.position, animal.position);
  assert.ok(greatCircleDistance(walked.position, animal.position) <= 1.5 + 1e-7, "ordinary movement stays close");
  assert.deepEqual(gazelleStateAt(animal, tickAtLocalTime(3, 12 * 3600, animal.position.lon)).position, animal.position);
  for (const [i, member] of result.group.members.entries()) {
    const reach = member.forageWalk ? Math.hypot(member.forageWalk.east, member.forageWalk.north) : 0;
    assert.ok(reach <= 1.5 + 1e-9, "ordinary grazing never travels more than 1.5m from its own anchor");
    assert.ok(greatCircleDistance(result.group.anchor, member.position) + reach + GAZELLE_FOOTPRINT_M
      <= result.footprintM + 1e-7);
    for (const other of result.group.members.slice(i + 1)) {
      const otherReach = other.forageWalk ? Math.hypot(other.forageWalk.east, other.forageWalk.north) : 0;
      assert.ok(greatCircleDistance(member.position, other.position) - reach - otherReach > 2 * GAZELLE_FOOTPRINT_M);
    }
  }
  assert.ok(roads.some(l => l.distance > 0 && l.distance <= .251), "must certify the short walking legs");
  assert.ok(roads.every(l => l.radius === GAZELLE_FOOTPRINT_M), "must not use centreline against the road buffer");
  assert.deepEqual(resolveDensitySpeciesGroup(slot, "gazelle", cleanTerrain), result);
});

test("wrong biome, wetness, built footprint, lethal slope, no water and reserved road reject by species", () => {
  assert.equal(resolveDensitySpeciesGroup(slot, "rabbit",
    { ...cleanTerrain, rabbit: () => ({ ...dryRabbit, terrain: "desert" }) }), null);
  assert.equal(resolveDensitySpeciesGroup(slot, "rabbit",
    { ...cleanTerrain, rabbit: () => ({ ...dryRabbit, waterClearanceM: 15 }) }), null);
  assert.equal(resolveDensitySpeciesGroup(slot, "rabbit",
    { ...cleanTerrain, rabbit: () => ({ ...dryRabbit, dryNaturalGround: false }) }), null);
  assert.equal(resolveDensitySpeciesGroup(slot, "rabbit",
    { ...cleanTerrain, rabbit: () => ({ ...dryRabbit, outsideSettlement: false }) }), null);
  assert.equal(resolveDensitySpeciesGroup(slot, "gazelle",
    { ...cleanTerrain, gazelle: () => ({ ...dryGazelle, freshwaterM: 410 }) }), null);
  assert.equal(resolveDensitySpeciesGroup(slot, "gazelle",
    { ...cleanTerrain, gazelle: () => ({ ...dryGazelle, gradient: .8 }) }), null);
  assert.equal(resolveDensitySpeciesGroup(slot, "gazelle",
    { ...cleanTerrain, legOutsideRoad: () => false }), null);
  assert.equal(resolveDensitySpeciesGroup(slot, "rabbit",
    { ...cleanTerrain, legOutsideRoad: () => false }), null);
});

test("do not count a partial rabbit group or gazelle herd when all its movement legs are road-forbidden", () => {
  // Anchor is legal but nobody can occupy an adjacent spot.
  assert.equal(resolveDensitySpeciesGroup(slot, "rabbit", {
    ...cleanTerrain,
    rabbit(point) { return greatCircleDistance(slot.position, point) < .05 ? dryRabbit : null; },
  }), null);
  assert.equal(resolveDensitySpeciesGroup(slot, "gazelle", {
    ...cleanTerrain,
    legOutsideRoad(a, b) {
      const distance = greatCircleDistance(a, b);
      // Static anchor/member headings are fine, runtime forage arcs are not.
      return distance < 1e-7 || distance > .30;
    },
  }), null);
});
