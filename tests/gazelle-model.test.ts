import assert from "node:assert/strict";
import { test } from "node:test";
import { gazelleModel } from "../src/gazelle-model.ts";

test("gazelle LODs fit the metric and vertex budget, keep the hoof soles, and lower the muzzle", () => {
  for (const tier of ["hero","close"] as const) {
    const a = gazelleModel(tier,"upright"), b = gazelleModel(tier,"graze");
    assert.equal(a.triangles,b.triangles);
    assert.ok(a.triangles >= 400 && a.triangles <= (tier==="hero"?900:700));
    assert.equal(a.colors.length,a.triangles*12);
    const [midY, hiY] = [a,b].map(m=>{
      const feet = new Set<string>();
      let minY=Infinity,maxY=-Infinity,maxZ=-Infinity,muzzleY=0;
      for(let i=0;i<m.positions.length;i+=3){
        const [x,y,z]=m.positions.subarray(i,i+3);
        assert.ok(Number.isFinite(x+y+z));
        minY=Math.min(y,minY);maxY=Math.max(y,maxY);
        if(z>maxZ){maxZ=z;muzzleY=y;}
        if(y===0)feet.add(`${Math.sign(x)}/${Math.sign(z)}`);
      }
      assert.equal(minY,0);
      assert.equal(feet.size,4,"every hoof reaches the same ground plane");
      return [muzzleY,maxY];
    });
    assert.ok(midY[1]>1.28 && midY[1]<1.35);
    assert.ok(hiY[1]<midY[1]-.25);
    assert.ok(midY[0]>.90 && hiY[0]<.24, `muzzle stayed too high: ${hiY[0]}`);
  }
  assert.ok(gazelleModel("close","upright").triangles<gazelleModel("hero","upright").triangles);
});

test("focus walk reuses topology and alternates just one lifted hoof", async () => {
  const {gazelleWalkPose}=await import("../src/gazelle-model.ts");
  assert.equal(gazelleWalkPose(0),gazelleWalkPose(.64));
  assert.equal(gazelleWalkPose(.32),gazelleWalkPose(.96));
  const frames = Array.from({length:8},(_,i)=>gazelleWalkPose((i+.5)*.08));
  assert.equal(new Set(frames).size,8);
  for(const tier of ["hero","close"] as const){
    const upright=gazelleModel(tier,"upright");
    const lifts:string[]=[];
    for(const pose of frames){
      const step=gazelleModel(tier,pose);
      assert.equal(step.triangles,upright.triangles);
      assert.deepEqual(step.colors,upright.colors);
      for(let i=0;i<step.positions.length;i+=3){
        if(step.positions[i+1]>.8)assert.deepEqual(step.positions.subarray(i,i+3),upright.positions.subarray(i,i+3));
      }
      const supports=new Set<string>();
      for(let i=0;i<step.positions.length;i+=3){
        if(step.positions[i+1]===0)supports.add(`${Math.sign(step.positions[i])}/${Math.sign(step.positions[i+2])}`);
      }
      assert.equal(supports.size,3);
      lifts.push(["-1/-1","-1/1","1/-1","1/1"].find(foot=>!supports.has(foot))!);
    }
    assert.deepEqual(lifts,["-1/-1","-1/-1","-1/1","-1/1","1/-1","1/-1","1/1","1/1"]);
  }
});
