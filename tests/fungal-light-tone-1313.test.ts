import test from "node:test";
import assert from "node:assert/strict";
import {buildFungalArt} from "../src/fungal-prop-art.ts";
import {fungalCapEmissionMask,isLuminousFungalCap,FUNGAL_CAP_EMISSION_GAIN,FUNGAL_OMNI_GAIN,FUNGAL_CAP_EMISSION_GLSL,FUNGAL_CAP_EMISSION_WGSL} from "../src/fungal-light-tone.ts";
import {readFileSync} from "node:fs";
test("only genuine cap faces of the two original luminous variants emit; stem and nonluminous stock remain untouched",()=>{
 for(const variant of [0,1,2,3]){
  assert.equal(isLuminousFungalCap({family:"fungal",kind:"mushroom-cluster",variant}),variant>=2);
  let cap=0,stem=0;
  buildFungalArt({quad(a,b,c,d,rgb,band){
   if(variant<2)return;
   const raw=rgb.map(x=>x/255) as [number,number,number],linear=raw.map(x=>x**2.2) as [number,number,number];
   if(band===0){assert.equal(fungalCapEmissionMask(raw),0);assert.equal(fungalCapEmissionMask(linear),0);stem++;}
   else {assert(fungalCapEmissionMask(raw)>.9);assert(fungalCapEmissionMask(linear)>.9);cap++;}
  }},"mushroom-cluster",variant);
  if(variant>=2)assert(cap>0&&stem>0&&cap+stem===132);
 }
 assert(!isLuminousFungalCap({family:"fungal",kind:"climbing-vine",variant:0}));
 assert(!isLuminousFungalCap({family:"natural",kind:"mushroom-cluster",variant:3}));
 assert.equal(FUNGAL_OMNI_GAIN,2);assert.equal(FUNGAL_CAP_EMISSION_GAIN,1.05);
 assert(FUNGAL_CAP_EMISSION_GLSL.includes("max(vVertexColor.g,vVertexColor.b)-vVertexColor.r")&&FUNGAL_CAP_EMISSION_WGSL.includes("max(vVertexColor.g,vVertexColor.b)-vVertexColor.r"));
 const scene=readFileSync(new URL("../src/themed-world-scene.ts",import.meta.url),"utf8");
 assert(scene.includes("if(isLuminousFungalCap(first.row.art))")&&scene.includes("luminousCapMaterial=surface.material.clone()")&&scene.includes("l.intensity*FUNGAL_OMNI_GAIN"));
});
