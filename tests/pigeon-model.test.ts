import assert from "node:assert/strict";
import {test} from "node:test";
import {pigeonModel,type PigeonPose,type PigeonTier} from "../src/pigeon-model.ts";

const bounds=(a:Float32Array,k:number)=>{
  const x=Array.from(a).filter((_,i)=>i%3===k);
  return {min:Math.min(...x),max:Math.max(...x)};
};
test("authored meshes stay metric, fit both detail budgets and place feet on contact plane",()=>{
  const poses:PigeonPose[]=["perch","up","level","down","brake"];
  for(const pose of poses){
    const hero=pigeonModel("hero",pose),close=pigeonModel("close",pose);
    assert.ok(hero.triangles>close.triangles && hero.triangles<650 && close.triangles<320);
    for(const m of [hero,close]){
      const y=bounds(m.positions,1),z=bounds(m.positions,2);
      assert.ok(y.min>=0 && y.max<.34);
      if(pose==="perch"||pose==="brake")assert.equal(y.min,0);
      assert.ok(z.max-z.min>.34 && z.max-z.min<.41);
      assert.equal(m.colors.length,m.triangles*12);
      assert.ok(m.positions.every(Number.isFinite));
    }
  }
});

test("folded, upstroke, downstroke and brake meshes have distinct silhouettes",()=>{
  for(const tier of ["hero","close"] as PigeonTier[]){
    const up=pigeonModel(tier,"up"),level=pigeonModel(tier,"level"),
      down=pigeonModel(tier,"down"),perch=pigeonModel(tier,"perch"),brake=pigeonModel(tier,"brake");
    assert.ok(bounds(level.positions,0).max>.31);
    assert.ok(bounds(perch.positions,0).max<.08);
    assert.ok(bounds(up.positions,1).max>bounds(level.positions,1).max+.12);
    assert.ok(bounds(down.positions,1).min<bounds(level.positions,1).min-.02);
    assert.ok(bounds(brake.positions,2).min<bounds(down.positions,2).min);
  }
});
