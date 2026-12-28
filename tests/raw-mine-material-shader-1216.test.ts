import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import * as pc from "playcanvas";
import {mineSurfaceChunks,installRawMineSurfaceMaterial} from "../src/mine-surface-material.ts";

test("raw mine shader uses distinct rock/earth relief and preserves stock wood, packed alpha decoding and emission",()=>{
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
  assert(chunk.main.includes("floorStone=stone*smoothstep(.60,.94,vNormalW.y)")&&chunk.main.includes("ceilingStone=stone*smoothstep(.60,.94,-vNormalW.y)"));
  assert.equal(createHash("sha256").update(mineSurfaceChunks(w).emission).digest("hex"),w?
   "bedda5f1585e158d0fa0e0b449acfebd04fa6f9f2fc0f81e8f239692739d8c06":
   "81fc617cca6116957353aa2c9b8dadd2d5f4f70791e163ef19ff887bf39b5bf0");
  assert.equal(createHash("sha256").update(JSON.stringify(mineSurfaceChunks(w))).digest("hex"),w?
   "dc7f98b525c8f51803f4f5b6ba421a68a32dd3e52e921433ae4cfd51178c0614":
   "1254e3efcd1eff4ba0f3bd6f8f1cc547013dcf49e31422f50dd82de5914442c9");
 }
 m.destroy();
});
