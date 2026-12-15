import assert from "node:assert/strict";
import test from "node:test";
import {fpsNightExposure} from "../src/fps-night-exposure.ts";
import {nearSkyCelestial} from "../src/near-sky-celestial.ts";
import {TERRAIN_APPLY_SHADOW_GLSL,TERRAIN_APPLY_SHADOW_WGSL} from "../src/surface-detail.ts";

const at=(hour:number)=>nearSkyCelestial(hour*3600,.63);
test("FPS dark floor is readable, while actual moon energy adds a cool direct term",()=>{
  assert.deepEqual(fpsNightExposure(true,.1,at(5),0),{floor:.48,moon:[0,0,0]});
  const withMoon=fpsNightExposure(true,0,at(0),.22), noMoon=fpsNightExposure(true,0,at(0),0);
  assert.equal(withMoon.floor,noMoon.floor);
  assert.deepEqual(noMoon.moon,[0,0,0]);
  assert.ok(withMoon.moon[2]>withMoon.moon[1]&&withMoon.moon[1]>withMoon.moon[0]);
  assert.ok(fpsNightExposure(true,0,at(0),.11).moon[2]<withMoon.moon[2]);
});
test("day and map stay neutral; dawn transitions without a step",()=>{
  assert.deepEqual(fpsNightExposure(true,1,at(9),.9),{floor:1,moon:[0,0,0]});
  assert.deepEqual(fpsNightExposure(false,0,at(0),.22),{floor:1,moon:[0,0,0]});
  let previous=0;
  for(let i=0;i<=100;i++){
    const floor=fpsNightExposure(true,i/100,at(5),0).floor;
    assert.ok(floor>=previous);previous=floor;
  }
  assert.ok(Math.abs(fpsNightExposure(true,.24,at(5.35),0).floor-
    fpsNightExposure(true,.24,at(5.35001),0).floor)<.001);
});
test("both terrain renderers weight reflected moonlight by actual shadow visibility",()=>{
  for(const shader of [TERRAIN_APPLY_SHADOW_GLSL,TERRAIN_APPLY_SHADOW_WGSL])
    assert.match(shader,/sdMoonGroundRGB \* groundVisibility/);
});
