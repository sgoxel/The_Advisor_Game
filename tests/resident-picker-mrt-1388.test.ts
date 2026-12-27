import assert from "node:assert/strict";
import test from "node:test";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {Preprocessor} from "../node_modules/playcanvas/build/playcanvas/src/core/preprocessor.js";
import {WebgpuShaderProcessorWGSL} from "../node_modules/playcanvas/build/playcanvas/src/platform/graphics/webgpu/webgpu-shader-processor-wgsl.js";
import glslPick from "../node_modules/playcanvas/build/playcanvas/src/scene/shader-lib/glsl/chunks/common/frag/pick.js";
import wgslPick from "../node_modules/playcanvas/build/playcanvas/src/scene/shader-lib/wgsl/chunks/common/frag/pick.js";
import glslFloat from "../node_modules/playcanvas/build/playcanvas/src/scene/shader-lib/glsl/chunks/common/frag/float-as-uint.js";
import wgslFloat from "../node_modules/playcanvas/build/playcanvas/src/scene/shader-lib/wgsl/chunks/common/frag/float-as-uint.js";
import {physicalPickFragments as ground} from "../src/ground-billboard-scene.ts";
import {physicalPickFragments as grass} from "../src/grass-preview-scene.ts";
import {physicalPickFragments as crop} from "../src/field-crop-scene.ts";
import {residentGpuHitAllows} from "../src/resident-gpu-pick.ts";

const includes={glsl:new Map([["pickPS",glslPick],["floatAsUintPS",glslFloat]]),
  wgsl:new Map([["pickPS",wgslPick],["floatAsUintPS",wgslFloat]])};
const src=(file:string)=>readFileSync(new URL("../src/"+file+".ts",import.meta.url),"utf8");
const digest=(text:string)=>createHash("sha256").update(text.replace(/\s+/g,"")).digest("hex");
const baselines={
  foliage:{glsl:"60e697c8ea13c9f2b4ae44d1fd9e1cda4a4b3f5d1c3c546112dbf713088ee5cb",
    wgsl:"5cd454c37300d45be10d6c4e9dc024c62a1d74daefa3dcb295b8fe7f6ca38442"},
  crop:{glsl:"2afaf7c91267f935df48c8eac0c46b00d21c709a77cdb2cbad86acea39f1bd9c",
    wgsl:"83225cb031b5234eb3edb7defdac9bf532eee41876ec00f7926047aeea4713b6"}
};

test("actual 3 physical custom fragments produce real engine ID and depth outputs on both backends; original forward bytes normalize identically",()=>{
  for(const [name,pair,baseline] of [
    ["ground-billboard-scene",ground,baselines.foliage],["grass-preview-scene",grass,baselines.foliage],
    ["field-crop-scene",crop,baselines.crop]
  ] as const){
    for(const lang of ["glsl","wgsl"] as const){
      // Same official PlayCanvas preprocessor and shader chunks that its
      // ShaderMaterial compiler sees. PICK_PASS / DEPTH_PICK_PASS are engine
      // ShaderPassInfo names, not our flags or a separate fake shader.
      const forward=Preprocessor.run(pair[lang],includes[lang]),
        pick=Preprocessor.run("#define PICK_PASS\n"+pair[lang],includes[lang]),
        depth=Preprocessor.run("#define PICK_PASS\n#define DEPTH_PICK_PASS\n"+pair[lang],includes[lang]);
      assert.ok(forward&&pick&&depth, name+" "+lang+" preprocess");
      assert.equal(digest(forward),baseline[lang],name+" "+lang+" original forward source, excluding whitespace");
      const color0=lang==="glsl"?"pcFragColor0":"o.color",color1=lang==="glsl"?"pcFragColor1":"o.color1";
      assert.ok(pick.includes(color0+" = getPickOutput();"));assert.ok(!pick.includes(color1+" = getPickDepth();"));
      assert.ok(depth.includes(color0+" = getPickOutput();"));assert.ok(depth.includes(color1+" = getPickDepth();"));
      assert.ok(depth.includes("meshInstanceId")&&depth.includes("float2uint(linearDepth)"));
      for(const mode of [pick,depth]){
        const cutoff=mode.indexOf(name==="field-crop-scene"?"if(crop.a<.5)":"if(p.a<.5)"),
          discard=mode.indexOf("discard;",cutoff),id=mode.indexOf(color0+" = getPickOutput();");
        assert.ok(cutoff>=0&&discard>cutoff&&id>discard,name+" "+lang+" physical original alpha holes survive picking");
      }
      if(lang==="wgsl"){
        // Actual compiler derives the output struct by assignments; this was
        // target[1]'s missing native declaration in the failed WebGPU pipeline.
        const normalStruct=WebgpuShaderProcessorWGSL.generateFragmentOutputStruct(forward,2),
          pickStruct=WebgpuShaderProcessorWGSL.generateFragmentOutputStruct(pick,2),
          depthStruct=WebgpuShaderProcessorWGSL.generateFragmentOutputStruct(depth,2);
        assert.match(normalStruct,/@location\(0\) color/);assert.doesNotMatch(normalStruct,/@location\(1\)/);
        assert.match(pickStruct,/@location\(0\) color/);assert.doesNotMatch(pickStruct,/@location\(1\)/);
        assert.match(depthStruct,/@location\(0\) color/);assert.match(depthStruct,/@location\(1\) color1/);
      }
    }
    assert.doesNotMatch(src(name),/\.pick\s*=\s*false/,"physical authored grass/crop geometry remains picker-eligible");
  }
});

test("only the actual screen-space, non-depth-writing star and additive sun overlays opt out of mesh picking",()=>{
  for(const name of ["globe-stars","night-star-scene","fps-sun-glare-scene"]){
    const text=src(name);assert.match(text,/\.depthWrite\s*=\s*false/);
    assert.match(text,/draw\.pick\s*=\s*false/);
    assert.match(text,/gl_Position=vec4\(/); // actual clip-space screen overlay, no world position
    assert.match(text,/\.position\s*=\s*vec4f\(/);
    assert.doesNotMatch(text,/\.depthWrite\s*=\s*true/);
  }
});
test("real GPU identity and nearer opaque-depth rejection remain mandatory",()=>{
  const own={},world={},depth=-201.67200423221078;
  assert.equal(residentGpuHitAllows(depth,depth,[own],[],[],depth-.1),false);
  assert.equal(residentGpuHitAllows(depth,depth,[own],[own],[own],depth+.1,true),false);
  assert.equal(residentGpuHitAllows(depth,depth,[own],[own],[world],null,true),false);
  assert.equal(residentGpuHitAllows(depth,depth,[own],[own],[own],depth-.1,false),true);
});
