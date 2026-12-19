import test from "node:test";
import assert from "node:assert/strict";
import {foliageMaskAlpha,makeFoliageMask,FOLIAGE_SOLID_UV} from "../src/foliage-cards.ts";

test("ordinary close woodland batches replace map and FPS crowns, not stock authority", async()=>{
  Object.assign(globalThis,{__ADVISOR_SEED__:"ADVISOR-0126-KERRAN"});
  const {tileForPosition}=await import("../src/world.ts");
  const {forestCoverForTile}=await import("../src/forest-cover.ts");
  const {buildVegetationGeometry}=await import("../src/vegetation-render.ts");
  const {buildNearWoodlandMapGeometry}=await import("../src/woodland-map-presentation.ts");
  const {buildCloseForestTrees,buildFpsForestGeometry}=await import("../src/fps-forest-scene.ts");
  const tile=tileForPosition(-30926.155102516695,14911.06300522862);
  const forest=forestCoverForTile(tile);
  const warm=forest.patches.filter(tree=>tree.family==="warm-dry-woodland");
  assert.ok(warm.length>=2);
  const stock=buildVegetationGeometry(tile);
  const untouched=stock.geometry.positions.slice();
  const map=buildNearWoodlandMapGeometry(tile,stock.geometry);
  assert.ok(map);
  assert.equal((stock.geometry.indices.length-map.indices.length)/3,warm.length*11);
  assert.deepEqual(stock.geometry.positions,untouched);
  assert.equal(stock.geometry.uvs,undefined);
  assert.equal(buildNearWoodlandMapGeometry({...tile,size:4},stock.geometry),undefined);

  const fps=buildFpsForestGeometry(tile,forest,true), base=buildFpsForestGeometry(tile,forest);
  assert.ok(fps&&base&&fps.geometry.uvs&&map.uvs);
  assert.equal(fps.treeCount,base.treeCount);
  assert.equal((base.geometry.indices.length-fps.geometry.indices.length)/3,warm.length*30);
  const prefix=fps.nonForestVertices;
  assert.deepEqual(fps.geometry.positions.subarray(0,prefix*3),base.geometry.positions.subarray(0,prefix*3));
  assert.deepEqual(fps.geometry.colors.subarray(0,prefix*4),base.geometry.colors.subarray(0,prefix*4));
  assert.equal(fps.geometry.uvs.length,fps.geometry.positions.length/3*2);
  assert.equal(map.uvs.length,map.positions.length/3*2);
  const different={...warm[0],family:"conifer-boreal"} as const;
  assert.deepEqual(buildCloseForestTrees(tile,[different],true),buildCloseForestTrees(tile,[different]));
  const texture=makeFoliageMask();
  assert.equal(texture.byteLength,131072);
  assert.equal(foliageMaskAlpha(texture,...FOLIAGE_SOLID_UV),1);
});

test("woodland map leaf cards carry the shared canopy breeze weight", async()=>{
  Object.assign(globalThis,{__ADVISOR_SEED__:"ADVISOR-0126-KERRAN"});
  const {tileForPosition}=await import("../src/world.ts");
  const {buildVegetationGeometry}=await import("../src/vegetation-render.ts");
  const {buildNearWoodlandMapGeometry}=await import("../src/woodland-map-presentation.ts");
  const tile=tileForPosition(-30926.155102516695,14911.06300522862);
  const stock=buildVegetationGeometry(tile);
  const map=buildNearWoodlandMapGeometry(tile,stock.geometry);
  assert.ok(map?.leafSway,"the woodland card geometry must emit a breeze weight");
  assert.ok(map.leafSway instanceof Float32Array,"weights are float32 for the 4-byte WebGPU stride");
  assert.equal(map.leafSway.length,map.positions.length/3,"one weight per vertex");
  let moving=0,peak=0;
  for(const weight of map.leafSway){ if(weight>0) moving++; peak=Math.max(peak,weight); }
  assert.ok(moving>0,"the cutout card tips must sway");
  assert.ok(peak>=0.8,`a leaf-card tip should approach full weight, saw ${peak}`);
  // Untouched stock vertices keep their original weights.
  assert.equal(stock.geometry.leafSway.length,stock.geometry.positions.length/3);
});
