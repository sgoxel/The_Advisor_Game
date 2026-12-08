import assert from "node:assert/strict";
import test from "node:test";
import type * as pc from "playcanvas";
import { createNatureWindMaterial, natureWindPhase, natureWindStrength, natureWindWeight } from "../src/nature-wind.ts";
import { tileForPosition } from "../src/world.ts";
import { buildVegetationGeometry } from "../src/vegetation-render.ts";
import { estimateGeometryBytes } from "../src/streaming.ts";

test("wind gains are quantized at stable plant phases and fade only within nearest zoom",()=>{
  assert.equal(natureWindWeight(.018,.022,.2,.044),0,"grass root cannot lift");
  assert.equal(natureWindWeight(.026,.035,.6,.05),0,"shrub base cannot move");
  assert.ok(natureWindWeight(.15,.022,.2,.044)>0);
  assert.equal(natureWindWeight(.222,.022,.2,.044),112);
  assert.ok(natureWindWeight(8,1,7,.08)<=204);
  assert.equal(natureWindPhase(2991163524),73);
  assert.equal(natureWindStrength(.18),1);
  assert.ok(natureWindStrength(.27)>0 && natureWindStrength(.27)<1);
  assert.equal(natureWindStrength(.36),0);
  assert.equal(natureWindStrength(NaN),0);
});

test("wind data matches every existing vertex, preserves static base and uses counted cache bytes",()=>{
  const tile=tileForPosition(-48893,11661);
  const a=buildVegetationGeometry(tile),b=buildVegetationGeometry(tile),wind=a.geometry.wind;
  assert.ok(wind);
  assert.equal(wind.length,a.geometry.positions.length/3*4);
  assert.deepEqual(a,b);
  assert.ok(wind.some((n,i)=>i%4===0&&n>0));
  assert.ok(wind.slice(0,30*4).every(n=>n===0),"first tree trunk remains rigid");
  assert.ok(wind.every((n,i)=>i%4===0?n<=204:i%4===1||n===0));
  assert.equal(estimateGeometryBytes({nature:a.geometry}),a.telemetry.estimatedBytes);
  assert.equal(a.telemetry.drawCalls,1);
  assert.equal(buildVegetationGeometry(tileForPosition(-48893,11661,16)).geometry.wind,undefined);
});


test("an unverified backend keeps the shared static material, with no shader variant or breeze uniform",()=>{
  const untouched:unknown={clone:()=>assert.fail("a static backend must not clone a material")};
  const staticMaterial=untouched as pc.StandardMaterial;
  assert.equal(createNatureWindMaterial(staticMaterial,{} as typeof pc,"webgpu"),undefined);
  assert.equal(createNatureWindMaterial(staticMaterial,{} as typeof pc,"null"),undefined);
});
