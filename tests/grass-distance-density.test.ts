import assert from "node:assert/strict";
import test from "node:test";
import {grassDistanceWidthMultiplier,selectDistanceGrass} from "../src/grass-distance-density.ts";
import {billboardCardDimensions,wideGrassGuardRadius} from "../src/ground-billboard-data.ts";

test("distance budget retains all close grass and shrubs, drops an exact quarter, and progressively reduces annuli",()=>{
  const grass=Array.from({length:4000},(_,i)=>({kind:"grass" as const,variant:i,wideGrassSafe:i%2===1,x:(i%100)*.001,z:[10,45,100,240][i%4]}));
  const shrub={kind:"shrub" as const,variant:1,x:3,z:240};
  const input=[...grass,shrub],before=selectDistanceGrass(input,r=>r.z);
  assert.equal(before.removed,1000);
  assert.equal(before.farthestSafeMetres,240);
  assert.equal(before.maxAppliedWidth,1.25);
  assert.deepEqual(before.ranges,[1000,1000,1000,1000]);
  assert.equal(before.kept[0],1000);
  for(let i=1;i<4;i++)assert(before.kept[i]<before.kept[i-1]);
  assert(before.roots.includes(shrub));
  assert(before.roots.every(root=>input.includes(root)));
  assert.deepEqual(new Set(selectDistanceGrass(input.toReversed(),r=>r.z).roots),new Set(before.roots));
});

test("no distant roots means no forced thinning; growth is smooth, bounded and inside the old wide clearance",()=>{
  const root={kind:"grass" as const,variant:3,x:1,z:0};
  assert.equal(selectDistanceGrass([root],()=>25).removed,0);
  assert.equal(grassDistanceWidthMultiplier(25,true),1);
  assert.equal(grassDistanceWidthMultiplier(160,true),1.25);
  assert(grassDistanceWidthMultiplier(55,true)>1&&grassDistanceWidthMultiplier(55,true)<1.25);
  assert.equal(grassDistanceWidthMultiplier(160,false),1);
  for(const radiusM of [.15,.6,1.1,5])for(const heightM of [.1,.48,1.5]){
    const {width,height}=billboardCardDimensions({...root,radiusM,heightM});
    const grassW=Math.max(.90,Math.min(1.25,width*.62));
    const grassH=Math.max(.20,Math.min(.35,height*.5));
    assert(grassW*1.25+grassH*.105<=wideGrassGuardRadius({...root,radiusM,heightM}));
  }
});
