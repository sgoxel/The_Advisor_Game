import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import * as pc from "playcanvas";
import {mineSurfaceChunks,installRawMineSurfaceMaterial} from "../src/mine-surface-material.ts";

test("raw mine shader uses existing rock/earth relief and leaves stock wood, packed shader and emission intact",()=>{
 const m=new pc.StandardMaterial();
 const emission=()=>[m.emissive.r,m.emissive.g,m.emissive.b,m.emissiveIntensity,m.emissiveVertexColor];
 const before=emission();
 installRawMineSurfaceMaterial(m,"actual-source-independent-seed");
 assert.deepEqual(emission(),before);assert.equal(m.blendType,pc.BLEND_NONE);
 for(const w of [false,true]){
  const c=m.getShaderChunks(w?pc.SHADERLANGUAGE_WGSL:pc.SHADERLANGUAGE_GLSL);
  const chunk=mineSurfaceChunks(w,true);
  assert.equal(c.get("litUserMainStartPS"),chunk.main);
  assert(c.has("diffusePS")&&c.has("normalMapPS"));
  assert(!c.has("emissivePS"));
  assert(chunk.main.includes("smoothstep(.036,.19,fp))*(1.0-fixture)*(1.0-wood)"));
  assert(chunk.main.includes("sdGrad=sdGrad*(1.0-wood)*(1.0-fixture)"));
  assert(chunk.main.includes("sdMul=mix(sdMul,"+(w?"vec3f":"vec3")+"(1.0),max(wood,fixture))"));
  assert(!chunk.main.includes("mineEnergy=clamp"));
  assert.equal(createHash("sha256").update(JSON.stringify(mineSurfaceChunks(w))).digest("hex"),w?
   "fcffc1b9041f369ea51e5e20d6779f065d283478b796565bb28da819d83917d5":
   "7689058a4b651a1851dbf53fde64cbf28a6a256f8c26b225a38fec38b4f256ef");
 }
 m.destroy();
});
