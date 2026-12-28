import assert from "node:assert/strict";
import { test } from "node:test";
import { domesticPigModel, pigPoseForAction, type PigPose } from "../src/domestic-pig-model.ts";

test("every pig pose and tier fits the full certified body envelope and contacts the bed", () => {
  const poses: PigPose[] = ["rest", "root", "wallow", "walk-a", "walk-b"];
  for (const pose of poses) {
    const hero = domesticPigModel("hero", pose), close = domesticPigModel("close", pose);
    assert.ok(hero.triangles > close.triangles && hero.triangles < 850 && close.triangles < 450);
    for (const mesh of [hero, close]) {
      assert.ok(mesh.radiusM < .6);
      assert.equal(mesh.minY, 0);
      assert.equal(mesh.colors.length * 3, mesh.positions.length * 4);
      assert.ok(mesh.positions.every(Number.isFinite));
      let count = 0;
      for (let i = 0; i < mesh.positions.length; i += 9) {
        const a = mesh.positions.subarray(i, i + 3), b = mesh.positions.subarray(i + 3, i + 6), c = mesh.positions.subarray(i + 6, i + 9);
        const u = b.map((v, j) => v - a[j]), v = c.map((q, j) => q - a[j]);
        assert.ok(Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2],
          u[0] * v[1] - u[1] * v[0]) > 1e-9);
        if (a[1] === 0 && b[1] === 0 && c[1] === 0) count++;
      }
      assert.equal(count, pose.startsWith("walk") ? 4 : 8);
    }
  }
});

test("earthed rooting muzzle and crouched wallow read differently, without shifting ground contact", () => {
  const rest = domesticPigModel("hero", "rest"), root = domesticPigModel("hero", "root"), wallow = domesticPigModel("hero", "wallow");
  assert.ok(root.noseY < .08);
  assert.ok(wallow.noseY - .05 > .12, "muzzle clears the 12 cm mud surface");
  assert.ok(wallow.maxY < rest.maxY - .1);
  assert.equal(pigPoseForAction("root", 2), "root");
  assert.equal(pigPoseForAction("wallow", 2), "wallow");
  assert.equal(pigPoseForAction("walk", 2), "walk-a");
  assert.equal(pigPoseForAction("walk", 3), "walk-b");
});
