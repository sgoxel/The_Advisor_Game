import assert from "node:assert/strict";
import { test } from "node:test";
import { WOLF_ROUTE_RADIUS_M } from "../src/wild-wolf-pack.ts";
import { wildWolfModel, wolfPoseForState, type WolfPose } from "../src/wild-wolf-model.ts";

test("both wolf meshes keep all six poses grounded and inside the certified swept footprint", () => {
  const poses: WolfPose[] = ["stand", "watch", "walk-a", "walk-b", "run-a", "run-b"];
  for (const pose of poses) {
    const moving = pose.startsWith("walk-") || pose.startsWith("run-");
    const near = wildWolfModel("hero", pose), far = wildWolfModel("close", pose);
    assert.ok(near.triangles <= 650);
    assert.ok(far.triangles <= 450 && far.triangles < near.triangles);
    assert.deepEqual(near.paws, far.paws);
    for (const model of [near, far]) {
      assert.equal(model.colors.length, model.positions.length / 3 * 4);
      assert.equal(model.paws.filter(p => p[1] === 0).length, moving ? 2 : 4);
      let top = 0, low = Infinity, radial = 0;
      for (let i = 0; i < model.positions.length; i += 3) {
        const [x,y,z] = model.positions.subarray(i,i+3);
        assert.ok(Number.isFinite(y) && Number.isFinite(x) && Number.isFinite(z));
        low = Math.min(low, y); top = Math.max(top, y); radial = Math.max(radial, Math.hypot(x,z));
      }
      assert.equal(low, 0);
      assert.ok(pose.startsWith("run-") ? top > .67 && top < .74 : top > .78 && top < .87);
      assert.ok(radial < WOLF_ROUTE_RADIUS_M && radial > .60);
    }
  }
});
test("wolf stance is a pure view of simulation identity, action and Fantasy tick", () => {
  const state = { code: "wolf/1", action: "watch" as const };
  assert.equal(wolfPoseForState(state, 120), "watch");
  assert.equal(wolfPoseForState({ ...state, action: "rest" }, 120), "stand");
  assert.equal(wolfPoseForState({ ...state, action: "roam" }, 120), "walk-a");
  assert.equal(wolfPoseForState({ ...state, action: "pursue" }, 121), "run-b");
  assert.equal(wolfPoseForState({ ...state, action: "recover" }, 120), "walk-a");
  assert.equal(wolfPoseForState({ ...state, code: "wolf/2", action: "roam" }, 120), "walk-b");
});
