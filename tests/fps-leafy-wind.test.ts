import assert from "node:assert/strict";
import test from "node:test";
import {WIND_ANGULAR_RATE} from "../src/wind.ts";
import {leafyWindClock,leafyWindSeed,leafyWindWeight,leafyWindOffsetRender,leafyWindCullPad,LEAFY_SWAY_MAX_DEG,LEAFY_SWAY_Z_HARMONIC} from "../src/fps-leafy-wind.ts";

test("rooted trunks remain rigid and both gust peaks bend different heights by 5 degrees",()=>{
  const crest=[Math.PI/2,Math.PI/2] as const;
  assert.equal(LEAFY_SWAY_MAX_DEG,5);
  for(const tip of [.33,.5,1.1]){
    assert.equal(leafyWindWeight(tip/5,tip/4,tip),0);
    assert.equal(leafyWindWeight(tip,tip/4,tip),1);
    const displacement=Math.hypot(...leafyWindOffsetRender(crest,0,tip));
    assert.ok(Math.abs(Math.atan2(displacement,tip)*180/Math.PI-5)<1e-10);
    assert.equal(Math.hypot(...leafyWindOffsetRender(crest,0,0)),0);
    for(let y=tip/20;y<=tip;y+=tip/20){
      const lever=tip*leafyWindWeight(y,tip/4,tip);
      const sway=Math.hypot(...leafyWindOffsetRender(crest,0,lever));
      assert.ok(Math.atan2(sway,y)*180/Math.PI<=5+1e-10);
    }
    const padded=leafyWindCullPad(new Float32Array([0,5.9,tip,0]));
    assert.ok(padded>=displacement && padded-displacement<2e-6);
  }
});
test("the same SEED and tree code replay the phase; neighbors and a different SEED do not",()=>{
  const seed="ADVISOR-0126-ALDERWICK",id="FOREST/TREE/71516/259226";
  const phase=leafyWindSeed(seed,id);
  const neighbor=leafyWindSeed(seed,"FOREST/TREE/71516/259227");
  assert.equal(phase,leafyWindSeed(seed,id));
  assert.notEqual(phase,neighbor);
  assert.notEqual(phase,leafyWindSeed("ADVISOR-0126-KERRAN",id));
  const clock=leafyWindClock(2.5);
  assert.notDeepEqual(leafyWindOffsetRender(clock,phase,1),leafyWindOffsetRender(clock,neighbor,1));
});

test("both harmonics are continuous around either clock wrap",()=>{
  const phase=leafyWindSeed("seed","FOREST/TREE/0/1");
  for(const rate of [WIND_ANGULAR_RATE,WIND_ANGULAR_RATE*1.7]){
    for(const cycle of [1,31,200]){
      const s=cycle*2*Math.PI/rate;
      const a=leafyWindOffsetRender(leafyWindClock(s-1e-6),phase,1);
      const b=leafyWindOffsetRender(leafyWindClock(s+1e-6),phase,1);
      // Even at the larger amplitude, the offset may not jump more than
      // the analytic maximum velocity over this two-microsecond interval.
      const z=LEAFY_SWAY_Z_HARMONIC;
      const maxVelocity=Math.tan(LEAFY_SWAY_MAX_DEG*Math.PI/180)
        *WIND_ANGULAR_RATE*(1+1.7*z)/(1+z);
      assert.ok(Math.hypot(...a.map((v,k)=>v-b[k]))<=2e-6*maxVelocity+1e-10);
    }
  }
});
