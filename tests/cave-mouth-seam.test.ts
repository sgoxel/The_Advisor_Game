import test from "node:test";
import assert from "node:assert/strict";
import {caveSeamGround} from "../src/cave-mouth-seam.ts";
const local=(p:{x:number;z:number;y:number})=>({acrossM:p.x,inwardM:p.z,feetHeightM:p.y});
const outside=(_x:number,z:number)=>z<=0?{heightM:25,slope:.01,walkable:true}:undefined;
const inside=(_x:number,z:number)=>z>0?{heightM:25-z*.18,slope:.18,walkable:true}:undefined;
const check=(x:number,z:number,y=25,cave=inside)=>caveSeamGround({x,y,z},.26,.30,25,3.3,local,outside,cave);
test("a capsule straddles an actual cavern lip, with the centre choosing the support height",()=>{
  assert.deepEqual(check(0,-.017),{heightM:25,slope:.18,walkable:true});
  assert.deepEqual(check(0,.01),{heightM:25-.01*.18,slope:.18,walkable:true});
});
test("a missing cave floor sample, edge, high outside hill or inaccessible seam refuses the footprint",()=>{
  assert.equal(check(0,-.017,25,()=>undefined),undefined);
  assert.equal(check(0,.01,25,(x,z)=>z>.2?undefined:inside(x,z)),undefined);
  assert.equal(check(1.52,-.017),undefined);
  assert.equal(check(0,-.017,33),undefined);
  assert.equal(check(0,-.65),undefined);
  assert.equal(check(0,.01,25,()=>({heightM:24.4,slope:.1,walkable:true})),undefined);
});
