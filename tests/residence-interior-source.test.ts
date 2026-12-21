import test from "node:test";
import assert from "node:assert/strict";
import { residenceInteriorSource, residencePrewarmCandidate } from "../src/residence-interior-source.ts";
import { sourceUnitsPerMetreAt } from "../src/physical-scale.ts";
import { wrapSourceX, SOURCE_PRESENTATION_WIDTH } from "../src/planet.ts";

// Measured canonical Kerran/Alderwick Millwell House fixture from #358.
const measured = {
  kind: "residence", code: "Millwell fixture",
  x: -30818.430299504722, z: 14953.6824095376, y: 22.172753280550335,
  yawRad: -1.9883954415055953, widthM: 6, depthM: 9, house: { wallHeightM: 3 },
  entranceX: -30818.717943948617, entranceZ: 14953.562893101353,
};

function point(feature: typeof measured, lx: number, lz: number) {
  const units = sourceUnitsPerMetreAt(feature.z), c = Math.cos(feature.yawRad), s = Math.sin(feature.yawRad);
  return [wrapSourceX(feature.x + (lx * c + lz * s) * units.x), feature.z + (-lx * s + lz * c) * units.z] as const;
}

test("real rotated residence source uses world metres from each wall", () => {
  const src = residenceInteriorSource(measured, 8);
  assert.ok(src);
  assert.equal(src.openingWidthM, 1.35);
  for (const [lx, lz, expected] of [[0, 8.5, 16], [0, -8.5, 16], [7, 0, 16], [-7, 0, 16], [0, 10.5, 36]]) {
    const actual = residencePrewarmCandidate(src, ...point(measured, lx, lz)).distanceSquaredM;
    assert.ok(Math.abs(actual - expected) < 1e-7, `${lx}, ${lz}: ${actual}`);
  }
});

test("wrong facade, incomplete data, coarse detail and distant supplements do not emit sources", () => {
  assert.equal(residenceInteriorSource(measured, 16), undefined);
  assert.equal(residenceInteriorSource({ ...measured, fpsSupplement: true }, 8), undefined);
  assert.equal(residenceInteriorSource({ ...measured, kind: "service" }, 8), undefined);
  assert.equal(residenceInteriorSource({ ...measured, entranceX: undefined }, 8), undefined);
  const [entranceX, entranceZ] = point(measured, 0, -measured.depthM / 2);
  assert.equal(residenceInteriorSource({ ...measured, entranceX, entranceZ }, 8), undefined);
});

test("crossing the wrapped world seam does not split a residence's metric footprint", () => {
  const feature = { ...measured, x: SOURCE_PRESENTATION_WIDTH / 2 - .03, yawRad: Math.PI / 2 };
  const [entranceX, entranceZ] = point(feature, 0, feature.depthM / 2);
  const src = residenceInteriorSource({ ...feature, entranceX, entranceZ }, 8);
  assert.ok(src);
  assert.ok(entranceX < 0);
  const position = point(feature, 0, 8.5);
  assert.ok(Math.abs(residencePrewarmCandidate(src, ...position).distanceSquaredM - 16) < 1e-7);
});

test("rotated Kerran side and rear reject exactly five metres after source-coordinate conversion", () => {
  const src = residenceInteriorSource(measured, 8);
  assert.ok(src);
  const sides = [(d: number) => [3 + d, 0], (d: number) => [-3 - d, 0], (d: number) => [0, -4.5 - d]];
  for (const side of sides) for (const m of [4.99, 5, 5.01]) {
    const [x, z] = side(m);
    const actual = residencePrewarmCandidate(src, ...point(measured, x, z)).distanceSquaredM;
    assert.ok(Math.abs(actual - m * m) < 1e-7, `${x}, ${z}: ${actual}`);
    assert.equal(actual < 25, m < 5, `${x}, ${z}: ${actual}`);
  }
});

test("canonical residence carries the authored room program without inventing one", () => {
  const withRooms = (roomCount: number) => residenceInteriorSource({
    ...measured, house: {...measured.house, roomCount, storeys: 2}
  }, 8);
  assert.equal(withRooms(6)?.authoredRoomCount, 6);
  assert.equal(withRooms(6)?.authoredStoreys, 2);
  assert.equal(withRooms(1)?.authoredRoomCount, 1);
  assert.equal(withRooms(0)?.authoredRoomCount, undefined);
  assert.equal(withRooms(1.5)?.authoredRoomCount, undefined);
  assert.equal(residenceInteriorSource(measured, 8)?.authoredRoomCount, undefined);
});
