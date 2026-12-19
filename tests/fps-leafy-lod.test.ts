import assert from "node:assert/strict";
import test from "node:test";
import {holdLeafyForestHalo} from "../src/fps-leafy-lod.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
import {tileForPosition} from "../src/world.ts";
const old=tileForPosition(-64148.97067611322,35757.365008539884);
const edge=old.minX+old.size,z=old.minZ+old.size/2,metric=sourceUnitsPerMetreAt(z);
const next=tileForPosition(edge+metric.x*3,z);
test("leaf-card halo holds through small edge jitter and advances over a real two metre exit",()=>{
  assert.notEqual(old.key,next.key);
  for(const d of [.1,1.19,.4,1.95])
    assert.equal(holdLeafyForestHalo(old,next,{x:edge+metric.x*d,z}),old);
  assert.equal(holdLeafyForestHalo(old,next,{x:edge+metric.x*2.05,z}),next);
  assert.equal(holdLeafyForestHalo(next,old,{x:edge-metric.x,z}),next);
  assert.equal(holdLeafyForestHalo(next,old,{x:edge-metric.x*2.1,z}),old);
});
test("new or inactive inspection has no stale forest halo center",()=>{
  assert.equal(holdLeafyForestHalo(undefined,next,{x:edge,z}),next);
  assert.equal(holdLeafyForestHalo(old,undefined,undefined),undefined);
  assert.equal(holdLeafyForestHalo(old,{...next,size:next.size*2},{x:edge,z})?.size,next.size*2);
});
