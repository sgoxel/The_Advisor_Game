import assert from "node:assert/strict";
import { test } from "node:test";
import { buildTile } from "../src/geometry.ts";
import { resolveHighlandEagle } from "../src/highland-eagle.ts";
import { rebuildNaturalSurface } from "../src/natural-surface-mesh.ts";
import { SOURCE_PRESENTATION_WIDTH, wrapSourceX } from "../src/planet.ts";
import { tileForPosition } from "../src/world.ts";
import { seededEagleCliffForCell } from "../src/world-eagle-cliff.ts";

const x = -192, z = 43;

test("one pinned SEED cliff supplies real dry rim, face and foot, not an invented perch", () => {
  const edge = seededEagleCliffForCell(x, z);
  assert.ok(edge);
  assert.match(edge.cliffId, /\/COUNTRYSIDE\/-192\/43\/0$/);
  assert.deepEqual(seededEagleCliffForCell(x + SOURCE_PRESENTATION_WIDTH / 256, z), edge);
  assert.ok(edge.reliefM > 15.98 && edge.reliefM < 16);
  assert.ok(edge.rim.position.elevation > edge.face.position.elevation);
  assert.ok(edge.face.position.elevation > edge.foot.position.elevation);
  assert.equal(resolveHighlandEagle({ id: edge.cliffId, terrain: "cliff", insideSettlement: false,
    contact: edge.rim.position, ledgeId: "", openBearing: edge.openBearing }, null, "ADVISOR-0126-ALDERWICK", "v5"), null);
  assert.equal(seededEagleCliffForCell(x, z - 1), null, "fixed neighbouring hill is not a cliff");
  assert.equal(seededEagleCliffForCell(x - 1, z), null, "fixed neighbouring lake is not a cliff");
  assert.equal(seededEagleCliffForCell(x + .1, z), null);
  assert.equal(seededEagleCliffForCell(x, 999999), null);
});

test("the emitted detail terrain contains the cliff relief at the same three coordinates", () => {
  const edge = seededEagleCliffForCell(x, z)!;
  const tile = tileForPosition(edge.face.x, edge.face.z, 15);
  const mesh = rebuildNaturalSurface(tile, buildTile(tile, { terrainOnly: true }).terrain);
  assert.equal(mesh.replaced, true);
  const { positions, indices } = mesh.geometry;
  function heightAt(p: typeof edge.face) {
    const px = wrapSourceX(p.x - (tile.minX + tile.size / 2)), pz = p.z - (tile.minZ + tile.size / 2);
    for (let k = 0; k < indices.length; k += 3) {
      const a = indices[k] * 3, b = indices[k + 1] * 3, c = indices[k + 2] * 3;
      if ([a, b, c].some(i => i >= mesh.surfaceVertices * 3)) continue;
      const u = positions[b] - positions[a], v = positions[b + 2] - positions[a + 2];
      const w = positions[c] - positions[a], t = positions[c + 2] - positions[a + 2];
      const denom = u * t - v * w;
      if (Math.abs(denom) < 1e-9) continue;
      const s = px - positions[a], r = pz - positions[a + 2], f = (s * t - r * w) / denom, g = (r * u - s * v) / denom;
      if (f >= -1e-6 && g >= -1e-6 && f + g <= 1 + 1e-6)
        return positions[a + 1] * (1 - f - g) + positions[b + 1] * f + positions[c + 1] * g;
    }
    throw new Error("No emitted surface triangle under the fixed cliff probe");
  }
  const heights = [edge.rim, edge.face, edge.foot].map(p => heightAt(p));
  assert.ok(heights[0] - heights[2] > 14.5);
  assert.ok(heights[0] > heights[1] && heights[1] > heights[2]);
  for (const [i, p] of [edge.rim, edge.face, edge.foot].entries())
    assert.ok(Math.abs(heights[i] - p.position.elevation) < .9, `${i}: ${heights[i]} vs ${p.position.elevation}`);
});
