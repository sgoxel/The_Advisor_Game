import test from "node:test";
import assert from "node:assert/strict";
import { buildVegetationGeometry } from "../src/vegetation-render.ts";
import { buildTile } from "../src/geometry.ts";
import { cities } from "../src/geography.ts";

// WP-S007-004-002: tree crowns must be able to sway while trunks stay planted.
// The shader multiplies its offset by the per-vertex `leafSway` weight, so the
// geometry contract is what decides this: a trunk vertex must be 0 and a crown tip
// must approach 1. Asserted on geometry generated from the real SEED world.

/** A real 256-unit tile beside Ashcrest that the SEED world fills with trees. */
function detailTile() {
  const place = cities[0];
  return { key: "test", minX: place.x - 256, minZ: place.z + 256, size: 256, level: 2 } as never;
}

test("WP-S007-004-002 canopy geometry carries a breeze weight that trunks never get", () => {
  const { geometry } = buildVegetationGeometry(detailTile());
  const sway = geometry.leafSway;
  assert.ok(sway, "a tile with trees must emit a leafSway channel");
  const vertices = geometry.positions.length / 3;
  assert.equal(sway!.length, vertices, "one weight per vertex");
  // WebGPU requires a vertex buffer stride that is a multiple of 4 bytes; one float
  // per vertex gives exactly that (a 1-byte Uint8 stream made it reject the pipeline).
  assert.ok(sway instanceof Float32Array, "weights must be 32-bit floats for a 4-byte stride");
  assert.equal(sway!.BYTES_PER_ELEMENT, 4, "stride in bytes would be a multiple of 4");

  // Some vertices are moving and some are rigid: otherwise either nothing sways or
  // everything (including trunks and rocks) does.
  let moving = 0, rigid = 0, peak = 0;
  for (let i = 0; i < vertices; i++) {
    if (sway![i] === 0) rigid++;
    else moving++;
    peak = Math.max(peak, sway![i]);
  }
  assert.ok(moving > 0, "crowns must have non-zero weight");
  assert.ok(rigid > 0, "trunks, rocks and props must stay rigid");
  assert.ok(peak >= 0.8, `a crown tip should approach full weight, saw peak ${peak}`);
});

test("WP-S007-004-002 the breeze weight rises with height inside a crown", () => {
  // A crown tip must move more than its base, which is what reads as leaves swaying
  // rather than the whole tree sliding. Compare the highest and lowest moving
  // vertices directly, so the check does not depend on how trees cluster in a tile.
  const { geometry } = buildVegetationGeometry(detailTile());
  const sway = geometry.leafSway!;
  const vertices = geometry.positions.length / 3;

  const moving: { y: number; w: number }[] = [];
  for (let i = 0; i < vertices; i++) {
    if (!sway[i]) continue;
    moving.push({ y: geometry.positions[i * 3 + 1], w: sway[i] });
  }
  assert.ok(moving.length >= 20, `expected many moving vertices, saw ${moving.length}`);
  moving.sort((a, b) => a.y - b.y);
  const slice = Math.max(3, Math.floor(moving.length * 0.1));
  const mean = (xs: { w: number }[]) => xs.reduce((s, x) => s + x.w, 0) / xs.length;
  const low = mean(moving.slice(0, slice)), high = mean(moving.slice(-slice));
  assert.ok(high > low,
    `higher canopy must sway more (lowest decile ${low.toFixed(2)} vs highest ${high.toFixed(2)})`);
  // And the very top approaches the full weight while the lowest moving vertices
  // are close to their crown base.
  assert.ok(moving[moving.length - 1].w >= 0.8, "the highest crown vertex should be near full weight");
  assert.ok(moving[0].w < 0.5, `the lowest moving vertex should be gentle, saw ${moving[0].w}`);
});

test("WP-S007-004-002 a tile without trees emits no breeze channel at all", () => {
  // Open water has no trees; the geometry must not claim a canopy channel, so the
  // plain material keeps being used there and nothing changes for those tiles.
  const { geometry } = buildVegetationGeometry({
    key: "ocean", minX: 0, minZ: -60_000, size: 64, level: 2,
  } as never);
  assert.equal(geometry.leafSway, undefined, "no trees means no canopy weight");
});

test("WP-S007-004-002 settlement park and garden trees sway their crowns", () => {
  // Trees in squares and gardens (closeDetail) come from addSeatTree/addTree/
  // addShadeTree in geometry.ts rather than the forest canopy, so they need the
  // same leafSway contract to move with the shared breeze.
  const place = cities[0];
  let checked = 0;
  for (const size of [2, 4]) {
    for (let dx = -8; dx <= 8 && checked < 1; dx++) for (let dz = -8; dz <= 8 && checked < 1; dz++) {
      const minX = Math.floor((place.x + dx * size) / size) * size,
        minZ = Math.floor((place.z + dz * size) / size) * size;
      if (Math.abs(minX) >= 131_072 || Math.abs(minZ) >= 131_072) continue;
      const tile = { key: "t", minX, minZ, size, level: 0, x: (minX + 131_072) / size, z: (minZ + 131_072) / size } as never;
      let geometry;
      try { geometry = buildTile(tile).closeDetail; } catch { continue; }
      const sway = geometry?.leafSway;
      if (!sway) continue;
      const moving = Array.from(sway).filter((v) => v > 0).length;
      if (!moving) continue;
      assert.ok(sway instanceof Float32Array, "weights are float32 for the 4-byte WebGPU stride");
      assert.equal(sway.length, geometry!.positions.length / 3, "one weight per vertex");
      assert.ok(Math.max(...sway) >= 0.8, "a park-tree crown tip should approach full weight");
      checked++;
    }
  }
  assert.equal(checked, 1, "expected a real closeDetail tile with swaying park trees");
});