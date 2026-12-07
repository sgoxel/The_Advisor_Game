import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseGlb } from "../src/asset-meshes.ts";

test("both cattle tiers have planted geometry and a visibly lower grazing muzzle", () => {
  for (const tier of ["hero", "close"] as const) {
    const read = (pose: string) => parseGlb(Uint8Array.from(readFileSync(new URL(`../src/models/cow_${tier}_${pose}.glb`, import.meta.url))).buffer);
    const upright = read("upright"), graze = read("graze");
    for (const asset of [upright, graze]) {
      assert.ok(asset.triangles <= (tier === "hero" ? 900 : 450));
      assert.ok(asset.positions.every(Number.isFinite));
      assert.ok(asset.indices.every(i => i < asset.positions.length / 3));
      const ys = asset.positions.filter((_, i) => i % 3 === 1);
      assert.ok(Math.min(...ys) < .018);
      assert.ok(Math.max(...ys) > 1.1 && Math.max(...ys) < 1.7);
    }
    const noseMin = (a: ReturnType<typeof read>) => Math.min(...Array.from({ length: a.positions.length / 3 }, (_, i) => i)
      .filter(i => a.positions[i * 3 + 2] > .9).map(i => a.positions[i * 3 + 1]));
    assert.ok(noseMin(upright) - noseMin(graze) > .27);
  }
});
