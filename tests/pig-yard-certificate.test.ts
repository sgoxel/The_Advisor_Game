import assert from "node:assert/strict";
import { test } from "node:test";
import { type OwnedPigPasture, type PigEnclosure, type PigStock } from "../src/domestic-pigs.ts";
import { resolveCertifiedPigYard } from "../src/pig-yard-certificate.ts";
import { villages } from "../src/geography.ts";
import { settlementExteriorFor } from "../src/settlement-exterior.ts";

const lease = { pastureId: "fixture/field", farmsteadId: "fixture/farm", ownerId: "fixture/owner" };
const pasture: OwnedPigPasture = { ...lease, centre: { x: 0, z: 0 }, yawRad: 0, widthM: 24, depthM: 30 };
const stock: PigStock = { ...lease, penId: "fixture/pen", count: 4 };
const pen: PigEnclosure = { ...lease, id: stock.penId, yard: { minX: -9, maxX: 9, minZ: -8, maxZ: 8 },
  sty: { minX: -8, maxX: 8, minZ: -7, maxZ: -3 }, wallow: { minX: -8, maxX: 8, minZ: 3, maxZ: 7 } };
const cols = 18;
const index = (x: number, z: number) => (z + 8) * cols + x + 9;
type Snapshot = NonNullable<Parameters<typeof resolveCertifiedPigYard>[3]>;
function fixture(): Snapshot & { cells: (Snapshot["cells"][number])[] } {
  return {
    pastureId: lease.pastureId, penId: pen.id, frame: pasture, yard: pen.yard,
    cells: Array.from({ length: cols * 16 }, (_, i) => {
      const x = i % cols - 9, z = Math.floor(i / cols) - 8;
      return { terrain: "grassland", ownerId: lease.ownerId, clear: true, maxGrade: .02,
        maxMudDepthM: x >= -8 && x < 8 && z >= 3 && z < 7 ? .12 : 0 };
    }),
    contactAt: ({ x, z }) => ({ elevation: 20 + z * .02,
      mudDepthM: x >= -8 && x < 8 && z >= 3 && z < 7 ? .12 : 0 }),
  };
}

test("a complete owned footprint certifies four parallel swept lanes", () => {
  const result = resolveCertifiedPigYard(pasture, pen, stock, fixture());
  assert.ok(result);
  assert.equal(result.members.length, 4);
  assert.deepEqual(resolveCertifiedPigYard(pasture, pen, stock, fixture()), result);
  for (const pig of result.members) {
    assert.equal(pig.lane[0].mudDepthM, 0);
    assert.equal(pig.lane.at(-1)?.mudDepthM, .12);
  }
});

test("a blocked, unknown or foreign cell beside the centreline rejects the whole sounder", () => {
  for (const mutate of [
    (cell: NonNullable<Snapshot["cells"][number]>) => ({ ...cell, clear: false }),
    () => null,
    (cell: NonNullable<Snapshot["cells"][number]>) => ({ ...cell, ownerId: "other" }),
    (cell: NonNullable<Snapshot["cells"][number]>) => ({ ...cell, maxGrade: .3 }),
    (cell: NonNullable<Snapshot["cells"][number]>) => ({ ...cell, maxMudDepthM: .1 }),
  ]) {
    const surface = fixture(), adjacent = index(-1, 0);
    // The affected route is x=0. Only its 0.6 m swept envelope touches this cell.
    assert.equal(surface.cells[index(0, 0)]?.clear, true);
    surface.cells[adjacent] = mutate(surface.cells[adjacent]!);
    assert.equal(resolveCertifiedPigYard(pasture, pen, stock, surface), null);
  }
  const deep = fixture(), destination = index(0, 5);
  deep.cells[destination] = { ...deep.cells[destination]!, maxMudDepthM: .25 };
  assert.equal(resolveCertifiedPigYard(pasture, pen, stock, deep), null);
  const incomplete = fixture();
  incomplete.cells.pop();
  assert.equal(resolveCertifiedPigYard(pasture, pen, stock, incomplete), null);
  assert.equal(resolveCertifiedPigYard(pasture, pen, stock, { ...fixture(), penId: "other" }), null);
  assert.equal(resolveCertifiedPigYard({ ...pasture, yawRad: .1 }, pen, stock, fixture()), null);
  assert.equal(resolveCertifiedPigYard(pasture, { ...pen, yard: { ...pen.yard, minX: -10, maxX: 8 } }, stock, fixture()), null);
});

test("fixed SEED Deep Sablewell field and farmer are not a pig pen or water authorization", () => {
  const village = villages.find(p => p.name === "Deep Sablewell")!;
  const plan = settlementExteriorFor(village);
  const farm = plan.plots.find(p => p.service === "farmstead")!;
  const field = plan.plots.find(p => p.id.endsWith("/PLOT/FIELD/1"))!;
  assert.ok(farm.ownerId);
  assert.equal(field.fieldForm, "pasture");
  assert.equal(field.ownerId, undefined);
  const ownedFixture = { ...pasture, farmsteadId: farm.id, pastureId: field.id, ownerId: farm.ownerId };
  assert.equal(resolveCertifiedPigYard(ownedFixture, null, null, null), null);
});
