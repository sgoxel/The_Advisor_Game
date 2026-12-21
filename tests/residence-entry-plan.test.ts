import test from "node:test";
import assert from "node:assert/strict";
import { buildResidenceEntryPlan } from "../src/residence-entry-plan.ts";
import type { ResidenceInteriorSource } from "../src/residence-interior-source.ts";

const house: ResidenceInteriorSource = {
  interiorId: "settlement/house-1", recipeVersion: "residence-entry-1",
  centreX: 1, centreY: 5, centreZ: 2, halfWidthM: 3, halfDepthM: 4.5,
  unitsPerMetreX: .07, unitsPerMetreZ: .065, sinYaw: 0, cosYaw: 1,
  entranceX: 1, entranceZ: 2.2925, openingWidthM: 1.35, openingHeightM: 2.2,
};

test("entry room is deterministic and is anchored to the existing clear facade opening", () => {
  const plan = buildResidenceEntryPlan("Kerran", house);
  assert.ok(plan);
  assert.deepEqual(buildResidenceEntryPlan("Kerran", structuredClone(house)), plan);
  assert.notEqual(buildResidenceEntryPlan("Alderwick", house)?.portalKey, plan.portalKey);
  assert.notEqual(buildResidenceEntryPlan("Kerran", { ...house, interiorId: "other" })?.portalKey, plan.portalKey);
  assert.equal(plan.floor.halfWidthM, 2.78);
  assert.equal(plan.floor.depthM, 8.78);
  assert.deepEqual(plan.wallRuns.slice(0, 2), [[-2.78, 0, -.675, 0], [.675, 0, 2.78, 0]]);
  assert.equal(plan.wallRuns.length, 5);
});

test("overdeep shells receive one bounded entry room; inadequate openings are not enlarged", () => {
  assert.equal(buildResidenceEntryPlan("Kerran", { ...house, halfDepthM: 10 })?.floor.depthM, 9);
  for (const bad of [{ openingHeightM: 1.8 }, { openingWidthM: .72 }, { openingWidthM: 8 }, { halfWidthM: NaN }, { halfDepthM: .5 }]) {
    assert.equal(buildResidenceEntryPlan("Kerran", { ...house, ...bad }), undefined);
  }
});
