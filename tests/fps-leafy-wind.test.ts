import assert from "node:assert/strict";
import test from "node:test";
import {CANONICAL_METRES_PER_SOURCE_UNIT} from "../src/planet.ts";
import {WIND_ANGULAR_RATE} from "../src/wind.ts";
import {leafyWindClock,leafyWindSeed,leafyWindWeight,leafyWindOffsetRender,LEAFY_SWAY_CULL_PAD,LEAFY_SWAY_LEAN_M} from "../src/fps-leafy-wind.ts";

test("leaf bend keeps rooted vertices rigid and the authored half-amplitude in real metres",()=>{
  const phase=leafyWindSeed(0x10293847);
  assert.notEqual(phase,leafyWindSeed(0x80919347));
  assert.equal(leafyWindWeight(1,2,8),0);
  assert.equal(leafyWindWeight(8,2,8),1);
  assert.ok(Math.hypot(...leafyWindOffsetRender(leafyWindClock(1),phase,0))===0);
  for(let s=0;s<100;s+=.05){
    const m=Math.hypot(...leafyWindOffsetRender(leafyWindClock(s),phase,1))*CANONICAL_METRES_PER_SOURCE_UNIT;
    assert.ok(m <= LEAFY_SWAY_CULL_PAD*CANONICAL_METRES_PER_SOURCE_UNIT);
  }
  assert.ok(Math.abs(LEAFY_SWAY_CULL_PAD*CANONICAL_METRES_PER_SOURCE_UNIT-Math.hypot(...LEAFY_SWAY_LEAN_M)*.5*1.45)<1e-9);
});

test("both harmonics are continuous around either clock wrap",()=>{
  const phase=leafyWindSeed(0xffffffff);
  for(const rate of [WIND_ANGULAR_RATE,WIND_ANGULAR_RATE*1.7]){
    for(const cycle of [1,31,200]){
      const s=cycle*2*Math.PI/rate;
      const a=leafyWindOffsetRender(leafyWindClock(s-1e-6),phase,1);
      const b=leafyWindOffsetRender(leafyWindClock(s+1e-6),phase,1);
      assert.ok(Math.hypot(...a.map((v,k)=>v-b[k]))<1e-7);
    }
  }
});
