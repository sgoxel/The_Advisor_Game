import assert from "node:assert/strict";
import test from "node:test";
import { cities } from "../src/geography.ts";
import { buildVegetationGeometry } from "../src/vegetation-render.ts";
import { buildCloseForestTrees, closeForestTreeProfile } from "../src/fps-forest-scene.ts";
import { vegetationForTile } from "../src/vegetation.ts";
import type { Tile } from "../src/world.ts";

function tile(minX: number, minZ: number, size = 256): Tile {
  return {
    level: 0,
    x: 0,
    z: 0,
    key: `render/${minX}/${minZ}/${size}`,
    size,
    minX,
    minZ,
  };
}

function populatedTile() {
  for (let index = 0; index < Math.min(24, cities.length); index++) {
    const place = cities[index],
      inward = place.x > 0 ? -1 : 1,
      candidate = tile(
        place.x + inward * (500 + (index % 3) * 36),
        place.z + (index % 2 === 0 ? -180 : 180),
      );
    if (vegetationForTile(candidate).features.length) return candidate;
  }
  throw new Error("No populated seeded vegetation render probe found");
}

test("presentation silhouette geometry is deterministic and telemetry matches actual buffers", () => {
  const sample = populatedTile(),
    first = buildVegetationGeometry(sample),
    second = buildVegetationGeometry(sample),
    triangles = first.geometry.indices.length / 3;
  assert.deepEqual(first, second);
  assert.equal(first.telemetry.triangles, triangles);
  assert.ok(first.telemetry.visibleInstances > 0);
  assert.ok(triangles <= first.telemetry.maxTriangles);
  assert.equal(first.telemetry.drawCalls, 1);
  assert.equal(first.telemetry.materialCount, 1);
  assert.ok(first.geometry.positions.every(Number.isFinite));
});

test("near crowns have three independent start heights with deterministic branch budgets", () => {
  for (const family of ["conifer-boreal", "temperate-deciduous-mixed", "warm-dry-woodland"] as const) {
    const sample = tile(0,0,2);
    const patches = [0,1,2].flatMap(bucket => [0,1,2,3].map(i => ({
      code: `test-${family}-${bucket}-${i}`, x: .45+i*.2, z:.55+bucket*.25,
      y: 20, radiusM:3.5, heightM:11, family, variant: bucket*2**19+i*2**14,
    })));
    const profiles = patches.map(closeForestTreeProfile);
    assert.deepEqual(new Set(profiles.map(p=>p.name)),new Set(["low","medium","high"]));
    assert.ok(Math.max(...profiles.map(p=>p.firstFoliageM))-Math.min(...profiles.map(p=>p.firstFoliageM))>=1.5);
    assert.equal(new Set(profiles.map(p=>p.heightM)).size,3);
    const fps = buildCloseForestTrees(sample,patches);
    assert.deepEqual(fps,buildCloseForestTrees(sample,patches));
    for (const patch of patches) {
      const next = buildCloseForestTrees(sample,[patch]);
      const delta = next.indices.length/3-(family==="conifer-boreal"?22:29);
      assert.equal(delta,closeForestTreeProfile(patch).branches*7+(family==="conifer-boreal"?12:19));
      assert.ok(delta<=48);
      assert.ok(next.positions.every(Number.isFinite));
      assert.ok(next.normals.every(Number.isFinite));
    }
  }
});
