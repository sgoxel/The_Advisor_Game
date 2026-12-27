import {FUNGAL_GROUND_GLSL_DECL,FUNGAL_GROUND_WGSL_DECL,FUNGAL_GROUND_GLSL,FUNGAL_GROUND_WGSL} from "./fungal-ground-light.ts";
import * as pc from "playcanvas";
import { CANONICAL_METRES_PER_SOURCE_UNIT, PLANET_RADIUS } from "./planet.ts";
import { LON_SEGMENTS, LAT_SEGMENTS } from "./globe-view.ts";
import { LIT_DIFFUSE_GLSL, LIT_DIFFUSE_WGSL, LIT_NORMAL_GLSL, LIT_NORMAL_WGSL, LIT_SPECULAR_GLSL, LIT_SPECULAR_WGSL, TERRAIN_APPLY_SHADOW_GLSL, TERRAIN_APPLY_SHADOW_WGSL, TERRAIN_SAVE_COLOR_GLSL, TERRAIN_SAVE_COLOR_WGSL, surfaceDetailChunks, type SurfaceDetailMode } from "./surface-detail.ts";

import {SUNKEN_APERTURE_GLSL,SUNKEN_APERTURE_GLSL_DECL,SUNKEN_APERTURE_WGSL,SUNKEN_APERTURE_WGSL_DECL} from "./sunken-stair-aperture-shader.ts";
import { WORLD_METAL_GLSL, WORLD_METAL_WGSL, WORLD_METAL_MODULATE_GLSL, WORLD_METAL_MODULATE_WGSL, WORLD_METAL_GLOSS_GLSL, WORLD_METAL_GLOSS_WGSL } from "./world-metal.ts";

/** Lit world material (buildings, props): detail tints the albedo and bends the normal. */
export function installLitSurfaceDetail(material: pc.StandardMaterial) {
  installLodCoverage(material, "lit");
  material.useMetalness = true;
  material.useMetalnessSpecularColor = true;
  material.setParameter("wsMetalEnabled",0);
  material.getShaderChunks(pc.SHADERLANGUAGE_GLSL).set("metalnessPS", WORLD_METAL_GLSL);
  material.getShaderChunks(pc.SHADERLANGUAGE_WGSL).set("metalnessPS", WORLD_METAL_WGSL);
  material.getShaderChunks(pc.SHADERLANGUAGE_GLSL).set("metalnessModulatePS", WORLD_METAL_MODULATE_GLSL);
  material.getShaderChunks(pc.SHADERLANGUAGE_WGSL).set("metalnessModulatePS", WORLD_METAL_MODULATE_WGSL);
  material.getShaderChunks(pc.SHADERLANGUAGE_GLSL).set("diffusePS", LIT_DIFFUSE_GLSL);
  material.getShaderChunks(pc.SHADERLANGUAGE_WGSL).set("diffusePS", LIT_DIFFUSE_WGSL);
  material.getShaderChunks(pc.SHADERLANGUAGE_GLSL).set("normalMapPS", LIT_NORMAL_GLSL);
  material.getShaderChunks(pc.SHADERLANGUAGE_WGSL).set("normalMapPS", LIT_NORMAL_WGSL);
  material.getShaderChunks(pc.SHADERLANGUAGE_GLSL).set("glossPS", WORLD_METAL_GLOSS_GLSL);
  material.getShaderChunks(pc.SHADERLANGUAGE_WGSL).set("glossPS", WORLD_METAL_GLOSS_WGSL);
  material.getShaderChunks(pc.SHADERLANGUAGE_GLSL).set("specularPS", LIT_SPECULAR_GLSL);
  material.getShaderChunks(pc.SHADERLANGUAGE_WGSL).set("specularPS", LIT_SPECULAR_WGSL);
}

/** Breeze for tree canopies, sharing one material with no extra draw pass.
 *
 * Trees are merged into the shared lit material, so the sway must come from the
 * geometry: `vertex_leafSway` is 0 on a trunk, rock or prop and rises to 1 at a
 * crown tip. The displacement is applied in clip space after projection, which is
 * exactly a world-space translation of that vertex, and the phase comes from the
 * shared continuous breeze (src/wind.ts), so nothing snaps at any clock wrap.
 *
 * Only geometry that actually carries the attribute may use this material; every
 * other mesh keeps the plain material unchanged. */
export function installFoliageSway(material: pc.StandardMaterial) {
  material.name = "Foliage breeze surface";
  material.setAttribute("vertex_leafSway", pc.SEMANTIC_ATTR8);
  material.setParameter("leafSwayPhase", 0);
  // Physical lean, not 0.11/0.05 terrain source units (about 2.7 m at peak).
  material.setParameter("leafSwayLean", new Float32Array([0.11 / CANONICAL_METRES_PER_SOURCE_UNIT, 0, 0.05 / CANONICAL_METRES_PER_SOURCE_UNIT]));
  material.getShaderChunks(pc.SHADERLANGUAGE_GLSL).set("litUserDeclarationVS",
    "attribute float vertex_leafSway; uniform float leafSwayPhase; uniform vec3 leafSwayLean;");
  material.getShaderChunks(pc.SHADERLANGUAGE_GLSL).set("litUserMainEndVS", `
    if (vertex_leafSway > 0.001) {
      // Two incommensurate harmonics read as a light, uneven breeze.
      float gust = sin(leafSwayPhase + vertex_position.x * 0.11 + vertex_position.z * 0.17)
                 + 0.45 * sin(leafSwayPhase * 1.7 - vertex_position.z * 0.23);
      vec3 sway = leafSwayLean * (gust * vertex_leafSway);
      // A world move changes projected W as well as XYZ. Dropping W can
      // clip the top of a nearby tree against the far plane in perspective.
      gl_Position += matrix_viewProjection * vec4(sway, 0.0);
    }
  `);
  material.getShaderChunks(pc.SHADERLANGUAGE_WGSL).set("litUserDeclarationVS",
    "attribute vertex_leafSway: f32; uniform leafSwayPhase: f32; uniform leafSwayLean: vec3f;");
  material.getShaderChunks(pc.SHADERLANGUAGE_WGSL).set("litUserMainEndVS", `
    if (input.vertex_leafSway > 0.001) {
      let gust = sin(uniform.leafSwayPhase + input.vertex_position.x * 0.11 + input.vertex_position.z * 0.17)
               + 0.45 * sin(uniform.leafSwayPhase * 1.7 - input.vertex_position.z * 0.23);
      let sway = uniform.leafSwayLean * (gust * input.vertex_leafSway);
      output.position = output.position + uniform.matrix_viewProjection * vec4f(sway, 0.0);
    }
  `);
}

export const LOD_BLEND_SECONDS = 0.24;
export const roadVisibleAtScale = (denominator:number) => denominator <= 100;
export const forestBodiesVisibleAtScale = (denominator:number) => denominator < 1;
/** The explicit 3D terrain inspection hides occluding scenery, never canonical
 * height, tree identity, mesh cache, traversability, residents or buildings. */
export const reliefSceneryVisible = (ordinaryVisible: boolean, inspectingRelief: boolean) => ordinaryVisible && !inspectingRelief;
export const roadRepresentationAtScale = (denominator:number):'ground'|'cartographic'|'hidden' => denominator<50?'ground':denominator<=100?'cartographic':'hidden';
export const SURFACE_PRESENTATION = Object.freeze({
  vertexColorGamma: true,
  exposure: 1,
  fog: false,
  tonemap: false,
  relief: 0,
});
export function localDetailWeight(halfHeight: number): number {
  const t = Math.max(0, Math.min(1, (Math.log(halfHeight) - Math.log(900)) / Math.log(10420 / 900)));
  return 1 - t * t * (3 - 2 * t);
}

/**
 * Complementary pixel coverage avoids translucent overlapping skirts/duplicate props.
 * With `detail`, the procedural surface detail (surface-detail.ts) is evaluated first in the same hook.
 */
export function installLodCoverage(material: pc.StandardMaterial, detail?: SurfaceDetailMode, coarseAperture=false,residencePartition=false) {
  const sd = detail ? surfaceDetailChunks(detail,residencePartition) : undefined;
  if(detail==="lit"&&residencePartition)material.setParameter("sdPartitionRelief",0);
  material.setParameter("lodCoverage", 1);
  material.setParameter("flatCoverage", 1);
  if (sd) {
    material.setParameter("sdSunDir", [0.4, 0.8, 0.45]);
    material.setParameter("sdSunDaylight", 1);
    material.setParameter("sdStrength", 1);
  }
  if(coarseAperture){
    material.setParameter("stairApertureOrigin",[0,0,0,0]);
    material.setParameter("stairApertureInverse",[1,0,0,1]);
    material.setParameter("stairApertureBounds",[0,0,0,0]);
  }
  material.getShaderChunks(pc.SHADERLANGUAGE_GLSL).set("litUserDeclarationPS", "uniform float lodCoverage; uniform float flatCoverage;" + (sd?.glslDeclaration ?? "") + (detail==="lit" ? "float sdMetalFootprint = 1.0;" : "")+(coarseAperture?SUNKEN_APERTURE_GLSL_DECL:""));
  material.getShaderChunks(pc.SHADERLANGUAGE_GLSL).set("litUserMainStartPS", (sd?.glslMainStart ?? "") + (coarseAperture?SUNKEN_APERTURE_GLSL:"") + `
    float pixelNoise = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
    if (pixelNoise >= flatCoverage) discard;
    if ((lodCoverage >= 0.0 && pixelNoise >= lodCoverage) ||
        (lodCoverage < 0.0 && pixelNoise < -lodCoverage)) discard;
  `);
  material.getShaderChunks(pc.SHADERLANGUAGE_WGSL).set("litUserDeclarationPS", "uniform lodCoverage: f32; uniform flatCoverage: f32;" + (sd?.wgslDeclaration ?? "") + (detail==="lit" ? "var<private> sdMetalFootprint: f32 = 1.0;" : "")+(coarseAperture?SUNKEN_APERTURE_WGSL_DECL:""));
  material.getShaderChunks(pc.SHADERLANGUAGE_WGSL).set("litUserMainStartPS", (sd?.wgslMainStart ?? "") + (coarseAperture?SUNKEN_APERTURE_WGSL:"") + `
    let pixelNoise = fract(52.9829189 * fract(dot(floor(input.position.xy), vec2f(0.06711056, 0.00583715))));
    if (pixelNoise >= uniform.flatCoverage) { discard; }
    if ((uniform.lodCoverage >= 0.0 && pixelNoise >= uniform.lodCoverage) ||
        (uniform.lodCoverage < 0.0 && pixelNoise < -uniform.lodCoverage)) { discard; }
  `);
}

/** Both sources are decoded display RGB. Detail is interpolated in linear light. */
export function createTerrainMaterial(surface: pc.Texture, forestBlend = false, coarseAperture=false): pc.StandardMaterial {
  const material = new pc.StandardMaterial();
  material.name = "Canonical surface";
  material.diffuse.set(0, 0, 0);
  material.emissive.set(1, 1, 1);
  material.emissiveVertexColor = true;
  material.emissiveMap = surface;
  (material as pc.StandardMaterial & { vertexColorGamma: boolean }).vertexColorGamma = true;
  // Colour stays emissive (black diffuse and specular, so lights add nothing); lighting is enabled only
  // so the sun's shadow map is evaluated: as a shadow catcher the terrain darkens where objects cast
  // shadows (surface-detail.ts TERRAIN_APPLY_SHADOW_*).
  material.useLighting = true;
  material.shadowCatcher = true;
  material.specular.set(0, 0, 0);
  material.ambient.set(0, 0, 0);
  material.setParameter("sdShadowStrength", 0.45);
  material.setParameter("sdMoonGroundRGB", [0, 0, 0]);
  material.setParameter("sdRoadDirectWeight", 1);
  material.setParameter("sdRockDirectWeight", -1);
  material.getShaderChunks(pc.SHADERLANGUAGE_GLSL).set("debugOutputPS", TERRAIN_SAVE_COLOR_GLSL);
  material.getShaderChunks(pc.SHADERLANGUAGE_WGSL).set("debugOutputPS", TERRAIN_SAVE_COLOR_WGSL);
  material.getShaderChunks(pc.SHADERLANGUAGE_GLSL).set("outlineOutputPS", TERRAIN_APPLY_SHADOW_GLSL);
  material.getShaderChunks(pc.SHADERLANGUAGE_WGSL).set("outlineOutputPS", TERRAIN_APPLY_SHADOW_WGSL);
  material.useSkybox = false;
  material.useFog = false;
  material.useTonemap = false;
  material.cull = pc.CULLFACE_NONE;
  material.setParameter("surfaceDetailWeight", 1);
  material.setParameter("surfaceDaylightTint", [1, 1, 1]);
  material.setParameter("surfaceRoadVisibility", 1);
  material.setParameter("surfaceProjectionWeight", 0);
  material.setParameter("surfaceOrigin", [0, 0]);
  material.setParameter("surfaceOffset", [0, 0, 0]);
  material.setParameter("surfaceFocus", [0, 0]);
  material.setParameter("surfaceTransition", 0);
  // Wide patches use one projection at shared canonical UV coordinates instead
  // of independently rotated tangent-plane approximations. Fine ENU meshes keep
  // their patch-relative Float32 precision; the transition is continuous.
  material.getShaderChunks(pc.SHADERLANGUAGE_GLSL).set("transformVS", `
    uniform vec2 surfaceOrigin;
    uniform vec3 surfaceOffset;
    uniform float surfaceProjectionWeight;
    uniform vec2 surfaceFocus;
    uniform float surfaceTransition;
    vec3 sphereVertex(vec2 uv) {
      float lat = (0.5 - uv.y) * 3.141592653589793;
      float lon = (uv.x - 0.5) * 6.283185307179586;
      return vec3(cos(lat) * sin(lon), sin(lat), cos(lat) * cos(lon));
    }
    vec3 sphereSurface(vec2 uv) {
      vec2 grid = uv * vec2(${LON_SEGMENTS}.0, ${LAT_SEGMENTS}.0), cell = floor(grid), f = fract(grid);
      vec2 a = cell / vec2(${LON_SEGMENTS}.0, ${LAT_SEGMENTS}.0), step = vec2(1.0/${LON_SEGMENTS}.0, 1.0/${LAT_SEGMENTS}.0);
      vec3 va = sphereVertex(a), vb = sphereVertex(a + vec2(step.x,0.0));
      vec3 vc = sphereVertex(a + vec2(0.0,step.y)), vd = sphereVertex(a + step);
      return f.x + f.y <= 1.0 ? va*(1.0-f.x-f.y)+vb*f.x+vc*f.y : vb*(1.0-f.y)+vc*(1.0-f.x)+vd*(f.x+f.y-1.0);
    }
    vec4 getPosition() {
      dModelMatrix = getModelMatrix();
      vec3 old = (dModelMatrix * vec4(vertex_position.xyz, 1.0)).xyz;
      float lat = (0.5 - vertex_texCoord0.y) * 3.141592653589793;
      float delta = (vertex_texCoord0.x - 0.5) * 6.283185307179586 - surfaceOrigin.x;
      float radius = ${PLANET_RADIUS};
      vec3 exact = vec3(radius * cos(lat) * sin(delta), vertex_position.y,
        -radius * (cos(surfaceOrigin.y) * sin(lat) - sin(surfaceOrigin.y) * cos(lat) * cos(delta))) + surfaceOffset;
      dPositionW = mix(old, exact, surfaceProjectionWeight);
      vec3 p = sphereSurface(vertex_texCoord0.xy) * radius;
      vec3 east = vec3(cos(surfaceFocus.x),0.0,-sin(surfaceFocus.x));
      vec3 up = vec3(cos(surfaceFocus.y)*sin(surfaceFocus.x),sin(surfaceFocus.y),cos(surfaceFocus.y)*cos(surfaceFocus.x));
      vec3 south = vec3(sin(surfaceFocus.y)*sin(surfaceFocus.x),-cos(surfaceFocus.y),sin(surfaceFocus.y)*cos(surfaceFocus.x));
      dPositionW = mix(dPositionW,vec3(dot(p,east),dot(p,up),dot(p,south)),surfaceTransition);
      return matrix_viewProjection * vec4(dPositionW, 1.0);
    }
    vec3 getWorldPosition() { return dPositionW; }
  `);
  material.getShaderChunks(pc.SHADERLANGUAGE_WGSL).set("transformVS", `
    uniform surfaceOrigin: vec2f;
    uniform surfaceOffset: vec3f;
    uniform surfaceProjectionWeight: f32;
    uniform surfaceFocus: vec2f;
    uniform surfaceTransition: f32;
    fn sphereVertex(uv: vec2f) -> vec3f {
      let lat = (0.5 - uv.y) * 3.141592653589793;
      let lon = (uv.x - 0.5) * 6.283185307179586;
      return vec3f(cos(lat)*sin(lon),sin(lat),cos(lat)*cos(lon));
    }
    fn sphereSurface(uv: vec2f) -> vec3f {
      let grid = uv * vec2f(${LON_SEGMENTS}.0,${LAT_SEGMENTS}.0); let cell = floor(grid); let f = fract(grid);
      let a = cell/vec2f(${LON_SEGMENTS}.0,${LAT_SEGMENTS}.0); let step = vec2f(1.0/${LON_SEGMENTS}.0,1.0/${LAT_SEGMENTS}.0);
      let va = sphereVertex(a); let vb = sphereVertex(a+vec2f(step.x,0.0));
      let vc = sphereVertex(a+vec2f(0.0,step.y)); let vd = sphereVertex(a+step);
      if (f.x+f.y <= 1.0) { return va*(1.0-f.x-f.y)+vb*f.x+vc*f.y; }
      return vb*(1.0-f.y)+vc*(1.0-f.x)+vd*(f.x+f.y-1.0);
    }
    fn getPosition() -> vec4f {
      dModelMatrix = getModelMatrix();
      let old = (dModelMatrix * vec4f(vertex_position.xyz, 1.0)).xyz;
      let lat = (0.5 - vertex_texCoord0.y) * 3.141592653589793;
      let delta = (vertex_texCoord0.x - 0.5) * 6.283185307179586 - uniform.surfaceOrigin.x;
      let radius = ${PLANET_RADIUS};
      let exact = vec3f(radius * cos(lat) * sin(delta), vertex_position.y,
        -radius * (cos(uniform.surfaceOrigin.y) * sin(lat) - sin(uniform.surfaceOrigin.y) * cos(lat) * cos(delta))) + uniform.surfaceOffset;
      dPositionW = mix(old, exact, uniform.surfaceProjectionWeight);
      let p = sphereSurface(vertex_texCoord0.xy)*radius;
      let east = vec3f(cos(uniform.surfaceFocus.x),0.0,-sin(uniform.surfaceFocus.x));
      let up = vec3f(cos(uniform.surfaceFocus.y)*sin(uniform.surfaceFocus.x),sin(uniform.surfaceFocus.y),cos(uniform.surfaceFocus.y)*cos(uniform.surfaceFocus.x));
      let south = vec3f(sin(uniform.surfaceFocus.y)*sin(uniform.surfaceFocus.x),-cos(uniform.surfaceFocus.y),sin(uniform.surfaceFocus.y)*cos(uniform.surfaceFocus.x));
      dPositionW = mix(dPositionW,vec3f(dot(p,east),dot(p,up),dot(p,south)),uniform.surfaceTransition);
      return uniform.matrix_viewProjection * vec4f(dPositionW, 1.0);
    }
    fn getWorldPosition() -> vec3f { return dPositionW; }
  `);
  if (forestBlend) {
    material.name = "Canonical near forest surface";
    material.setAttribute("vertex_forestCoarseTint", pc.SEMANTIC_ATTR8);
    material.setParameter("forestCoarseWeight", 0);
    material.setParameter("forestParentWeight", 0);
    const glsl = material.getShaderChunks(pc.SHADERLANGUAGE_GLSL);
    glsl.set("litUserDeclarationVS", "attribute vec4 vertex_forestCoarseTint; uniform float forestCoarseWeight; uniform float forestParentWeight;");
    glsl.set("litUserMainEndVS", "vVertexColor.rgb = mix(vVertexColor.rgb, pow(vertex_forestCoarseTint.rgb, vec3(2.2)), mix(forestCoarseWeight, forestParentWeight, (1.0 - step(0.0018, abs(vertex_forestCoarseTint.a - 160.0 / 255.0)))));");
    const wgsl = material.getShaderChunks(pc.SHADERLANGUAGE_WGSL);
    wgsl.set("litUserDeclarationVS", "attribute vertex_forestCoarseTint: vec4f; uniform forestCoarseWeight: f32; uniform forestParentWeight: f32;");
    wgsl.set("litUserMainEndVS", "output.vVertexColor = vec4f(mix(output.vVertexColor.rgb, pow(input.vertex_forestCoarseTint.rgb, vec3f(2.2)), mix(uniform.forestCoarseWeight, uniform.forestParentWeight, (1.0 - step(0.0018, abs(input.vertex_forestCoarseTint.a - 160.0 / 255.0))))), output.vVertexColor.a);");
  }
  material.setParameter("sdWaterCaster", -1);
  material.getShaderChunks(pc.SHADERLANGUAGE_GLSL).set("emissivePS", `
    uniform float surfaceDetailWeight;
    uniform float surfaceRoadVisibility;
    uniform vec3 surfaceDaylightTint;
    void getEmission() {
      // Vertex coverage interpolates between road and off-road samples.
      // Tighten the road-tint footprint to avoid broad jagged terrain fringes.
      float roadMask = smoothstep(0.68, 0.84, vVertexColor.a);
      dEmission = mix(vVertexColor.rgb, pow(vec3(112.0,92.0,62.0)/255.0,vec3(2.2)), roadMask * surfaceRoadVisibility);
      #ifdef STD_EMISSIVE_TEXTURE
        vec3 coarse = {STD_EMISSIVE_TEXTURE_DECODE}(texture2DBias({STD_EMISSIVE_TEXTURE_NAME}, {STD_EMISSIVE_TEXTURE_UV}, {STD_TEXTURE_BIAS})).{STD_EMISSIVE_TEXTURE_CHANNEL};
        dEmission = mix(coarse, dEmission, surfaceDetailWeight);
      #endif
      dEmission = dEmission * sdMul * sdShade + sdGlint;
      dEmission = dEmission * pow(surfaceDaylightTint, vec3(2.2)) + sdMoonSparkle;
    }
  `);
  material.getShaderChunks(pc.SHADERLANGUAGE_WGSL).set("emissivePS", `
    uniform surfaceDetailWeight: f32;
    uniform surfaceRoadVisibility: f32;
    uniform surfaceDaylightTint: vec3f;
    fn getEmission() {
      let roadMask = smoothstep(0.68, 0.84, vVertexColor.a);
      dEmission = mix(vVertexColor.rgb, pow(vec3f(112.0,92.0,62.0)/255.0,vec3f(2.2)), roadMask * uniform.surfaceRoadVisibility);
      #ifdef STD_EMISSIVE_TEXTURE
        let coarse = {STD_EMISSIVE_TEXTURE_DECODE}(textureSampleBias({STD_EMISSIVE_TEXTURE_NAME}, {STD_EMISSIVE_TEXTURE_NAME}Sampler, {STD_EMISSIVE_TEXTURE_UV}, {STD_TEXTURE_BIAS})).{STD_EMISSIVE_TEXTURE_CHANNEL};
        dEmission = mix(coarse, dEmission, uniform.surfaceDetailWeight);
      #endif
      dEmission = dEmission * sdMul * sdShade + sdGlint;
      dEmission = dEmission * pow(uniform.surfaceDaylightTint, vec3f(2.2)) + sdMoonSparkle;
    }
  `);
  material.setParameter("stairSkirtOrigin",[0,0,0,0]);
  material.setParameter("stairSkirtInverse",[1,0,0,1]);
  material.setParameter("stairSkirtBounds",[0,0,0,0]);
  installLodCoverage(material, "terrain",coarseAperture);
  material.update();
  return material;
}

/** Install only on the near canonical terrain material; coarse/background
 * terrain and every lit prop retain their existing shader and light path. */
export function installFungalGroundTerrain(material:pc.StandardMaterial){
 material.setParameter("fgCount",0);for(let i=0;i<3;i++){material.setParameter("fgPos"+i,[0,0,0,0]);material.setParameter("fgColor"+i,[0,0,0,0]);}
 const gl=material.getShaderChunks(pc.SHADERLANGUAGE_GLSL),wg=material.getShaderChunks(pc.SHADERLANGUAGE_WGSL);
 gl.set("litUserDeclarationPS",(gl.get("litUserDeclarationPS")??"")+"\n"+FUNGAL_GROUND_GLSL_DECL);
 wg.set("litUserDeclarationPS",(wg.get("litUserDeclarationPS")??"")+"\n"+FUNGAL_GROUND_WGSL_DECL);
 gl.set("outlineOutputPS",TERRAIN_APPLY_SHADOW_GLSL+FUNGAL_GROUND_GLSL);
 wg.set("outlineOutputPS",TERRAIN_APPLY_SHADOW_WGSL+FUNGAL_GROUND_WGSL);
 material.update();
}
