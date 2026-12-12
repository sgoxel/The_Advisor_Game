import assert from "node:assert/strict";
import {test} from "node:test";
import {nearSkyCelestial} from "../src/near-sky-celestial.ts";

const on = (hour:number, seed=.4) => nearSkyCelestial(hour*3600,seed);

test("only one celestial caster travels in local time and its horizons fade to zero",()=>{
  const morning=on(6), noon=on(12), afternoon=on(17);
  for(const sample of [morning,noon,afternoon]) assert.equal(sample.kind,"sun");
  assert(morning.yawDeg<noon.yawDeg && noon.yawDeg<afternoon.yawDeg);
  assert(noon.pitchDeg<morning.pitchDeg && noon.pitchDeg<afternoon.pitchDeg);
  assert.equal(on(20).strength,0);
  assert.equal(on(5.1).kind,"none");
  assert(on(19.84).strength<.01 && on(20.21).strength<.01);
});

test("the deterministic moon moves across midnight without a discontinuity",()=>{
  assert.deepEqual(on(0),on(24));
  assert.equal(on(0).kind,"moon");
  assert(on(22).yawDeg<on(2).yawDeg);
  assert(Math.abs(on(23.9999).yawDeg-on(.0001).yawDeg)<.01);
  assert.notEqual(on(2).yawDeg,on(2,1).yawDeg);
  assert.equal(on(2).strength,1);
});
