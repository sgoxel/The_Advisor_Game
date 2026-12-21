import test from "node:test";
import assert from "node:assert/strict";
import { placeResidenceEntry } from "../src/residence-entry-placement.ts";
import { buildResidenceEntryPlan } from "../src/residence-entry-plan.ts";
import { residenceInteriorSource } from "../src/residence-interior-source.ts";
import { sourceUnitsPerMetreAt } from "../src/physical-scale.ts";
import { SOURCE_PRESENTATION_WIDTH, wrapSourceX } from "../src/planet.ts";

const fixture = {
  kind: "residence", code: "Millwell",
  x: -30818.430299504722, z: 14953.6824095376, y: 22.172753280550335,
  yawRad: -1.9883954415055953, widthM: 6, depthM: 9, house: { wallHeightM: 3 },
  entranceX: -30818.717943948617, entranceZ: 14953.562893101353,
};
const approx = (actual: number, expected: number) => {
  assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} vs ${expected}`);
};
function historicOffset(h: typeof fixture, x: number, z: number) {
  const u = sourceUnitsPerMetreAt(h.z), s = Math.sin(h.yawRad), c = Math.cos(h.yawRad);
  return {
    x: wrapSourceX(h.x + (x * c + z * s) * u.x),
    z: h.z + (-x * s + z * c) * u.z,
  };
}
function createPlaced(h: typeof fixture, y = h.y) {
  const s = residenceInteriorSource(h, 8);
  assert.ok(s);
  const p = buildResidenceEntryPlan("Kerran", s);
  assert.ok(p);
  const entry = placeResidenceEntry("Kerran",s,p,y);
  assert.ok(entry);
  return { s, p, entry };
}

test("Millwell threshold and both jambs coincide with the authored facade", () => {
  const { entry, p } = createPlaced(fixture);
  for (const x of [0, -p.opening.widthM/2, p.opening.widthM/2]) {
    const actual = entry.toWorld(x, 0), expected = historicOffset(fixture, x, fixture.depthM/2);
    approx(actual.x, expected.x); approx(actual.z, expected.z);
  }
  const centre = entry.toWorld(0,fixture.depthM/2);
  approx(centre.x, fixture.x); approx(centre.z, fixture.z);
  const outside = entry.fromWorld({...historicOffset(fixture,0,fixture.depthM/2+1),y:fixture.y});
  approx(outside.inwardM,-1);
  const backWall = entry.toWorld(0,p.floor.depthM);
  const innerBack = historicOffset(fixture,0,-fixture.depthM/2+.22);
  approx(backWall.x,innerBack.x); approx(backWall.z,innerBack.z);
});
test("the closed leaf stays recessed and aligned even if the floor differs", () => {
  const { entry, p } = createPlaced(fixture,fixture.y+.04);
  const leaf = entry.closedLeaf, oldLeaf = historicOffset(fixture,0,fixture.depthM/2-.34);
  approx(leaf.centerBottom.x,oldLeaf.x); approx(leaf.centerBottom.z,oldLeaf.z);
  approx(leaf.centerBottom.y,fixture.y-.075);
  approx(leaf.widthM,p.opening.widthM+.04); approx(leaf.heightM,p.opening.heightM+.095);
  approx(leaf.thicknessM,.07);
  approx(entry.toWorld(0,0).y,fixture.y+.04);
});
test("wrapped gallery positions round-trip without jumping across the map", () => {
  const h = { ...fixture, x: SOURCE_PRESENTATION_WIDTH/2-.03, yawRad: Math.PI/2 };
  const anchor = historicOffset(h,0,h.depthM/2);
  const { entry } = createPlaced({ ...h, entranceX: anchor.x, entranceZ: anchor.z });
  assert.ok(entry.toWorld(0,0).x < 0);
  assert.ok(entry.toWorld(0,4.6).x > 0);
  const local=entry.fromWorld(entry.toWorld(.4,4.6,1.2));
  approx(local.acrossM,.4); approx(local.inwardM,4.6); approx(local.aboveFloorM,1.2);
});
test("a plan from another site, campaign or invalid physical placement is not projected", () => {
  const { s, p } = createPlaced(fixture);
  assert.equal(placeResidenceEntry("Alderwick",s,p,fixture.y),undefined);
  assert.equal(placeResidenceEntry("Kerran",{...s,interiorId:"different"},p,fixture.y),undefined);
  assert.equal(placeResidenceEntry("Kerran",{...s,openingWidthM:1},p,fixture.y),undefined);
  assert.equal(placeResidenceEntry("Kerran",{...s,unitsPerMetreX:0},p,fixture.y),undefined);
  assert.equal(placeResidenceEntry("Kerran",s,p,NaN),undefined);
});
