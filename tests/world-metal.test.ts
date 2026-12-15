import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { parseGlb, ASSET_URLS } from "../src/asset-meshes.ts";
import { yardMaterialAlpha, WORLD_METAL, WORLD_METAL_GLSL, WORLD_METAL_WGSL, WORLD_METAL_MODULATE_GLSL, WORLD_METAL_MODULATE_WGSL } from "../src/world-metal.ts";

test("metal flags follow an audited surface, not colour or permissive exporter defaults",()=>{
  assert.equal(yardMaterialAlpha({name:"iron"}),WORLD_METAL.iron);
  assert.equal(yardMaterialAlpha({name:"fixture",extras:{worldMetal:"brass"}}),WORLD_METAL.brass);
  for(const name of ["wood","rust","paint","metal","apples","stone","asphalt","water","roof_red","rope"])
    assert.equal(yardMaterialAlpha({name}),WORLD_METAL.none);
  assert.equal(yardMaterialAlpha({name:"iron",extras:{worldMetal:"none"}}),WORLD_METAL.none);
});

test("only existing exposed iron is tagged in the shipped Blender kit",()=>{
  const mixed=new Set(["barrels","barrels_v2","cart","woodpile"]);
  for(const [name,path] of Object.entries(ASSET_URLS)){
    const b=readFileSync(new URL(path));
    const asset=parseGlb(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength) as ArrayBuffer);
    assert.equal(asset.colors.length,asset.triangles*3);
    if(mixed.has(name)){
      const flags=asset.surfaceAlpha!;
      assert.equal(flags.length,asset.triangles);
      assert.ok(flags.includes(WORLD_METAL.iron) && flags.includes(WORLD_METAL.none),name);
      assert.ok(flags.every(v=>v===WORLD_METAL.iron||v===WORLD_METAL.none),name);
    }else assert.equal(asset.surfaceAlpha,undefined,name);
  }
});

test("both backends use a texture-free mask, a distance fade, and retain nonmetal F0",()=>{
  for(const code of [WORLD_METAL_GLSL,WORLD_METAL_WGSL]){
    assert.match(code,/vVertexColor\.a/);
    assert.match(code,/wsMetalEnabled \* marked \* fade/);
    assert.doesNotMatch(code,/textureSample|texture2D/);
  }
  for(const code of [WORLD_METAL_MODULATE_GLSL,WORLD_METAL_MODULATE_WGSL]){
    assert.match(code,/mix\(specularity, albedo, metalness\)/);
    assert.match(code,/albedo \* \(1\.0 - metalness\)/);
  }
});

test("metal never leaks onto light pools, lantern glow or wooden fallback barrels",async ()=>{
  const {buildPropForTest}=await import("../src/geometry.ts");
  const defaults={x:0,y:0,z:0,variant:3,code:"world-metal-test",yawRad:0};
  const alpha=(a:Uint8Array)=>Array.from(a).filter((_,i)=>i%4===3);
  const lamp=buildPropForTest({...defaults,kind:"street-lamp"},2);
  assert.ok(alpha(lamp.closeDetail.colors).includes(WORLD_METAL.brass));
  assert.ok(alpha(lamp.closeDetail.colors).includes(WORLD_METAL.iron));
  for(const layer of [lamp.lampPools,lamp.nightGlow]){
    assert.ok(layer.colors.length>0);
    assert.ok(alpha(layer.colors).every(a=>a===WORLD_METAL.none));
  }
  const fallback=buildPropForTest({...defaults,kind:"yard-prop",label:"barrels"},2);
  assert.ok(fallback.closeDetail.colors.length>0);
  assert.ok(alpha(fallback.closeDetail.colors).every(a=>a===WORLD_METAL.none));
});
