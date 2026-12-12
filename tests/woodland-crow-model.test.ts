import test from "node:test";
import assert from "node:assert/strict";
import { crowPointOnLimb } from "../src/crow-perch-pose.ts";
import { forestPerchLimb,type LimbPoint } from "../src/forest-perch-limb.ts";
import { crowPoseForAction, woodlandCrowModel, type CrowVisualPose } from "../src/woodland-crow-model.ts";
import { seededCrowWoodlandForCell } from "../src/world-crow-woodland.ts";

const poses:readonly CrowVisualPose[]=["perch","launch","up","glide","down","brake"];
test("six poses fit two geometry tiers and retain a broad-winged crow silhouette",()=>{
  for(const pose of poses){
    const hero=woodlandCrowModel("hero",pose),close=woodlandCrowModel("close",pose);
    assert.ok(hero.triangles<=400 && close.triangles<=250 && close.triangles<hero.triangles);
    for(const m of [hero,close]){
      assert.equal(m.positions.length/9,m.triangles);
      assert.equal(m.colors.length,m.positions.length*4/3);
      assert.ok(m.positions.every(Number.isFinite));
      if(pose==="glide"){
        const xs=Array.from(m.positions).filter((_,i)=>i%3===0);
        const span=Math.max(...xs)-Math.min(...xs);
        assert.ok(span>.9&&span<1.1);
      }
    }
  }
  assert.notDeepEqual(woodlandCrowModel("close","up").positions,woodlandCrowModel("close","down").positions);
  assert.equal(crowPoseForAction("takeoff",1),"launch");
  assert.equal(crowPoseForAction("land",1),"brake");
  assert.equal(crowPoseForAction("fly",1),"glide");
  assert.equal(crowPoseForAction("perch",999),"perch");
});

function onFace(q:LimbPoint,[a,b,c]:readonly LimbPoint[]){
  const ax=b[0]-a[0],az=b[2]-a[2],bx=c[0]-a[0],bz=c[2]-a[2],
    x=q[0]-a[0],z=q[2]-a[2],det=ax*bz-az*bx,
    u=(x*bz-z*bx)/det,v=(ax*z-az*x)/det;
  return u>=-1e-8&&v>=-1e-8&&u+v<=1+1e-8&&
    Math.abs(q[1]-(a[1]+u*(b[1]-a[1])+v*(c[1]-a[1])))<1e-8;
}
test("both perching feet fit the exact sloped 19.6 cm timber top at both tiers",()=>{
  const area=seededCrowWoodlandForCell(-6112,1451);assert.ok(area);
  const limb=area.trees.map(forestPerchLimb).find(Boolean);assert.ok(limb);
  const [a,b,d]=limb.triangles[0],c=limb.triangles[1][2];
  assert.ok(Math.abs(.2*Math.hypot(b[0]-a[0],b[2]-a[2])+.8*Math.hypot(d[0]-c[0],d[2]-c[2])-.196)<1e-8);
  for(const tier of ["hero","close"] as const){
    const mesh=woodlandCrowModel(tier,"perch");assert.ok(mesh.feet.some(f=>f[0]<0) && mesh.feet.some(f=>f[0]>0));
    for(const foot of mesh.feet){
      assert.ok(onFace(crowPointOnLimb(foot,limb),limb.triangles[0])||
        onFace(crowPointOnLimb(foot,limb),limb.triangles[1]));
    }
  }
});
