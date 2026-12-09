import assert from "node:assert/strict";
import { test } from "node:test";
import { dogRouteCertificate, type DogRouteSnapshot } from "../src/dog-route-certificate.ts";
import { dogTerrainGradeCells, withEmittedDogTerrainGrades } from "../src/dog-terrain-evidence.ts";
import { villages } from "../src/geography.ts";
import { sourceUnitsPerMetreAt } from "../src/physical-scale.ts";
import { wrapSourceX } from "../src/planet.ts";
import { certifiedDomesticDogForSettlementHome, seededDogHousehold } from "../src/world-domestic-dog.ts";
import { featuresFor, tileForPosition } from "../src/world.ts";

test("projected terrain coverage cannot be faked by duplicate triangles or a skirt", () => {
  const origin = { x: 0, z: 0 }, u = sourceUnitsPerMetreAt(0);
  const tile = { minX: -1, minZ: -1, size: 2 }, grid = { minX: -1, minZ: -1, width: 2, depth: 2 };
  const vertices = [-2, 2].flatMap(z => [-2, 2].flatMap(x => [u.x * x, 8 + x * .2, u.z * z]));
  const positions = new Float32Array([...vertices, 0, 0, 0]);
  const resolve = (tri: number[], n = 4) => dogTerrainGradeCells(origin, grid, tile, {
    positions, indices: Uint32Array.from(tri), surfaceVertices: n,
  });
  const valid = resolve([0, 1, 2, 1, 3, 2])!;
  assert.ok(valid.every(g => g !== null && Math.abs(g - .2) < 1e-5));
  const missing = resolve([0, 1, 2])!;
  const double = resolve([0, 1, 2, 0, 1, 2])!;
  assert.equal(missing[3], null);
  assert.equal(double[0], null);
  assert.deepEqual(resolve([0, 1, 2, 1, 3, 2, 4, 1, 2]), valid, "skirt is excluded from grade coverage");
  assert.equal(resolve([0, 1, 99]), null);
});

test("the fixed dog route uses real terrain triangle bounds without inventing access rights", () => {
  const place = villages[0], index = 37, h = seededDogHousehold(place, index)!;
  const { home, settlementId, homeId, ownerId } = h, u = sourceUnitsPerMetreAt(home.z);
  const tile = tileForPosition(home.x, home.z, 13);
  const snapshot: DogRouteSnapshot = { origin: home, settlementId, homeId, ownerId, minX: -8, minZ: -8,
    width: 16, depth: 16, cells: Array.from({ length: 256 }, () => ({ access: "public", dry: true, clear: true, maxGrade: 0 })) };
  const out = withEmittedDogTerrainGrades(h, snapshot, tile);
  assert.ok(out);
  const covered = out.cells.filter(c => c !== null);
  assert.ok(covered.length > 200);
  assert.ok(covered.every(c => c.maxGrade >= 0));
  const at = (x: number, z: number) => ({ x: wrapSourceX(home.x + x * u.x), z: home.z + z * u.z });
  const s = Math.sin(h.facingRad), c = Math.cos(h.facingRad);
  const route = [home, at(2.2 * s, 2.2 * c), at(3.8 * s + .3 * c, 3.8 * c - .3 * s)];
  const registered = { id: "controlled-dog-terrain", ownerId, homeId, settlementId };
  const features = featuresFor(tile);
  const dog = certifiedDomesticDogForSettlementHome(place, index, registered, route, out, features);
  assert.ok(dog);
  const bad = Array.from(snapshot.cells);
  bad[8 * 16 + 8] = null; // No campaign clearance at the start, despite real ground beneath it.
  const denied = withEmittedDogTerrainGrades(h, { ...snapshot, cells: bad }, tile)!;
  assert.equal(dogRouteCertificate(h, denied, [])!(home, route[1], .45), false);
  assert.equal(denied.cells[8 * 16 + 8], null);
  assert.equal(withEmittedDogTerrainGrades(h, { ...snapshot, ownerId: "wrong" }, tile), null);
  console.log(`Dog rendered ground: ${covered.length}/256 cells, max certified rise/run ${Math.max(...covered.map(p => p.maxGrade)).toFixed(5)}`);
});
