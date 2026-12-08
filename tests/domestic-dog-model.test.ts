import assert from "node:assert/strict";
import { test } from "node:test";
import { dogPoseForAction, domesticDogModel } from "../src/domestic-dog-model.ts";

test("each dog pose fits the swept path in both tiers and preserves ground contact", () => {
  for (const pose of ["stand", "sniff", "step-a", "step-b"] as const) {
    const high = domesticDogModel("hero", pose), near = domesticDogModel("close", pose);
    assert.ok(high.triangles <= 650 && near.triangles <= 450 && near.triangles < high.triangles);
    for (const mesh of [high, near]) {
      assert.ok(mesh.positions.every(Number.isFinite));
      assert.ok(mesh.radiusM < .45 && mesh.radiusM > .39, String(mesh.radiusM));
      assert.equal(mesh.minY, 0);
      assert.ok(mesh.maxY < .64 && mesh.maxY > .56);
      assert.equal(mesh.paws.filter(p => p[1] === 0).length, pose.startsWith("step") ? 2 : 4);
      assert.equal(mesh.colors.length, mesh.positions.length / 3 * 4);
    }
    assert.deepEqual(high.paws, near.paws);
  }
  assert.ok(domesticDogModel("hero", "sniff").noseY < .07);
  assert.ok(domesticDogModel("hero", "stand").noseY > .44);
});

test("dog pose responds to fixed Fantasy ticks, not camera or render time", () => {
  assert.equal(dogPoseForAction("home", 150), "stand");
  assert.equal(dogPoseForAction("sniff", 151), "sniff");
  assert.equal(dogPoseForAction("outbound", 151), "step-a");
  assert.equal(dogPoseForAction("returning", 152), "step-b");
  assert.equal(dogPoseForAction("returning", 151), "step-a");
});
