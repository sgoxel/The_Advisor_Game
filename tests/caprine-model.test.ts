import assert from "node:assert/strict";
import {test} from "node:test";
import {caprineModel,type CaprinePose,type CaprineTier} from "../src/caprine-model.ts";

const axes=(positions:Float32Array,k:number)=>Array.from(positions).filter((_,i)=>i%3===k);
test("each species and pose stays grounded and bounded at both detail tiers",()=>{
  for(const species of ["goat","sheep"] as const)for(const pose of ["rest","forage","walk-a","walk-b"] as CaprinePose[]){
    const models=(["hero","close"] as CaprineTier[]).map(tier=>caprineModel(species,tier,pose));
    assert.ok(models[0].triangles>models[1].triangles);
    for(const [i,m] of models.entries()){
      assert.ok(m.triangles>250 && m.triangles<=(i===0?1300:700));
      const y=axes(m.positions,1), z=axes(m.positions,2);
      assert.ok(y.every(Number.isFinite) && Math.min(...y)>=-1e-5 && Math.min(...y)<.0001);
      assert.ok(Math.max(...y)<.90 && Math.max(...y)>.50);
      assert.ok(Math.max(...z)-Math.min(...z)>.80 && Math.max(...z)-Math.min(...z)<1.15);
      assert.equal(m.colors.length,m.triangles*12);
    }
  }
});

test("goat horns and sheep fleece remain distinct and opposed walk phases move feet",()=>{
  for(const tier of ["hero","close"] as const){
    const goat=caprineModel("goat",tier,"walk-a"),sheep=caprineModel("sheep",tier,"walk-a");
    assert.ok(Math.max(...axes(goat.positions,1))>Math.max(...axes(sheep.positions,1))+.10);
    assert.ok(Math.max(...axes(sheep.positions,0))>Math.max(...axes(goat.positions,0))+.05);
    for(const species of ["goat","sheep"] as const){
      const grounded=(pose:CaprinePose)=>Array.from(caprineModel(species,tier,pose).positions)
        .reduce<number[]>((out,x,i,a)=>i%3===0 && a[i+1]<.001?[...out,a[i+2]]:out,[]);
      assert.notDeepEqual(grounded("walk-a"),grounded("walk-b"));
      assert.ok(Math.max(...axes(caprineModel(species,tier,"forage").positions,2))>
        Math.max(...axes(caprineModel(species,tier,"rest").positions,2))+.05);
    }
  }
});
