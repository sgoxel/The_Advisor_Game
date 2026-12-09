import assert from "node:assert/strict";
import { test } from "node:test";
import { DOG_GAIT_PHASES,DOG_GAIT_STRIDE_M,dogPoseForAction, domesticDogModel } from "../src/domestic-dog-model.ts";

test("each dog pose fits the swept path in both tiers and preserves ground contact", () => {
  for (const pose of ["stand","sniff",...DOG_GAIT_PHASES] as const) {
    const high = domesticDogModel("hero", pose), near = domesticDogModel("close", pose);
    assert.ok(high.triangles <= 650 && near.triangles <= 450 && near.triangles < high.triangles);
    for (const mesh of [high, near]) {
      assert.ok(mesh.positions.every(Number.isFinite));
      assert.ok(mesh.radiusM < .45 && mesh.radiusM > .39, String(mesh.radiusM));
      assert.equal(mesh.minY, 0);
      assert.ok(mesh.maxY < .64 && mesh.maxY > .56);
      const stance=mesh.paws.filter(p=>p[1]===0).length;
      if(typeof pose==="number")assert.ok(stance===2||stance===3);
      else assert.equal(stance,4);
      assert.equal(mesh.colors.length, mesh.positions.length / 3 * 4);
    }
    assert.deepEqual(high.paws, near.paws);
  }
  assert.ok(domesticDogModel("hero", "sniff").noseY < .07);
  assert.ok(domesticDogModel("hero", "stand").noseY > .44);
});

test("dog gait is periodic over travelled distance, with four separately phased paws", () => {
  assert.equal(dogPoseForAction("home", 150), "stand");
  assert.equal(dogPoseForAction("sniff", 151), "sniff");
  const delta=DOG_GAIT_STRIDE_M/8;
  const phases=DOG_GAIT_PHASES.map(p=>dogPoseForAction("outbound",(p+.5)*delta));
  assert.deepEqual(phases,DOG_GAIT_PHASES);
  assert.deepEqual(phases,DOG_GAIT_PHASES.map(p=>dogPoseForAction("returning",(p+8.5)*delta)));
  for(let paw=0;paw<4;paw++){
    const trajectory=DOG_GAIT_PHASES.map(p=>domesticDogModel("hero",p).paws[paw]);
    assert.ok(trajectory.some(v=>v[1]>.04));
    for(let i=0;i<8;i++){
      const a=trajectory[i],b=trajectory[(i+1)%8];
      if(a[1]===0&&b[1]===0)assert.ok(Math.abs(b[2]-a[2]+delta)<1e-9);
    }
  }
  assert.equal(new Set([0,1,2,3].map(paw=>DOG_GAIT_PHASES.map(p=>domesticDogModel("hero",p).paws[paw][1]).join(","))).size,4);
});
