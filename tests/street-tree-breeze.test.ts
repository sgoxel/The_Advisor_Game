import test from "node:test";
import assert from "node:assert/strict";
import { buildTile } from "../src/geometry.ts";
import { cities } from "../src/geography.ts";

// WP-S007-004-002: settlement street trees must sway at the crown while their
// trunks stay planted, exactly like the forest canopy.

/** Find a real detail tile beside a city that actually contains street trees. */
function streetTreeTile() {
  const place = cities[0];
  for (const size of [4, 8]) {
    for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) {
      const minX = Math.floor((place.x + dx * size) / size) * size,
        minZ = Math.floor((place.z + dz * size) / size) * size;
      if (Math.abs(minX) >= 131_072 || Math.abs(minZ) >= 131_072) continue;
      const tile = {
        key: "test", minX, minZ, size, level: 0,
        x: (minX + 131_072) / size, z: (minZ + 131_072) / size,
      } as never;
      const geometry = buildTile(tile)?.streetTrees;
      if (geometry && geometry.positions.length > 0) return geometry;
    }
  }
  return undefined;
}

test("WP-S007-004-002 street trees sway their leaves but not their trunks", () => {
  const geometry = streetTreeTile();
  assert.ok(geometry, "expected a real settlement tile with street trees");
  const sway = geometry!.leafSway;
  assert.ok(sway, "a tile with street trees must emit a leafSway channel");
  assert.ok(sway instanceof Float32Array, "weights are float32 for the WebGPU 4-byte stride");
  assert.equal(sway!.length, geometry!.positions.length / 3, "one weight per vertex");

  let moving = 0, rigid = 0, peak = 0;
  for (let i = 0; i < sway!.length; i++) {
    if (sway![i] === 0) rigid++;
    else moving++;
    peak = Math.max(peak, sway![i]);
  }
  assert.ok(moving > 0, "leaf cones must have non-zero weight");
  assert.ok(rigid > 0, "the trunk and any rigid street furniture must stay planted");
  assert.ok(peak >= 0.8, `a crown tip should approach full weight, saw ${peak}`);
});

test("WP-S007-004-002 street-tree breeze weight rises from crown base to tip", () => {
  const geometry = streetTreeTile()!;
  const sway = geometry.leafSway!;
  const ys = geometry.positions;
  const moving: { y: number; w: number }[] = [];
  for (let i = 0; i < sway.length; i++) if (sway[i] > 0) moving.push({ y: ys[i * 3 + 1], w: sway[i] });
  assert.ok(moving.length >= 6, `expected several moving vertices, saw ${moving.length}`);
  moving.sort((a, b) => a.y - b.y);
  assert.ok(moving[moving.length - 1].w >= 0.8, "the highest leaf vertex should be near full weight");
  assert.ok(moving[0].w < 0.5, `the lowest leaf vertex should be gentle, saw ${moving[0].w}`);
});
