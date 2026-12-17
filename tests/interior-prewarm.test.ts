import test from "node:test";
import assert from "node:assert/strict";
import { rectangularInteriorDistanceSquaredM as d, selectInteriorPrewarm as s } from "../src/interior-prewarm.ts";
test("front, side and rear share the five-metre proximity rule",()=>{
  for(const [x,z] of [[8,0],[-8,0],[0,14],[0,-14]]) assert.equal(d(x,z,[4,10],"exterior-wall"),16);
  assert.equal(d(10,0,[4,10],"exterior-wall"),36);
  assert.equal(d(7,14,[4,10],"exterior-wall"),25);
});
test("underground preparations are anchored only to the surface entrance area",()=>{
  assert.equal(d(0,0,[1,2],"surface-entrance"),0);
  assert.equal(d(0,40,[1,2],"surface-entrance"),1444);
});
test("gates strictly below 5 m, deterministic and at most one pending",()=>{
  const a={interiorId:"a",distanceSquaredM:16,mayPrepare:true,preparation:"missing" as const};
  const b={...a,interiorId:"b"};
  assert.equal(s("ground-fps",false,[b,a]),a);
  assert.equal(s("ground-fps",true,[a]),undefined);
  for(const view of ["map","globe","roof"] as const) assert.equal(s(view,false,[a]),undefined);
  for(const distanceSquaredM of [25,36,Infinity,NaN,-1]) assert.equal(s("ground-fps",false,[{...a,distanceSquaredM}]),undefined);
  assert.equal(s("ground-fps",false,[{...a,preparation:"pending"},b]),undefined);
  assert.equal(s("ground-fps",false,[{...a,mayPrepare:false},b]),b);
});
