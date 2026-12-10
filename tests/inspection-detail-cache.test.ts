import assert from "node:assert/strict";
import test from "node:test";
import {captureInspectionTileSource,createInspectionDetailCache} from "../src/inspection-detail-cache.ts";
import type {Geometry,TileGeometry} from "../src/geometry-core.ts";

const g=(p:number[],i:number[]):Geometry=>({positions:new Float32Array(p),indices:new Uint32Array(i),
  normals:new Float32Array(p.length),colors:new Uint8Array(p.length/3*4)});
const blank=g([],[]);
const packets:TileGeometry={terrain:g([-2,0,-2,2,0,-2,-2,0,2,2,0,2],[0,1,2,1,3,2]),detail:blank,structures:blank,nature:blank};

test("opt-in detail cache prepares one index at a time and refuses old renderer serials",()=>{
  const c=createInspectionDetailCache();
  assert.equal(c.bytes,0);
  c.retain("a",2,4,packets,new Set());
  c.retain("b",3,4,packets,new Set());
  assert.equal(c.get("a",2),undefined);
  c.prepareOne(["a","b"]);
  assert.equal(c.get("a",2)?.support(0,0)?.heightM,0);
  assert.equal(c.get("a",1),undefined);
  assert.equal(c.get("b",3),undefined);
  c.prepareOne(["a","b"]);
  assert(c.get("b",3));
  c.retain("a",4,0,packets,new Set());
  assert.equal(c.get("a",2),undefined,"a fallback replacement revokes old native authority");
  c.drop("b");
  assert.equal(c.bytes,0);
});

test("cannot retain a receipt larger than its own opt-in memory allowance",()=>{
  const c=createInspectionDetailCache(512);
  c.retain("a",1,4,packets,new Set());
  c.prepareOne(["a"]);
  assert.equal(c.get("a",1),undefined,"index would exceed allowance");
  c.retain("b",1,4,packets,new Set(["a"]));
  assert(c.bytes<=512);
  c.clear();
  assert.equal(c.bytes,0);
});


test("a warm renderer receipt rehydrates the same serial after collision LRU churn",()=>{
  const c=createInspectionDetailCache(), source=captureInspectionTileSource(4,packets)!;
  const original="first";
  assert(c.retainCaptured(original,7,source,new Set()));
  c.prepareOne([original]);
  assert(c.get(original,7));
  for(let i=0;i<48;i++)assert(c.retainCaptured("cold/"+i,8,source,new Set()));
  assert.equal(c.has(original,7),false);
  assert.equal(c.indexedBytes,0);
  assert(c.retainCaptured(original,7,source,new Set([original])));
  c.prepareOne([original]);
  assert.equal(c.get(original,7)?.support(0,0)?.heightM,0);
  assert.equal(c.get(original,8),undefined);
});
