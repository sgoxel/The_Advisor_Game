import assert from "node:assert/strict";
import { test } from "node:test";
import { EAGLE_HORIZONTAL_CLEARANCE_M, EAGLE_UPPER_CLEARANCE_M } from "../src/highland-eagle.ts";
import { eaglePoseForAction, highlandEagleModel, type EaglePose } from "../src/highland-eagle-model.ts";

test("both rendered tiers, including the banked and lowered wings, fit the certified sweep", () => {
  const poses: EaglePose[] = ["perch","launch","glide","downstroke","bank","brake"];
  for (const pose of poses) {
    const hero = highlandEagleModel("hero",pose), close = highlandEagleModel("close",pose);
    assert.ok(hero.triangles > close.triangles && hero.triangles < 800 && close.triangles < 420);
    for (const mesh of [hero, close]) {
      for (let i=0; i<mesh.positions.length; i+=3) {
        const [x,y,z] = mesh.positions.subarray(i,i+3);
        assert.ok(Math.hypot(x,z) <= EAGLE_HORIZONTAL_CLEARANCE_M, `${pose}: radial ${Math.hypot(x,z)}`);
        assert.ok(y >= 0 && y <= EAGLE_UPPER_CLEARANCE_M, `${pose}: Y ${y}`);
      }
      assert.equal(mesh.positions.length*4, mesh.colors.length*3);
      if (pose === "perch" || pose === "launch") {
        assert.ok(mesh.feet.some(p=>p[0]<0) && mesh.feet.some(p=>p[0]>0));
        assert.ok(mesh.feet.every(p=>p[1]===0 && Math.hypot(p[0],p[2])<.20));
      }
    }
  }
  assert.ok(Math.max(...highlandEagleModel("hero","glide").positions.filter((_,i)=>i%3===0)) > 1.10);
});

test("visual pose lookup resolves stance, departure, arrival and flight from action and tick only", () => {
  assert.equal(eaglePoseForAction("perch", 0), "perch");
  assert.equal(eaglePoseForAction("takeoff", 0), "launch");
  assert.equal(eaglePoseForAction("land", 99), "brake");
  assert.equal(eaglePoseForAction("soar", 8), "downstroke");
  assert.equal(eaglePoseForAction("soar", 9), "bank");
  assert.equal(eaglePoseForAction("soar", 11), "glide");
});
