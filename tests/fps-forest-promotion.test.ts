import assert from "node:assert/strict";
import test from "node:test";
import {tileForPosition,WORLD_SEED} from "../src/world.ts";
import {forestCoverForTile,fpsForestCoverForTile,isFpsSparseForestIdentity} from "../src/forest-cover.ts";
import {buildFpsLeafyForestPilot} from "../src/fps-forest-scene.ts";
import {forestPromotionIndexCount,FPS_FOREST_PROMOTION_MS,FPS_FOREST_PROMOTION_STEPS} from "../src/fps-forest-promotion.ts";
import {leafyWindSeed} from "../src/fps-leafy-wind.ts";

const src=[-81952.31679944787,-26239.85475451052] as const;
const fine=tileForPosition(...src), sharedID=WORLD_SEED+"/FOREST/TREE/-52480/291427";

test("the exact distant witness survives every promotion frame as part of the stable prefix",()=>{
  const trees=forestCoverForTile(fine).patches;
  assert.ok(trees.some(({code})=>code===sharedID)&&trees.some(({code})=>!isFpsSparseForestIdentity(code)));
  for(let level=10;level<=14;level++){
    const matches=fpsForestCoverForTile(tileForPosition(...src,level)).patches;
    assert.ok(matches.some(({code})=>code===sharedID));
    assert.ok(matches.every(p=>isFpsSparseForestIdentity(p.code)));
  }
  const expectedPhase=Math.fround(leafyWindSeed(WORLD_SEED,sharedID));
  for(const detail of ["leafy","mid"] as const){
    const mesh=buildFpsLeafyForestPilot(fine,trees,detail), ends=mesh.leafyDensityEnds!;
    assert.equal(ends.length,FPS_FOREST_PROMOTION_STEPS+1);
    assert.ok(ends[0]>0&&ends[0]<mesh.indices.length);
    assert.ok(ends.every(n=>n%3===0));
    assert.equal(ends[ends.length-1],mesh.indices.length);
    const phases=mesh.leafyWind!.slice(0,ends[0]*2);
    assert.ok(phases.some((n,i)=>i%2===1&&n===expectedPhase));
    let previous=-1;
    for(let t=0;t<=FPS_FOREST_PROMOTION_MS;t+=14){
      const count=forestPromotionIndexCount(ends,t);
      assert.ok(count>=ends[0]&&count>=previous&&count<=mesh.indices.length);
      previous=count;
    }
    assert.ok(forestPromotionIndexCount(ends,FPS_FOREST_PROMOTION_MS/2)<mesh.indices.length);
    assert.equal(forestPromotionIndexCount(ends,FPS_FOREST_PROMOTION_MS),mesh.indices.length);
    assert.deepEqual(buildFpsLeafyForestPilot(fine,[...trees].reverse(),detail).leafyDensityEnds,ends);
  }
  const coarse=buildFpsLeafyForestPilot(fine,trees.filter(p=>isFpsSparseForestIdentity(p.code)),"proxy");
  assert.equal(coarse.leafyDensityEnds,undefined);
});
