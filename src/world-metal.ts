/** Semantic flags carried by the unused alpha of opaque world-prop colour.
 * Do not apply to terrain, vegetation cards, characters or emissive meshes.
 * All triangle vertices share the same flag; no texture or UV sampling. */
export const WORLD_METAL = Object.freeze({ iron: 64, brass: 128, none: 255 });
/** Opaque native recipe identity tags. These are above the metal-tag interval
 * and below the untagged 255. Never put them on terrain/glow/foliage. */
export const WORLD_SURFACE = Object.freeze({ wood: 224, doorWood: 228, plaster: 232, interiorPlaster: 234, stone: 236, cloth: 240, floorPlank: 242, flagstone: 244, ceilingPlaster: 246, ceilingStone: 248, interiorMasonry: 250, ceilingWood: 252 });
export type WorldMaterialAlpha = (typeof WORLD_METAL)[keyof typeof WORLD_METAL] |
  (typeof WORLD_SURFACE)[keyof typeof WORLD_SURFACE];

/** Audited material names in the shipped Blender yard assets.
 * New assets can explicitly opt in via extras.worldMetal: "iron" | "brass".
 * Do not infer metal from dark colours or nonzero GLTF exporter defaults. */
export function yardMaterialAlpha(material?: {name?: string; extras?: {worldMetal?: string}}): WorldMaterialAlpha {
  const authored = material?.extras?.worldMetal;
  if (authored !== undefined)
    return authored === "iron" || authored === "brass" ? WORLD_METAL[authored] : WORLD_METAL.none;
  return material?.name === "iron" ? WORLD_METAL.iron : WORLD_METAL.none;
}

export const WORLD_METAL_GLSL = `
uniform float wsMetalEnabled;
void getMetalness(){
  float tag = vVertexColor.a;
  float iron = 1.0 - step(0.37, tag);
  float marked = 1.0 - step(0.75, tag);
  float fade = 1.0 - smoothstep(0.06, 0.22, sdMetalFootprint);
  dMetalness = wsMetalEnabled * marked * fade * mix(0.76, 0.62, iron);
}
`;
export const WORLD_METAL_WGSL = `
uniform wsMetalEnabled: f32;
fn getMetalness(){
  let tag = vVertexColor.a;
  let iron = 1.0 - step(0.37, tag);
  let marked = 1.0 - step(0.75, tag);
  let fade = 1.0 - smoothstep(0.06, 0.22, sdMetalFootprint);
  dMetalness = uniform.wsMetalEnabled * marked * fade * mix(0.76, 0.62, iron);
}
`;
// sdSpec is already the legacy dielectric F0. Do not multiply it by a
// second IOR factor when enabling the engine's actual metal BRDF.
export const WORLD_METAL_MODULATE_GLSL = `
vec3 getSpecularModulate(in vec3 specularity, in vec3 albedo, in float metalness, in float f0, in float specularityFactor){
  return mix(specularity, albedo, metalness);
}
vec3 getAlbedoModulate(in vec3 albedo, in float metalness){return albedo * (1.0 - metalness);}
`;
export const WORLD_METAL_MODULATE_WGSL = `
fn getSpecularModulate(specularity:vec3f, albedo:vec3f, metalness:f32, f0:f32, specularityFactor:f32)->vec3f{
  return mix(specularity, albedo, metalness);
}
fn getAlbedoModulate(albedo:vec3f, metalness:f32)->vec3f{return albedo * (1.0 - metalness);}
`;
export const WORLD_METAL_GLOSS_GLSL = `
void getGlossiness(){dGlossiness = mix(sdGloss, mix(0.53, 0.38, 1.0 - step(0.37, vVertexColor.a)), dMetalness) + 0.0000001;}
`;
export const WORLD_METAL_GLOSS_WGSL = `
fn getGlossiness(){dGlossiness = mix(sdGloss, mix(0.53, 0.38, 1.0 - step(0.37, vVertexColor.a)), dMetalness) + 0.0000001;}
`;
