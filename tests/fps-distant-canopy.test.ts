import assert from "node:assert/strict";
import test from "node:test";
import {forestCoverForTile,fpsForestCoverForTile,FPS_FOREST_CROWN_LIMIT} from "../src/forest-cover.ts";
import {buildFpsDistantCanopy,stockForestCrown} from "../src/vegetation-render.ts";
import {fpsDistantCanopyOwnsFrame} from "../src/inspection-terrain-streaming.ts";
import {tileForPosition} from "../src/world.ts";

const forest=tileForPosition(-64151.04067611322,35758.782008539885,11);
const open=tileForPosition(0,0,11);

test("distant FPS canopy is bounded and uses exact fine forest positions",()=>{
  const {patches}=fpsForestCoverForTile(forest);
  assert.ok(patches.length>0&&patches.length<=FPS_FOREST_CROWN_LIMIT);
  assert.deepEqual(fpsForestCoverForTile(forest).patches,patches);
  assert.equal(new Set(patches.map(p=>p.code)).size,patches.length);
  for(const p of patches){
    assert.ok(p.x>=forest.minX&&p.x<forest.minX+forest.size&&p.z>=forest.minZ&&p.z<forest.minZ+forest.size);
    assert.deepEqual(forestCoverForTile(tileForPosition(p.x,p.z)).patches.find(tree=>tree.code===p.code),p);
  }
  const canopy=buildFpsDistantCanopy(forest);
  assert.equal(canopy?.indices.length,patches.length*12*3);
  assert.deepEqual(forestCoverForTile(forest).patches,[]);
});

test("distant canopy does not add meshes to fine or nonforest tiles",()=>{
  const {x,z}=fpsForestCoverForTile(forest).patches[0];
  const near=tileForPosition(x,z);
  assert.ok(forestCoverForTile(near).patches.length>0);
  assert.equal(buildFpsDistantCanopy(near),undefined);
  assert.equal(buildFpsDistantCanopy(open),undefined);
});


test("canopy ownership transfers both ways without suppressing adjacent tiles",()=>{
  const {x,z}=fpsForestCoverForTile(forest).patches[0];
  const fine=tileForPosition(x,z);
  const adjacent={...fine,minX:forest.minX+forest.size};
  assert.equal(fpsDistantCanopyOwnsFrame(forest,false,[]),false,"old outer retires when fine activates");
  assert.equal(fpsDistantCanopyOwnsFrame(forest,true,[fine]),false,"incoming outer waits for fading fine");
  assert.equal(fpsDistantCanopyOwnsFrame(forest,true,[]),true,"outer takes over immediately after fine retires");
  assert.equal(fpsDistantCanopyOwnsFrame(forest,true,[adjacent]),true,"edge contact is not overlap");
});

test("stock and distant foliage keep each species' authored lobe landmarks at the same 12-triangle distant cost",()=>{
  for (const family of ["conifer-boreal","temperate-deciduous-mixed","warm-dry-woodland"] as const)
    for (const variant of [0,183819,0x81b723ef,0xffffffff]){
      const tree={family,radiusM:4.6,heightM:12.8,variant};
      const stock=stockForestCrown(tree,"stock"), distant=stockForestCrown(tree,"distant");
      const landmarks=({sides,...lobe}:typeof stock[number])=>lobe;
      assert.deepEqual(distant.map(landmarks),stock.map(landmarks));
      assert.equal(distant.reduce((n,lobe)=>n+lobe.sides,0),12);
      assert.equal(stock.reduce((n,lobe)=>n+lobe.sides,0),family==="conifer-boreal"?12:19);
      assert.equal(distant.length,family==="conifer-boreal"?2:3);
      if(family!=="conifer-boreal")assert.ok(distant.some(l=>l.x>0)&&distant.some(l=>l.x<0));
    }
});
