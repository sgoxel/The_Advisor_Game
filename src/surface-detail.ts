import { CANONICAL_METRES_PER_SOURCE_UNIT, CANONICAL_PLANET_CIRCUMFERENCE } from "./planet.ts";
import { WORLD_METAL, WORLD_SURFACE } from "./world-metal.ts";
import { STAIR_SKIRT_VERTICAL_NORMAL_Y, STAIR_SKIRT_GROUND_GAP_M } from "./sunken-skirt-rules.ts";

/**
 * Procedural surface detail (presentation only, no textures).
 *
 * Every pixel of the terrain and of the lit world material (buildings, props, Blender models) gets a
 * small world-space pattern chosen from its own colour and orientation: grass, dirt, rock, sand, snow
 * and roads on the ground; brick, plaster, timber and stone blocks on walls; roof tiles on slopes;
 * paving on grey flats; leaf noise on foliage. The pattern tints the albedo and carries a tiny height
 * field that bends the normal (Mikkelsen surface-gradient bump mapping from screen derivatives), so
 * grooves, mortar and seams answer the sun and lamp light.
 *
 * Cost control: patterns are laid out in metres and each feature fades out when it would be smaller
 * than a few pixels, so they never shimmer; above ~0.45 m per pixel (beyond Close zoom) the fine patterns stop. The map water
 * reflection band is sparse and fades out at its own coarser footprint limit. Patterns follow world position, so they are stable while the camera moves (the
 * render frame only re-centres after ~2 km of panning).
 */
export type SurfaceDetailMode = "terrain" | "lit";
/** Near roads already have a metre-anchored normal pattern. Suppress only
 * its direct-light response when the directional caster delivers no energy.
 * Map and the fully lit scene retain their established presentation. */
export function roadNormalDirectWeight(nearFps: boolean, directionalIntensity: number): number {
  if (!nearFps) return 1;
  return Number.isFinite(directionalIntensity) ? Math.max(0, Math.min(1, directionalIntensity / .22)) : 0;
}
/** Negative marks the untouched map path. Dim direct light gives subdued
 * relief, and zero-energy FPS light cannot shade ground grain. The full
 * moon is the reference for a stable normal strength; the existing darker
 * night base colour still keeps the resulting moon relief much subtler. */
export function rockNormalDirectWeight(nearFps: boolean, directionalIntensity: number): number {
  if (!nearFps) return -1;
  return Number.isFinite(directionalIntensity)
    ? Math.sqrt(Math.max(0, Math.min(1, directionalIntensity / 0.22)))
    : 0;
}

const M = CANONICAL_METRES_PER_SOURCE_UNIT.toFixed(6);

/** Pattern ids shared by both shader languages (also used by tests of the classifier). */
export const SURFACE_KIND = Object.freeze({
  none: 0, grass: 1, dirt: 2, rock: 3, road: 4, sand: 5, snow: 6, paving: 7, brick: 8, plaster: 9,
  wood: 10, roof: 11, foliage: 12, ashlar: 13, water: 14, dunes: 15, cracked: 16, mud: 17, forestFloor: 18,
  meadow: 19, metal: 20, glass: 21, cloth: 22, flagstone: 23, ceilingStone: 24, ceilingPlaster: 25, ceilingWood: 26, floorPlank: 27,
});

/** Exact authored opaque WALL palette and a vertical-only residence profile.
 * The renderer's consumer proof must establish that every matching face is an
 * internal partition before enabling this optional material uniform. */
export const PARTITION_PLASTER_RGB=Object.freeze([178,172,149] as const);
export const PARTITION_PLASTER_NORMAL_Y=.2;

/** Display-RGB (0-255) classifier mirrored by the shaders: lit-material kind for a colour and |normal.y|. */
export function litSurfaceKind(rgb: readonly [number, number, number], ny: number, alpha: number = WORLD_METAL.none): number {
  // Recipe identity wins over heuristics; old untagged/metal geometry is unchanged.
  if (alpha === WORLD_SURFACE.wood || alpha === WORLD_SURFACE.doorWood) return SURFACE_KIND.wood;
  if ((alpha === WORLD_SURFACE.plaster || alpha === WORLD_SURFACE.interiorPlaster)) return SURFACE_KIND.plaster;
  if (alpha === WORLD_SURFACE.stone || alpha === WORLD_SURFACE.interiorMasonry) return SURFACE_KIND.ashlar;
  if (alpha === WORLD_SURFACE.cloth) return SURFACE_KIND.cloth;
  if (alpha === WORLD_SURFACE.flagstone) return SURFACE_KIND.flagstone;
  if (alpha === WORLD_SURFACE.ceilingStone) return SURFACE_KIND.ceilingStone;
  if (alpha === WORLD_SURFACE.ceilingPlaster) return SURFACE_KIND.ceilingPlaster;
  if (alpha === WORLD_SURFACE.ceilingWood) return SURFACE_KIND.ceilingWood;
  if (alpha === WORLD_SURFACE.floorPlank) return SURFACE_KIND.floorPlank;
  const [r, g, b] = rgb.map((v) => v / 255), lum = r * .3 + g * .59 + b * .11, sat = Math.max(r, g, b) - Math.min(r, g, b);
  const green = g > r * 1.06 && g > b * 1.12, red = r > g * 1.6 && r > b * 1.6 && sat > .2, brown = r >= g && g >= b && sat > .08 && !red;
  const metal = sat < .06 && lum < .3;
  const K = SURFACE_KIND;
  if (lum < .16) return b >= r ? K.glass : K.none;
  if (ny > .975) {
    if (b > r * 1.35 && b > g * 1.04 && lum > .25) return K.water;
    return green ? K.grass : metal ? K.roof : sat < .07 && lum > .3 ? K.paving : r > g * 1.3 && sat > .12 ? K.roof : brown || red ? K.dirt : K.none;
  }
  if (ny > .2) return green ? K.foliage : K.roof;
  if (metal) return K.metal;
  if (green) return K.foliage;
  if (red) return K.brick;
  if (brown && lum < .5) return K.wood;
  if (sat < .08 && lum > .62) return K.plaster;
  if (sat < .1 && lum > .3) return K.ashlar;
  return lum > .55 ? K.plaster : K.none;
}

/** Display-RGB (0-255) terrain classifier mirrored by the shaders (vertex colours from climate.ts TERRAIN_PALETTE). */
export function terrainSurfaceKind(rgb: readonly [number, number, number], ny: number, road = false): number {
  const [r, g, b] = rgb.map((v) => v / 255), lum = r * .3 + g * .59 + b * .11, sat = Math.max(r, g, b) - Math.min(r, g, b);
  const K = SURFACE_KIND;
  if (road) return K.road;
  // Thresholds measured on rendered close-up terrain colours (terrainTint) per climate class.
  if (b > r * 1.35 && b > g * 1.04) return K.water;
  if (lum > .75 && sat < .14) return K.snow;
  if (ny < .6 || sat < .07) return K.rock;
  if (g >= r) return g > r * 1.4 ? K.forestFloor : g > r * 1.15 && lum > .5 ? K.meadow : K.grass;
  if (sat < .17) return K.rock;
  if (lum > .62 && r < b * 1.6) return K.sand;
  if (sat > .29 && r > b * 1.85) return K.dunes;
  if (g > r * .84) return K.cracked;
  if (lum < .38) return K.mud;
  return K.dirt;
}

/** Both renderers use identical ripple and reflection maths. The low-frequency
 * phase warp and soft envelopes break long periodic crests into short wavelets. */
const waterWavelets = (wgsl: boolean) => {
  const v = wgsl ? "vec2f" : "vec2", d = wgsl ? "let" : "float";
  return `
    ${d} swell = sdNoise(uv * 0.31 + ${v}(t * 0.064, -t * 0.044));
    ${d} drift = sdNoise(uv * 0.74 + ${v}(-t * 0.13, t * 0.085));
    ${d} a = sin(dot(uv, ${v}(3.15, 1.32)) + 7.3 * swell - t * 1.53) * (0.22 + 0.68 * drift);
    ${d} b = sin(dot(uv, ${v}(-3.91, 4.76)) - 8.6 * drift - t * 2.10) * (0.18 + 0.52 * swell);
    ${d} w = a * sdVis(1.55, fp) + b * sdVis(1.0, fp);
    ${d} mottling = (drift - 0.5) * 0.031 * sdVis(1.3, fp) + w * 0.018;`;
};

const GLSL_DECLARATION = `
uniform vec3 sdSunDir;
uniform float sdStrength;
uniform float sdTime;
uniform float sdSunDaylight;
uniform float sdWaterCaster;
uniform float sdShadowStrength;
uniform vec3 sdMoonGroundRGB;
uniform float sdRoadDirectWeight;
uniform float sdRockDirectWeight;
vec3 sdMul = vec3(1.0);
vec3 sdGrad = vec3(0.0);
float sdShade = 1.0;
vec3 sdGlint = vec3(0.0);
vec3 sdMoonSparkle = vec3(0.0);
float sdGloss = 0.04;
float sdSpec = 0.04;
vec3 sdOutColor = vec3(0.0);
float sdHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float sdNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(sdHash(i), sdHash(i + vec2(1.0, 0.0)), u.x), mix(sdHash(i + vec2(0.0, 1.0)), sdHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
// 3D world-metre rock noise: no per-triangle tangent/UV seam on steep faces.
float sdNoise3(vec3 p) {
  float z = floor(p.z); float f = fract(p.z); float t = f * f * (3.0 - 2.0 * f);
  vec2 offset = vec2(17.31, 29.77);
  return mix(sdNoise(p.xy + offset * z), sdNoise(p.xy + offset * (z + 1.0)), t);
}
vec2 sdCells(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); float d1 = 8.0; float d2 = 8.0; float id = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y)); vec2 c = i + g;
      vec2 r = g + vec2(sdHash(c), sdHash(c + 17.31)) * 0.8 + 0.1 - f;
      float d = dot(r, r);
      if (d < d1) { d2 = d1; d1 = d; id = sdHash(c + 5.71); } else if (d < d2) { d2 = d; }
    }
  }
  return vec2((sqrt(d2) - sqrt(d1)) * 0.5, id);
}
float sdVis(float size, float fp) { return smoothstep(1.5, 4.0, size / fp); }
float sdGroove(float edge, float width, float fp) { return 1.0 - smoothstep(width * 0.5, width * 0.5 + fp, edge); }
vec4 sdRock3D(vec3 p, float fp) {
  float broad = sdNoise3(p * 0.28), grain = sdNoise3(p * 1.7);
  float visible = sdVis(2.5, fp);
  // Smooth, world-anchored rock grain without dark closed noise contours:
  // those repeated cells read as a tile grid in the original Close cliff.
  float tone = (broad - 0.5) * 0.20 * visible + (grain - 0.5) * 0.12 * sdVis(0.4, fp);
  return vec4(vec3(1.0 + tone),
    (broad - 0.5) * 0.012 + (grain - 0.5) * 0.008);
}
vec4 sdBlocks(vec2 uv, vec2 size, float joint, float fp, float toneAmp) {
  vec2 b = uv / size; float row = floor(b.y); b.x += 0.5 * (row - 2.0 * floor(row * 0.5));
  vec2 cell = floor(b); vec2 f = fract(b); vec2 e = min(f, 1.0 - f) * size;
  float g = sdGroove(min(e.x, e.y), joint, fp) * sdVis(size.y, fp);
  float tone = (sdHash(cell + row * 7.13) - 0.5) * toneAmp * sdVis(size.x, fp);
  return vec4(vec3((1.0 + tone) * (1.0 - 0.38 * g)), -g * 0.015 + smoothstep(0.0, 0.05, min(e.x, e.y)) * 0.006);
}
vec4 sdGrass(vec2 uv, float fp) {
  float big = sdNoise(uv * 0.35); float mid = sdNoise(uv * 1.7); float fine = sdNoise(uv * 11.0);
  float tone = (big - 0.5) * 0.22 * sdVis(3.0, fp) + (mid - 0.5) * 0.18 * sdVis(0.6, fp) + (fine - 0.5) * 0.18 * sdVis(0.07, fp);
  vec3 dry = mix(vec3(1.0), vec3(1.1, 1.06, 0.8), smoothstep(0.55, 0.8, big) * 0.6 * sdVis(3.0, fp));
  return vec4(vec3(1.0 + tone) * dry, mid * 0.02 + fine * 0.012 * sdVis(0.07, fp));
}
vec4 sdPattern(float kind, vec2 uv, float fp) {
  if (kind < 1.5) {
    return sdGrass(uv, fp);
  } else if (kind < 2.5 || (kind > 3.5 && kind < 4.5)) {
    float road = step(3.5, kind);
    float blotch = sdNoise(uv * 0.6); float grain = sdNoise(uv * 5.0); vec2 c = sdCells(uv * 5.0);
    float pebble = step(0.8 - road * 0.06, c.y) * smoothstep(0.01, 0.04, c.x / 5.0) * sdVis(0.2, fp);
    float tone = (blotch - 0.5) * 0.25 * sdVis(1.6, fp) + (grain - 0.5) * 0.16 * sdVis(0.2, fp);
    return vec4(vec3(1.0 + tone) * mix(vec3(1.0), vec3(1.16, 1.13, 1.1), pebble), grain * 0.01 + pebble * 0.02);
  } else if (kind < 3.5) {
    vec2 c = sdCells(uv * 0.30); float edge = c.x / 0.30; float grain = sdNoise(uv * 3.0);
    float crack = sdGroove(edge, 0.025, fp) * sdVis(0.6, fp);
    float tone = (c.y - 0.5) * 0.2 * sdVis(1.2, fp) + (grain - 0.5) * 0.2 * sdVis(0.3, fp);
    return vec4(vec3((1.0 + tone) * (1.0 - 0.20 * crack)), -crack * 0.012 + grain * 0.02 + smoothstep(0.0, 0.3, edge) * 0.03);
  } else if (kind < 5.5) {
    float s = sin((uv.x * 0.8 + uv.y * 0.6 + sdNoise(uv * 0.5) * 2.0) * 12.0) * sdVis(0.5, fp);
    return vec4(vec3(1.0 + 0.06 * s), 0.008 * s);
  } else if (kind < 6.5) {
    float n = sdNoise(uv * 0.8);
    return vec4(vec3(1.0 + (n - 0.5) * 0.06), n * 0.03);
  } else if (kind < 7.5) {
    vec2 c = sdCells(uv * 3.0); float edge = c.x / 3.0;
    float joint = sdGroove(edge, 0.03, fp) * sdVis(0.33, fp);
    return vec4(vec3((1.0 + (c.y - 0.5) * 0.2 * sdVis(0.33, fp)) * (1.0 - 0.4 * joint)), -joint * 0.02 + smoothstep(0.0, 0.08, edge) * 0.015);
  } else if (kind < 8.5) {
    return sdBlocks(uv, vec2(0.44, 0.16), 0.03, fp, 0.24);
  } else if (kind < 9.5) {
    float n = sdNoise(uv * 0.9); float fine = sdHash(floor(uv * 25.0));
    return vec4(vec3(1.0 + (n - 0.5) * 0.12 * sdVis(1.0, fp) + (fine - 0.5) * 0.06 * sdVis(0.04, fp)), sdNoise(uv * 4.0) * 0.004);
  } else if (kind < 10.5) {
    float rows = uv.y / 0.22; float row = floor(rows); float e = min(fract(rows), 1.0 - fract(rows)) * 0.22;
    float seam = sdGroove(e, 0.02, fp) * sdVis(0.22, fp);
    float grain = sdNoise(vec2(uv.x * 0.7, uv.y * 22.0));
    float tone = (sdHash(vec2(row, 3.7)) - 0.5) * 0.2 * sdVis(0.22, fp) + (grain - 0.5) * 0.18 * sdVis(0.05, fp);
    return vec4(vec3((1.0 + tone) * (1.0 - 0.45 * seam)), -seam * 0.01 + grain * 0.003);
  } else if (kind < 11.5) {
    float rows = uv.y / 0.28; float row = floor(rows); float fy = fract(rows);
    float cols = uv.x / 0.32 + 0.5 * (row - 2.0 * floor(row * 0.5)); float fx = fract(cols);
    float vis = sdVis(0.28, fp);
    float seam = sdGroove(min(fx, 1.0 - fx) * 0.32, 0.02, fp) * vis;
    float tone = (sdHash(vec2(floor(cols), row)) - 0.5) * 0.2 * vis;
    return vec4(vec3((1.0 + tone) * (1.0 - 0.3 * seam) * mix(1.0, 0.86 + 0.14 * fy, vis)), ((1.0 - fy) * 0.03 - seam * 0.01) * vis);
  } else if (kind < 12.5) {
    float n = sdNoise(uv * 4.0); float m = sdNoise(uv * 1.1);
    return vec4(vec3(1.0 + (n - 0.5) * 0.3 * sdVis(0.25, fp) + (m - 0.5) * 0.15), n * 0.04);
  } else if (kind < 13.5) {
    vec4 stones = sdBlocks(uv, vec2(0.7, 0.32), 0.035, fp, 0.28);
    float grain = sdNoise(uv * 6.0);
    return vec4(stones.rgb * (1.0 + (grain - 0.5) * 0.1 * sdVis(0.15, fp)), stones.a + grain * 0.004);
  } else if (kind < 14.5) {
    float t = sdTime;${waterWavelets(false)}
    return vec4(vec3(1.0 + mottling), w * 0.018);
  } else if (kind < 15.5) {
    float dune = sin((dot(uv, vec2(0.6, 0.8)) + sdNoise(uv * 0.04) * 14.0) * 0.35);
    float ripple = sin((dot(uv, vec2(0.8, 0.6)) + sdNoise(uv * 0.7)) * 9.0) * sdVis(0.35, fp);
    return vec4(vec3(1.0 + dune * 0.08 + ripple * 0.04), dune * 0.3 + ripple * 0.008);
  } else if (kind < 16.5) {
    vec2 c = sdCells(uv * 0.8); float edge = c.x / 0.8;
    float crackArea = smoothstep(0.52, 0.7, sdNoise(uv * 0.12)); float crack = sdGroove(edge, 0.03, fp) * sdVis(1.2, fp) * crackArea;
    float tone = (c.y - 0.5) * 0.16 * sdVis(0.6, fp) * crackArea + (sdNoise(uv * 4.0) - 0.5) * 0.1;
    return vec4(vec3((1.0 + tone) * (1.0 - 0.3 * crack)), smoothstep(0.0, 0.12, edge) * 0.012 * crack - crack * 0.012);
  } else if (kind < 17.5) {
    float blotch = sdNoise(uv * 0.5); float lumps = sdNoise(uv * 3.0);
    float wet = smoothstep(0.58, 0.68, blotch);
    return vec4(vec3((1.0 + (lumps - 0.5) * 0.18 * sdVis(0.3, fp)) * (1.0 - 0.22 * wet)), lumps * 0.025 * (1.0 - wet));
  } else if (kind < 18.5) {
    float n = sdNoise(uv * 0.5); vec2 c = sdCells(uv * 6.0);
    float leaf = step(0.45, c.y) * smoothstep(0.0, 0.02, c.x / 6.0) * sdVis(0.16, fp);
    vec3 litter = mix(vec3(1.3, 1.0, 0.72), vec3(1.15, 0.85, 0.6), step(0.75, c.y));
    float needles = (sdNoise(uv * vec2(14.0, 3.0)) - 0.5) * 0.2 * sdVis(0.06, fp);
    return vec4(mix(vec3(1.0 + (n - 0.5) * 0.25 + needles), litter, leaf * 0.85), n * 0.03 + leaf * 0.01);
  } else if (kind < 19.5) {
    vec4 grass = sdGrass(uv, fp);
    vec2 c = sdCells(uv * 5.0);
    float bloom = step(0.9, c.y) * smoothstep(0.03, 0.06, c.x / 5.0) * sdVis(0.12, fp);
    vec3 petal = c.y > 0.966 ? vec3(2.3, 2.2, 2.0) : (c.y > 0.933 ? vec3(2.3, 1.9, 0.6) : vec3(1.8, 0.9, 2.2));
    return vec4(mix(grass.rgb, petal, bloom), grass.a + bloom * 0.02);
  } else if (kind < 20.5) {
    float streak = sdNoise(vec2(uv.x * 30.0, uv.y * 2.0));
    return vec4(vec3(1.0 + (streak - 0.5) * 0.12 * sdVis(0.05, fp)), streak * 0.001);
  }
  if (kind > 21.5 && kind < 22.5) {
    // Matte cloth: broad uneven dye and fine fabric grain, no masonry joints.
    float dye = (sdNoise(uv * 2.7) - 0.5) * sdVis(0.36, fp);
    float clothGrain = (sdNoise(uv * vec2(24.0, 18.0)) - 0.5) * sdVis(0.045, fp);
    return vec4(vec3(1.0 + dye * 0.18 + clothGrain * 0.16), clothGrain * 0.0015);
  }
  return vec4(1.0, 1.0, 1.0, 0.0);
}
float sdKindLit(vec3 c, float ny, float tag) {
  if (abs(tag * 255.0 - ${WORLD_SURFACE.wood}.0) < 0.5) return 10.0;
  if (abs(tag * 255.0 - ${WORLD_SURFACE.doorWood}.0) < 0.5) return 10.0;
  if ((abs(tag * 255.0 - ${WORLD_SURFACE.plaster}.0) < 0.5 || abs(tag * 255.0 - ${WORLD_SURFACE.interiorPlaster}.0) < 0.5)) return 9.0;
  if (abs(tag * 255.0 - ${WORLD_SURFACE.stone}.0) < 0.5) return 13.0;
  if (abs(tag * 255.0 - ${WORLD_SURFACE.cloth}.0) < 0.5) return 22.0;
  float lum = dot(c, vec3(0.3, 0.59, 0.11)); float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  bool green = c.g > c.r * 1.06 && c.g > c.b * 1.12;
  bool red = c.r > c.g * 1.6 && c.r > c.b * 1.6 && sat > 0.2;
  bool brown = c.r >= c.g && c.g >= c.b && sat > 0.08 && !red;
  bool metal = sat < 0.06 && lum < 0.3;
  if (lum < 0.16) { return c.b >= c.r ? 21.0 : 0.0; }
  if (ny > 0.975) {
    if (c.b > c.r * 1.35 && c.b > c.g * 1.04 && lum > 0.25) { return 14.0; }
    if (green) { return 1.0; }
    if (metal) { return 11.0; }
    if (sat < 0.07 && lum > 0.3) { return 7.0; }
    if (c.r > c.g * 1.3 && sat > 0.12) { return 11.0; }
    if (brown || red) { return 2.0; }
    return 0.0;
  }
  if (ny > 0.2) { return green ? 12.0 : 11.0; }
  if (metal) { return 20.0; }
  if (green) { return 12.0; }
  if (red) { return 8.0; }
  if (brown && lum < 0.5) { return 10.0; }
  if (sat < 0.08 && lum > 0.62) { return 9.0; }
  if (sat < 0.1 && lum > 0.3) { return 13.0; }
  return lum > 0.55 ? 9.0 : 0.0;
}
float sdKindTerrain(vec3 c, float road, float ny) {
  if (road > 0.5) { return 4.0; }
  float lum = dot(c, vec3(0.3, 0.59, 0.11)); float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  if (c.b > c.r * 1.35 && c.b > c.g * 1.04) { return 14.0; }
  if (lum > 0.75 && sat < 0.14) { return 6.0; }
  if (ny < 0.6 || sat < 0.07) { return 3.0; }
  if (c.g >= c.r) { return c.g > c.r * 1.4 ? 18.0 : (c.g > c.r * 1.15 && lum > 0.5 ? 19.0 : 1.0); }
  if (sat < 0.17) { return 3.0; }
  if (lum > 0.62 && c.r < c.b * 1.6) { return 5.0; }
  if (sat > 0.29 && c.r > c.b * 1.85) { return 15.0; }
  if (c.g > c.r * 0.84) { return 16.0; }
  if (lum < 0.38) { return 17.0; }
  return 2.0;
}
`;

const glslMainStart = (mode: SurfaceDetailMode,partitionRelief=false) => `
#ifdef FORWARD_PASS
{
  vec3 sdP = vPositionW * ${M};
  vec3 sdDx = dFdx(sdP); vec3 sdDy = dFdy(sdP);
  float sdFp = max(length(sdDx), length(sdDy));
  ${mode === "lit" ? "sdMetalFootprint = sdFp;" : ""}
  vec3 sdN = cross(sdDx, sdDy); sdN = sdN / max(length(sdN), 1e-12);
  ${mode === "terrain" ? "if (sdN.y < 0.0) { sdN = -sdN; }" : ""}
  float sdNy = abs(sdN.y);
  ${mode === "terrain" ? `
  if (stairSkirtOrigin.w > 0.5 && sdNy < ${STAIR_SKIRT_VERTICAL_NORMAL_Y} && sdP.y < stairSkirtOrigin.y - ${STAIR_SKIRT_GROUND_GAP_M}) {
    vec2 stairDelta = sdP.xz - stairSkirtOrigin.xz;
    vec2 stairLocal = vec2(dot(stairSkirtInverse.xy, stairDelta), dot(stairSkirtInverse.zw, stairDelta));
    if (stairLocal.x > stairSkirtBounds.x && stairLocal.x < stairSkirtBounds.y && stairLocal.y > stairSkirtBounds.z && stairLocal.y < stairSkirtBounds.w) discard;
  }` : ""}
  vec2 sdT = vec2(-sdN.z, sdN.x); sdT = sdT / max(length(sdT), 1e-6);
  // Terrain keeps stable XZ texture for nonrock ground; rock alone receives
  // world-metre 3D noise, so neighboring cliff triangles cannot rotate its UV.
  vec2 sdWallUv = vec2(dot(sdP.xz, sdT), sdNy > 0.2 ? sdP.y / max(length(sdN.xz), 0.2) : sdP.y);
  vec2 sdUv = ${mode === "terrain" ? "sdP.xz" : "sdNy > 0.975 ? sdP.xz : sdWallUv"};
  ${mode === "lit" ? `if (sdNy < 0.2 && abs(vVertexColor.a * 255.0 - ${WORLD_SURFACE.doorWood}.0) < 0.5) sdUv = sdWallUv.yx;` : ""}
  vec3 sdC = pow(max(vVertexColor.rgb, vec3(0.0)), vec3(1.0 / 2.2));
  float sdKind = ${mode === "terrain" ? "sdKindTerrain(sdC, smoothstep(0.68, 0.84, vVertexColor.a), sdNy)" : "sdKindLit(sdC, sdNy, vVertexColor.a)"};
  vec4 sdPat = vec4(1.0, 1.0, 1.0, 0.0);
  if (sdFp < 0.45 && sdKind > 0.5 && sdStrength > 0.0) {
    ${mode === "terrain"
      ? "if (sdKind > 2.5 && sdKind < 3.5) { sdPat = sdRock3D(sdP, sdFp); } else { sdPat = sdPattern(sdKind, sdUv, sdFp); }"
       : partitionRelief ? `sdPat = sdPattern(sdKind, sdUv, sdFp); if ((abs(vVertexColor.a * 255.0 - ${WORLD_SURFACE.plaster}.0) < 0.5 || abs(vVertexColor.a * 255.0 - ${WORLD_SURFACE.interiorPlaster}.0) < 0.5)) {
        bool sdPartition = sdPartitionRelief > 0.5 && sdNy < ${PARTITION_PLASTER_NORMAL_Y} && all(lessThan(abs(sdC * 255.0 - vec3(${PARTITION_PLASTER_RGB.map(v=>v.toFixed(1)).join(", ")})), vec3(0.5)));
        sdPat.rgb = vec3(1.0) + (sdPat.rgb - vec3(1.0)) * (sdPartition ? 2.05 : 1.65); sdPat.a *= sdPartition ? 1.9 : 1.5;
      }`: `sdPat = sdPattern(sdKind, sdUv, sdFp); if ((abs(vVertexColor.a * 255.0 - ${WORLD_SURFACE.plaster}.0) < 0.5 || abs(vVertexColor.a * 255.0 - ${WORLD_SURFACE.interiorPlaster}.0) < 0.5)) { sdPat.rgb = vec3(1.0) + (sdPat.rgb - vec3(1.0)) * 1.65; sdPat.a *= 1.5; }`}
  }
  float sdBeachMask = ${mode === "terrain" ? "smoothstep(0.015, 0.20, vVertexColor.a) * (1.0 - smoothstep(0.56, 0.66, vVertexColor.a))" : "0.0"};
  float sdFade = (1.0 - smoothstep(0.2, 0.45, sdFp)) * sdStrength;
  if (sdBeachMask > 0.0 && sdFade > 0.0) {
    vec4 bed = sdPattern(5.0, sdUv, sdFp);
    sdPat = mix(sdPat, vec4(mix(vec3(1.0), bed.rgb, 0.28), bed.a * 0.16), sdBeachMask);
  }
  sdMul = mix(vec3(1.0), sdPat.rgb, sdFade);
  float sdH = sdPat.a * sdFade;
  float sdDhx = dFdx(sdH); float sdDhy = dFdy(sdH);
  vec3 sdR1 = cross(sdDy, sdN); vec3 sdR2 = cross(sdN, sdDx); float sdDet = dot(sdDx, sdR1);
  sdGrad = sign(sdDet) * (sdDhx * sdR1 + sdDhy * sdR2) / max(abs(sdDet), 1e-10);
  float sdGl = length(sdGrad); if (sdGl > 1.2) { sdGrad *= 1.2 / sdGl; }
  // Shine: water, metal and glass are glossy; roof tiles a little.
  float sdG = 0.04; float sdS = 0.04;
  if (sdKind > 13.5 && sdKind < 14.5) { sdG = 0.88; sdS = 0.35; }
  else if (sdKind > 19.5 && sdKind < 20.5) { sdG = 0.72; sdS = 0.55; }
  else if (sdKind > 20.5 && sdKind < 21.5) { sdG = 0.92; sdS = 0.45; }
  else if (sdKind > 10.5 && sdKind < 11.5) { sdG = 0.2; sdS = 0.06; }${mode === "lit" ? `
  else if (sdKind > 22.5 && sdKind < 23.5) { sdG = 0.13; sdS = 0.045; }
  else if (sdKind > 23.5 && sdKind < 24.5) { sdG = 0.055; sdS = 0.04; }
  else if (sdKind > 24.5 && sdKind < 25.5) { sdG = 0.025; sdS = 0.035; }
  else if (sdKind > 25.5 && sdKind < 26.5) { sdG = 0.065; sdS = 0.04; }
  else if (sdKind > 26.5 && sdKind < 27.5) { sdG = 0.12; sdS = 0.045; }` : ""}
  sdGloss = mix(0.04, sdG, sdFade); sdSpec = mix(0.04, sdS, sdFade);
  ${mode === "terrain" ? `
  vec3 sdL = normalize(sdSunDir);
  vec3 sdNb = normalize(sdN - sdGrad);
  float sdDay = smoothstep(-0.05, 0.25, sdL.y);
  // Physical slope faces catch daylight before micro-bump shading. A flat
  // patch has dot(sdN, sdL) == sdL.y, so existing level roads and fields
  // keep their original colour. No height exaggeration or collision offset.
  // Continuous 3D rock grain is already world-space; the actual Close cliff
  // screenshot's heavy polygon outlines come from per-face sun contrast.
  // Attenuate ONLY steep rock facets, retaining geometric shading elsewhere.
  float sdCliffFacets = (1.0 - smoothstep(0.25, 0.65, sdNy)) *
    (1.0 - step(0.5, abs(sdKind - 3.0)));
  float sdFacetGain = mix(0.55, 0.32, sdCliffFacets);
  float sdNormalLight = sdKind == 4.0 ? sdRoadDirectWeight : 1.0;
  // Reuse the same established world-space grain. Only non-cliff rock
  // gains more readable normals; never boost or retune slope geometry.
  float sdGroundRock = sdKind == 3.0 && sdRockDirectWeight >= 0.0 ? smoothstep(0.70, 0.90, sdNy) : 0.0;
  float sdNormalDelta = (dot(sdNb, sdL) - dot(sdN, sdL)) * sdNormalLight;
  if (sdGroundRock > 0.0) {
    vec3 sdRockN = normalize(sdN - sdGrad * 10.0);
    sdNormalDelta = mix(sdNormalDelta,
      (dot(sdRockN, sdL) - dot(sdN, sdL)) * sdRockDirectWeight, sdGroundRock);
  }
  sdShade = clamp(1.0 + (sdFacetGain * (dot(sdN, sdL) - sdL.y) +
    1.3 * sdNormalDelta) * sdDay, 0.55, 1.45);
  // Sun glints on water, wet mud and snow (the terrain is unlit, so the highlight is added here).
  vec3 sdV = normalize(view_position - vPositionW);
  float sdSpecDot = max(dot(reflect(-sdL, sdNb), sdV), 0.0);
  float sdSnow = step(5.5, sdKind) * step(sdKind, 6.5);
  float sdGlintAmt = step(16.5, sdKind) * step(sdKind, 17.5) * smoothstep(0.58, 0.68, sdNoise(sdUv * 0.5)) * pow(sdSpecDot, 60.0) * 0.6
    + sdSnow * (pow(sdSpecDot, 20.0) * 0.18 + step(0.996, sdHash(floor(sdUv * 25.0))) * 0.5);
  sdGlint = vec3(1.0, 0.96, 0.88) * sdGlintAmt * sdDay * sdFade;
  if (sdKind > 13.5 && sdKind < 14.5 && sdFade > 0.0 && sdBeachMask < 1.0) {
    float sdWaterFade = sdFade * (1.0 - sdBeachMask);
    float waterCaster = sdWaterCaster < 0.0 ? 1.0 : sdWaterCaster;
    // Use the actual day/night blend, not the light elevation: the moon is also above the horizon.
    float day = sdSunDaylight;
    float mirror = max(dot(reflect(-sdL, sdN), sdV), 0.0);
    // Crest positions stay in world space; local phases control brief flashes.
    // Reuse canonical terrain UV0 so that moving the render origin cannot move glint cells.
    vec2 sdWaterXZ = (vUv0 - vec2(0.5)) * vec2(${CANONICAL_PLANET_CIRCUMFERENCE.toFixed(1)}, ${(CANONICAL_PLANET_CIRCUMFERENCE/2).toFixed(1)});
    vec2 crestUv = sdWaterXZ * vec2(2.4, 3.4);
    float crest = sdNoise(crestUv);
    float offset = sdNoise(crestUv * 0.54 + vec2(31.8, 14.4));
    float blink = 0.5 + 0.5 * cos(sdTime * (2.8 + 2.9 * offset) + 6.283185 * offset);
    float flash = smoothstep(0.70, 0.91, crest) * smoothstep(0.44, 0.95, blink) * sdVis(0.56, sdFp);
    float facet = smoothstep(0.83, 0.995, mirror);
    float pin = flash * facet;
    float facing = pow(mirror, 24.0);
    float daylightGlint = pow(mirror, 18.0) * 0.004 + pow(mirror, 46.0) * flash * 0.40;
    // Glint envelopes use the stable surface normal and canonical wave phase.
    // Keep the camera-local legacy micro-ripple shading out of the flash gate.
    // Treat almost-white glints as reflected light, not blue-tinted water pigment.
    sdMoonSparkle = vec3(0.78, 0.87, 1.0) * (pin * pin * 0.46) * facing * (1.0 - day) * sdWaterFade * waterCaster;
    sdGlint = vec3(1.0, 0.97, 0.91) * daylightGlint * day * sdWaterFade * waterCaster;
    sdMul = sdMul * mix(mix(0.84, 1.0, day), 1.0, sdBeachMask);
    sdShade = mix(1.0, sdShade, mix(0.1, 0.48, day));
  }
  // Map-only band bridges the gap where terrain microdetail has faded out.
  if (sdWaterCaster < 0.0 && sdKind > 13.5 && sdKind < 14.5 && sdFp >= 0.25 && sdFp < 2.20 && sdBeachMask < 1.0) {
    float resolveBand = smoothstep(0.25,0.55,sdFp) * (1.0-smoothstep(1.45,2.2,sdFp));
    // Reuse canonical terrain UV0 so that moving the render origin cannot move glint cells.
    vec2 sdWaterXZ = (vUv0 - vec2(0.5)) * vec2(${CANONICAL_PLANET_CIRCUMFERENCE.toFixed(1)}, ${(CANONICAL_PLANET_CIRCUMFERENCE/2).toFixed(1)});
    vec2 swellUV = sdWaterXZ * vec2(0.153,0.207);
    float cluster = sdNoise(swellUV);
    float phaseOffset = sdNoise(swellUV*0.57+vec2(31.8,14.4));
    float pulse = 0.5+0.5*cos(sdTime*(3.4+phaseOffset*2.3)+6.283185*phaseOffset);
    float breakup = smoothstep(0.72,0.93,cluster)*smoothstep(0.56,0.96,pulse);
    // Bright water needs a wider solar lobe to keep separated flashes readable.
    float alignment = pow(max(dot(reflect(-sdL,sdN),sdV),0.0),mix(24.0,16.0,sdSunDaylight));
    float broad = resolveBand * breakup * alignment * (1.0-sdBeachMask) * sdStrength;
    sdMoonSparkle += vec3(0.78,0.87,1.0) * broad * (1.0-sdSunDaylight) * 0.012;
    sdGlint += vec3(1.0,0.97,0.91) * broad * sdSunDaylight * 0.055;
  }
  sdShade = mix(sdShade, 1.0, sdBeachMask);` : ""}
}
#endif
`;

const WGSL_DECLARATION = `
uniform sdSunDir: vec3f;
uniform sdStrength: f32;
uniform sdTime: f32;
uniform sdSunDaylight: f32;
uniform sdWaterCaster: f32;
uniform sdShadowStrength: f32;
uniform sdMoonGroundRGB: vec3f;
uniform sdRoadDirectWeight: f32;
uniform sdRockDirectWeight: f32;
var<private> sdMul: vec3f = vec3f(1.0);
var<private> sdGrad: vec3f = vec3f(0.0);
var<private> sdShade: f32 = 1.0;
var<private> sdGlint: vec3f = vec3f(0.0);
var<private> sdMoonSparkle: vec3f = vec3f(0.0);
var<private> sdGloss: f32 = 0.04;
var<private> sdSpec: f32 = 0.04;
var<private> sdOutColor: vec3f = vec3f(0.0);
fn sdHash(p: vec2f) -> f32 {
  var p3 = fract(vec3f(p.xyx) * 0.1031);
  p3 = p3 + dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
fn sdNoise(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(sdHash(i), sdHash(i + vec2f(1.0, 0.0)), u.x), mix(sdHash(i + vec2f(0.0, 1.0)), sdHash(i + vec2f(1.0, 1.0)), u.x), u.y);
}
// Same continuous 3D metre-space noise as GLSL.
fn sdNoise3(p: vec3f) -> f32 {
  let z = floor(p.z); let f = fract(p.z); let t = f * f * (3.0 - 2.0 * f);
  let offset = vec2f(17.31, 29.77);
  return mix(sdNoise(p.xy + offset * z), sdNoise(p.xy + offset * (z + 1.0)), t);
}
fn sdCells(p: vec2f) -> vec2f {
  let i = floor(p); let f = fract(p); var d1 = 8.0; var d2 = 8.0; var id = 0.0;
  for (var y: i32 = -1; y <= 1; y++) {
    for (var x: i32 = -1; x <= 1; x++) {
      let g = vec2f(f32(x), f32(y)); let c = i + g;
      let r = g + vec2f(sdHash(c), sdHash(c + 17.31)) * 0.8 + 0.1 - f;
      let d = dot(r, r);
      if (d < d1) { d2 = d1; d1 = d; id = sdHash(c + 5.71); } else if (d < d2) { d2 = d; }
    }
  }
  return vec2f((sqrt(d2) - sqrt(d1)) * 0.5, id);
}
fn sdVis(size: f32, fp: f32) -> f32 { return smoothstep(1.5, 4.0, size / fp); }
fn sdGroove(edge: f32, width: f32, fp: f32) -> f32 { return 1.0 - smoothstep(width * 0.5, width * 0.5 + fp, edge); }
fn sdRock3D(p: vec3f, fp: f32) -> vec4f {
  let broad = sdNoise3(p * 0.28); let grain = sdNoise3(p * 1.7);
  let visible = sdVis(2.5, fp);
  let tone = (broad - 0.5) * 0.20 * visible + (grain - 0.5) * 0.12 * sdVis(0.4, fp);
  return vec4f(vec3f(1.0 + tone),
    (broad - 0.5) * 0.012 + (grain - 0.5) * 0.008);
}
fn sdBlocks(uv: vec2f, size: vec2f, joint: f32, fp: f32, toneAmp: f32) -> vec4f {
  var b = uv / size; let row = floor(b.y); b.x = b.x + 0.5 * (row - 2.0 * floor(row * 0.5));
  let cell = floor(b); let f = fract(b); let e = min(f, 1.0 - f) * size;
  let g = sdGroove(min(e.x, e.y), joint, fp) * sdVis(size.y, fp);
  let tone = (sdHash(cell + row * 7.13) - 0.5) * toneAmp * sdVis(size.x, fp);
  return vec4f(vec3f((1.0 + tone) * (1.0 - 0.38 * g)), -g * 0.015 + smoothstep(0.0, 0.05, min(e.x, e.y)) * 0.006);
}
fn sdGrass(uv: vec2f, fp: f32) -> vec4f {
  let big = sdNoise(uv * 0.35); let mid = sdNoise(uv * 1.7); let fine = sdNoise(uv * 11.0);
  let tone = (big - 0.5) * 0.22 * sdVis(3.0, fp) + (mid - 0.5) * 0.18 * sdVis(0.6, fp) + (fine - 0.5) * 0.18 * sdVis(0.07, fp);
  let dry = mix(vec3f(1.0), vec3f(1.1, 1.06, 0.8), smoothstep(0.55, 0.8, big) * 0.6 * sdVis(3.0, fp));
  return vec4f(vec3f(1.0 + tone) * dry, mid * 0.02 + fine * 0.012 * sdVis(0.07, fp));
}
fn sdPattern(kind: f32, uv: vec2f, fp: f32) -> vec4f {
  if (kind < 1.5) {
    return sdGrass(uv, fp);
  } else if (kind < 2.5 || (kind > 3.5 && kind < 4.5)) {
    let road = step(3.5, kind);
    let blotch = sdNoise(uv * 0.6); let grain = sdNoise(uv * 5.0); let c = sdCells(uv * 5.0);
    let pebble = step(0.8 - road * 0.06, c.y) * smoothstep(0.01, 0.04, c.x / 5.0) * sdVis(0.2, fp);
    let tone = (blotch - 0.5) * 0.25 * sdVis(1.6, fp) + (grain - 0.5) * 0.16 * sdVis(0.2, fp);
    return vec4f(vec3f(1.0 + tone) * mix(vec3f(1.0), vec3f(1.16, 1.13, 1.1), pebble), grain * 0.01 + pebble * 0.02);
  } else if (kind < 3.5) {
    let c = sdCells(uv * 0.30); let edge = c.x / 0.30; let grain = sdNoise(uv * 3.0);
    let crack = sdGroove(edge, 0.025, fp) * sdVis(0.6, fp);
    let tone = (c.y - 0.5) * 0.2 * sdVis(1.2, fp) + (grain - 0.5) * 0.2 * sdVis(0.3, fp);
    return vec4f(vec3f((1.0 + tone) * (1.0 - 0.20 * crack)), -crack * 0.012 + grain * 0.02 + smoothstep(0.0, 0.3, edge) * 0.03);
  } else if (kind < 5.5) {
    let s = sin((uv.x * 0.8 + uv.y * 0.6 + sdNoise(uv * 0.5) * 2.0) * 12.0) * sdVis(0.5, fp);
    return vec4f(vec3f(1.0 + 0.06 * s), 0.008 * s);
  } else if (kind < 6.5) {
    let n = sdNoise(uv * 0.8);
    return vec4f(vec3f(1.0 + (n - 0.5) * 0.06), n * 0.03);
  } else if (kind < 7.5) {
    let c = sdCells(uv * 3.0); let edge = c.x / 3.0;
    let joint = sdGroove(edge, 0.03, fp) * sdVis(0.33, fp);
    return vec4f(vec3f((1.0 + (c.y - 0.5) * 0.2 * sdVis(0.33, fp)) * (1.0 - 0.4 * joint)), -joint * 0.02 + smoothstep(0.0, 0.08, edge) * 0.015);
  } else if (kind < 8.5) {
    return sdBlocks(uv, vec2f(0.44, 0.16), 0.03, fp, 0.24);
  } else if (kind < 9.5) {
    let n = sdNoise(uv * 0.9); let fine = sdHash(floor(uv * 25.0));
    return vec4f(vec3f(1.0 + (n - 0.5) * 0.12 * sdVis(1.0, fp) + (fine - 0.5) * 0.06 * sdVis(0.04, fp)), sdNoise(uv * 4.0) * 0.004);
  } else if (kind < 10.5) {
    let rows = uv.y / 0.22; let row = floor(rows); let e = min(fract(rows), 1.0 - fract(rows)) * 0.22;
    let seam = sdGroove(e, 0.02, fp) * sdVis(0.22, fp);
    let grain = sdNoise(vec2f(uv.x * 0.7, uv.y * 22.0));
    let tone = (sdHash(vec2f(row, 3.7)) - 0.5) * 0.2 * sdVis(0.22, fp) + (grain - 0.5) * 0.18 * sdVis(0.05, fp);
    return vec4f(vec3f((1.0 + tone) * (1.0 - 0.45 * seam)), -seam * 0.01 + grain * 0.003);
  } else if (kind < 11.5) {
    let rows = uv.y / 0.28; let row = floor(rows); let fy = fract(rows);
    let cols = uv.x / 0.32 + 0.5 * (row - 2.0 * floor(row * 0.5)); let fx = fract(cols);
    let vis = sdVis(0.28, fp);
    let seam = sdGroove(min(fx, 1.0 - fx) * 0.32, 0.02, fp) * vis;
    let tone = (sdHash(vec2f(floor(cols), row)) - 0.5) * 0.2 * vis;
    return vec4f(vec3f((1.0 + tone) * (1.0 - 0.3 * seam) * mix(1.0, 0.86 + 0.14 * fy, vis)), ((1.0 - fy) * 0.03 - seam * 0.01) * vis);
  } else if (kind < 12.5) {
    let n = sdNoise(uv * 4.0); let m = sdNoise(uv * 1.1);
    return vec4f(vec3f(1.0 + (n - 0.5) * 0.3 * sdVis(0.25, fp) + (m - 0.5) * 0.15), n * 0.04);
  } else if (kind < 13.5) {
    let stones = sdBlocks(uv, vec2f(0.7, 0.32), 0.035, fp, 0.28);
    let grain = sdNoise(uv * 6.0);
    return vec4f(stones.rgb * (1.0 + (grain - 0.5) * 0.1 * sdVis(0.15, fp)), stones.a + grain * 0.004);
  } else if (kind < 14.5) {
    let t = uniform.sdTime;${waterWavelets(true)}
    return vec4f(vec3f(1.0 + mottling), w * 0.018);
  } else if (kind < 15.5) {
    let dune = sin((dot(uv, vec2f(0.6, 0.8)) + sdNoise(uv * 0.04) * 14.0) * 0.35);
    let ripple = sin((dot(uv, vec2f(0.8, 0.6)) + sdNoise(uv * 0.7)) * 9.0) * sdVis(0.35, fp);
    return vec4f(vec3f(1.0 + dune * 0.08 + ripple * 0.04), dune * 0.3 + ripple * 0.008);
  } else if (kind < 16.5) {
    let c = sdCells(uv * 0.8); let edge = c.x / 0.8;
    let crackArea = smoothstep(0.52, 0.7, sdNoise(uv * 0.12)); let crack = sdGroove(edge, 0.03, fp) * sdVis(1.2, fp) * crackArea;
    let tone = (c.y - 0.5) * 0.16 * sdVis(0.6, fp) * crackArea + (sdNoise(uv * 4.0) - 0.5) * 0.1;
    return vec4f(vec3f((1.0 + tone) * (1.0 - 0.3 * crack)), smoothstep(0.0, 0.12, edge) * 0.012 * crack - crack * 0.012);
  } else if (kind < 17.5) {
    let blotch = sdNoise(uv * 0.5); let lumps = sdNoise(uv * 3.0);
    let wet = smoothstep(0.58, 0.68, blotch);
    return vec4f(vec3f((1.0 + (lumps - 0.5) * 0.18 * sdVis(0.3, fp)) * (1.0 - 0.22 * wet)), lumps * 0.025 * (1.0 - wet));
  } else if (kind < 18.5) {
    let n = sdNoise(uv * 0.5); let c = sdCells(uv * 6.0);
    let leaf = step(0.45, c.y) * smoothstep(0.0, 0.02, c.x / 6.0) * sdVis(0.16, fp);
    let litter = mix(vec3f(1.3, 1.0, 0.72), vec3f(1.15, 0.85, 0.6), step(0.75, c.y));
    let needles = (sdNoise(uv * vec2f(14.0, 3.0)) - 0.5) * 0.2 * sdVis(0.06, fp);
    return vec4f(mix(vec3f(1.0 + (n - 0.5) * 0.25 + needles), litter, leaf * 0.85), n * 0.03 + leaf * 0.01);
  } else if (kind < 19.5) {
    let grass = sdGrass(uv, fp);
    let c = sdCells(uv * 5.0);
    let bloom = step(0.9, c.y) * smoothstep(0.03, 0.06, c.x / 5.0) * sdVis(0.12, fp);
    let petal = select(select(vec3f(1.8, 0.9, 2.2), vec3f(2.3, 1.9, 0.6), c.y > 0.933), vec3f(2.3, 2.2, 2.0), c.y > 0.966);
    return vec4f(mix(grass.rgb, petal, bloom), grass.a + bloom * 0.02);
  } else if (kind < 20.5) {
    let streak = sdNoise(vec2f(uv.x * 30.0, uv.y * 2.0));
    return vec4f(vec3f(1.0 + (streak - 0.5) * 0.12 * sdVis(0.05, fp)), streak * 0.001);
  }
  if (kind > 21.5 && kind < 22.5) {
    // Matte cloth: broad uneven dye and fine fabric grain, no masonry joints.
    let dye = (sdNoise(uv * 2.7) - 0.5) * sdVis(0.36, fp);
    let clothGrain = (sdNoise(uv * vec2f(24.0, 18.0)) - 0.5) * sdVis(0.045, fp);
    return vec4f(vec3f(1.0 + dye * 0.18 + clothGrain * 0.16), clothGrain * 0.0015);
  }
  return vec4f(1.0, 1.0, 1.0, 0.0);
}
fn sdKindLit(c: vec3f, ny: f32, tag: f32) -> f32 {
  if (abs(tag * 255.0 - ${WORLD_SURFACE.wood}.0) < 0.5) { return 10.0; }
  if (abs(tag * 255.0 - ${WORLD_SURFACE.doorWood}.0) < 0.5) { return 10.0; }
  if ((abs(tag * 255.0 - ${WORLD_SURFACE.plaster}.0) < 0.5 || abs(tag * 255.0 - ${WORLD_SURFACE.interiorPlaster}.0) < 0.5)) { return 9.0; }
  if (abs(tag * 255.0 - ${WORLD_SURFACE.stone}.0) < 0.5) { return 13.0; }
  if (abs(tag * 255.0 - ${WORLD_SURFACE.cloth}.0) < 0.5) { return 22.0; }
  let lum = dot(c, vec3f(0.3, 0.59, 0.11)); let sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  let green = c.g > c.r * 1.06 && c.g > c.b * 1.12;
  let red = c.r > c.g * 1.6 && c.r > c.b * 1.6 && sat > 0.2;
  let brown = c.r >= c.g && c.g >= c.b && sat > 0.08 && !red;
  let metal = sat < 0.06 && lum < 0.3;
  if (lum < 0.16) { return select(0.0, 21.0, c.b >= c.r); }
  if (ny > 0.975) {
    if (c.b > c.r * 1.35 && c.b > c.g * 1.04 && lum > 0.25) { return 14.0; }
    if (green) { return 1.0; }
    if (metal) { return 11.0; }
    if (sat < 0.07 && lum > 0.3) { return 7.0; }
    if (c.r > c.g * 1.3 && sat > 0.12) { return 11.0; }
    if (brown || red) { return 2.0; }
    return 0.0;
  }
  if (ny > 0.2) { return select(11.0, 12.0, green); }
  if (metal) { return 20.0; }
  if (green) { return 12.0; }
  if (red) { return 8.0; }
  if (brown && lum < 0.5) { return 10.0; }
  if (sat < 0.08 && lum > 0.62) { return 9.0; }
  if (sat < 0.1 && lum > 0.3) { return 13.0; }
  return select(0.0, 9.0, lum > 0.55);
}
fn sdKindTerrain(c: vec3f, road: f32, ny: f32) -> f32 {
  if (road > 0.5) { return 4.0; }
  let lum = dot(c, vec3f(0.3, 0.59, 0.11)); let sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  if (c.b > c.r * 1.35 && c.b > c.g * 1.04) { return 14.0; }
  if (lum > 0.75 && sat < 0.14) { return 6.0; }
  if (ny < 0.6 || sat < 0.07) { return 3.0; }
  if (c.g >= c.r) { return select(select(1.0, 19.0, c.g > c.r * 1.15 && lum > 0.5), 18.0, c.g > c.r * 1.4); }
  if (sat < 0.17) { return 3.0; }
  if (lum > 0.62 && c.r < c.b * 1.6) { return 5.0; }
  if (sat > 0.29 && c.r > c.b * 1.85) { return 15.0; }
  if (c.g > c.r * 0.84) { return 16.0; }
  if (lum < 0.38) { return 17.0; }
  return 2.0;
}
`;

const wgslMainStart = (mode: SurfaceDetailMode,partitionRelief=false) => `
#ifdef FORWARD_PASS
{
  let sdP = vPositionW * ${M};
  let sdDx = dpdx(sdP); let sdDy = dpdy(sdP);
  let sdFp = max(length(sdDx), length(sdDy));
  ${mode === "lit" ? "sdMetalFootprint = sdFp;" : ""}
  var sdN = cross(sdDx, sdDy); sdN = sdN / max(length(sdN), 1e-12);
  ${mode === "terrain" ? "if (sdN.y < 0.0) { sdN = -sdN; }" : ""}
  let sdNy = abs(sdN.y);
  ${mode === "terrain" ? `
  if (uniform.stairSkirtOrigin.w > 0.5 && sdNy < ${STAIR_SKIRT_VERTICAL_NORMAL_Y} && sdP.y < uniform.stairSkirtOrigin.y - ${STAIR_SKIRT_GROUND_GAP_M}) {
    let stairDelta = sdP.xz - uniform.stairSkirtOrigin.xz;
    let stairLocal = vec2f(dot(uniform.stairSkirtInverse.xy, stairDelta), dot(uniform.stairSkirtInverse.zw, stairDelta));
    if (stairLocal.x > uniform.stairSkirtBounds.x && stairLocal.x < uniform.stairSkirtBounds.y && stairLocal.y > uniform.stairSkirtBounds.z && stairLocal.y < uniform.stairSkirtBounds.w) { discard; }
  }` : ""}
  var sdT = vec2f(-sdN.z, sdN.x); sdT = sdT / max(length(sdT), 1e-6);
  let sdWallV = select(sdP.y, sdP.y / max(length(sdN.xz), 0.2), sdNy > 0.2);
  // Physical rock pattern uses continuous 3D position; other terrain retains
  // stable XZ mapping, buildings/props retain their previous wall projection.
  let sdWallUv = vec2f(dot(sdP.xz, sdT), sdWallV);
  ${mode === "terrain" ? "let sdUv = sdP.xz;" : `let sdUv = select(select(sdWallUv, sdWallUv.yx, sdNy < 0.2 && abs(vVertexColor.a * 255.0 - ${WORLD_SURFACE.doorWood}.0) < 0.5), sdP.xz, sdNy > 0.975);`}
  let sdC = pow(max(vVertexColor.rgb, vec3f(0.0)), vec3f(1.0 / 2.2));
  let sdKind = ${mode === "terrain" ? "sdKindTerrain(sdC, smoothstep(0.68, 0.84, vVertexColor.a), sdNy)" : "sdKindLit(sdC, sdNy, vVertexColor.a)"};
  var sdPat = vec4f(1.0, 1.0, 1.0, 0.0);
  if (sdFp < 0.45 && sdKind > 0.5 && uniform.sdStrength > 0.0) {
    ${mode === "terrain"
      ? "if (sdKind > 2.5 && sdKind < 3.5) { sdPat = sdRock3D(sdP, sdFp); } else { sdPat = sdPattern(sdKind, sdUv, sdFp); }"
       : partitionRelief ? `sdPat = sdPattern(sdKind, sdUv, sdFp); if ((abs(vVertexColor.a * 255.0 - ${WORLD_SURFACE.plaster}.0) < 0.5 || abs(vVertexColor.a * 255.0 - ${WORLD_SURFACE.interiorPlaster}.0) < 0.5)) {
        let sdPartition = uniform.sdPartitionRelief > 0.5 && sdNy < ${PARTITION_PLASTER_NORMAL_Y} && all(abs(sdC * 255.0 - vec3f(${PARTITION_PLASTER_RGB.map(v=>v.toFixed(1)).join(", ")})) < vec3f(0.5));
        sdPat = vec4f(vec3f(1.0) + (sdPat.rgb - vec3f(1.0)) * select(1.65, 2.05, sdPartition), sdPat.a * select(1.5, 1.9, sdPartition));
      }`: `sdPat = sdPattern(sdKind, sdUv, sdFp); if ((abs(vVertexColor.a * 255.0 - ${WORLD_SURFACE.plaster}.0) < 0.5 || abs(vVertexColor.a * 255.0 - ${WORLD_SURFACE.interiorPlaster}.0) < 0.5)) { sdPat = vec4f(vec3f(1.0) + (sdPat.rgb - vec3f(1.0)) * 1.65, sdPat.a * 1.5); }`}
  }
  let sdBeachMask = ${mode === "terrain" ? "smoothstep(0.015, 0.20, vVertexColor.a) * (1.0 - smoothstep(0.56, 0.66, vVertexColor.a))" : "0.0"};
  let sdFade = (1.0 - smoothstep(0.2, 0.45, sdFp)) * uniform.sdStrength;
  if (sdBeachMask > 0.0 && sdFade > 0.0) {
    let bed = sdPattern(5.0, sdUv, sdFp);
    sdPat = mix(sdPat, vec4f(mix(vec3f(1.0), bed.rgb, 0.28), bed.a * 0.16), sdBeachMask);
  }
  sdMul = mix(vec3f(1.0), sdPat.rgb, sdFade);
  let sdH = sdPat.a * sdFade;
  let sdDhx = dpdx(sdH); let sdDhy = dpdy(sdH);
  let sdR1 = cross(sdDy, sdN); let sdR2 = cross(sdN, sdDx); let sdDet = dot(sdDx, sdR1);
  sdGrad = sign(sdDet) * (sdDhx * sdR1 + sdDhy * sdR2) / max(abs(sdDet), 1e-10);
  let sdGl = length(sdGrad); if (sdGl > 1.2) { sdGrad = sdGrad * (1.2 / sdGl); }
  var sdG = 0.04; var sdS = 0.04;
  if (sdKind > 13.5 && sdKind < 14.5) { sdG = 0.88; sdS = 0.35; }
  else if (sdKind > 19.5 && sdKind < 20.5) { sdG = 0.72; sdS = 0.55; }
  else if (sdKind > 20.5 && sdKind < 21.5) { sdG = 0.92; sdS = 0.45; }
  else if (sdKind > 10.5 && sdKind < 11.5) { sdG = 0.2; sdS = 0.06; }${mode === "lit" ? `
  else if (sdKind > 22.5 && sdKind < 23.5) { sdG = 0.13; sdS = 0.045; }
  else if (sdKind > 23.5 && sdKind < 24.5) { sdG = 0.055; sdS = 0.04; }
  else if (sdKind > 24.5 && sdKind < 25.5) { sdG = 0.025; sdS = 0.035; }
  else if (sdKind > 25.5 && sdKind < 26.5) { sdG = 0.065; sdS = 0.04; }
  else if (sdKind > 26.5 && sdKind < 27.5) { sdG = 0.12; sdS = 0.045; }` : ""}
  sdGloss = mix(0.04, sdG, sdFade); sdSpec = mix(0.04, sdS, sdFade);
  ${mode === "terrain" ? `
  let sdL = normalize(uniform.sdSunDir);
  let sdNb = normalize(sdN - sdGrad);
  let sdDay = smoothstep(-0.05, 0.25, sdL.y);
  let sdCliffFacets = (1.0 - smoothstep(0.25, 0.65, sdNy)) *
    (1.0 - step(0.5, abs(sdKind - 3.0)));
  let sdFacetGain = mix(0.55, 0.32, sdCliffFacets);
  let sdNormalLight = select(1.0, uniform.sdRoadDirectWeight, sdKind == 4.0);
  let sdGroundRock = select(0.0, smoothstep(0.70, 0.90, sdNy), sdKind == 3.0 && uniform.sdRockDirectWeight >= 0.0);
  var sdNormalDelta = (dot(sdNb, sdL) - dot(sdN, sdL)) * sdNormalLight;
  if (sdGroundRock > 0.0) {
    let sdRockN = normalize(sdN - sdGrad * 10.0);
    sdNormalDelta = mix(sdNormalDelta,
      (dot(sdRockN, sdL) - dot(sdN, sdL)) * uniform.sdRockDirectWeight, sdGroundRock);
  }
  sdShade = clamp(1.0 + (sdFacetGain * (dot(sdN, sdL) - sdL.y) +
    1.3 * sdNormalDelta) * sdDay, 0.55, 1.45);
  let sdV = normalize(uniform.view_position - vPositionW);
  let sdSpecDot = max(dot(reflect(-sdL, sdNb), sdV), 0.0);
  let sdSnow = step(5.5, sdKind) * step(sdKind, 6.5);
  let sdGlintAmt = step(16.5, sdKind) * step(sdKind, 17.5) * smoothstep(0.58, 0.68, sdNoise(sdUv * 0.5)) * pow(sdSpecDot, 60.0) * 0.6
    + sdSnow * (pow(sdSpecDot, 20.0) * 0.18 + step(0.996, sdHash(floor(sdUv * 25.0))) * 0.5);
  sdGlint = vec3f(1.0, 0.96, 0.88) * sdGlintAmt * sdDay * sdFade;
  if (sdKind > 13.5 && sdKind < 14.5 && sdFade > 0.0 && sdBeachMask < 1.0) {
    let sdWaterFade = sdFade * (1.0 - sdBeachMask);
    let waterCaster = select(uniform.sdWaterCaster, 1.0, uniform.sdWaterCaster < 0.0);
    // Use the actual day/night blend, not the light elevation: the moon is also above the horizon.
    let day = uniform.sdSunDaylight;
    let mirror = max(dot(reflect(-sdL, sdN), sdV), 0.0);
    // Crest positions stay in world space; local phases control brief flashes.
    // Reuse canonical terrain UV0 so that moving the render origin cannot move glint cells.
    let sdWaterXZ = (input.vUv0 - vec2f(0.5)) * vec2f(${CANONICAL_PLANET_CIRCUMFERENCE.toFixed(1)}, ${(CANONICAL_PLANET_CIRCUMFERENCE/2).toFixed(1)});
    let crestUv = sdWaterXZ * vec2f(2.4, 3.4);
    let crest = sdNoise(crestUv);
    let offset = sdNoise(crestUv * 0.54 + vec2f(31.8, 14.4));
    let blink = 0.5 + 0.5 * cos(uniform.sdTime * (2.8 + 2.9 * offset) + 6.283185 * offset);
    let flash = smoothstep(0.70, 0.91, crest) * smoothstep(0.44, 0.95, blink) * sdVis(0.56, sdFp);
    let facet = smoothstep(0.83, 0.995, mirror);
    let pin = flash * facet;
    let facing = pow(mirror, 24.0);
    let daylightGlint = pow(mirror, 18.0) * 0.004 + pow(mirror, 46.0) * flash * 0.40;
    // Glint envelopes use the stable surface normal and canonical wave phase.
    // Keep the camera-local legacy micro-ripple shading out of the flash gate.
    // Treat almost-white glints as reflected light, not blue-tinted water pigment.
    sdMoonSparkle = vec3f(0.78, 0.87, 1.0) * (pin * pin * 0.46) * facing * (1.0 - day) * sdWaterFade * waterCaster;
    sdGlint = vec3f(1.0, 0.97, 0.91) * daylightGlint * day * sdWaterFade * waterCaster;
    sdMul = sdMul * mix(mix(0.84, 1.0, day), 1.0, sdBeachMask);
    sdShade = mix(1.0, sdShade, mix(0.1, 0.48, day));
  }
  // Map-only band bridges the gap where terrain microdetail has faded out.
  if (uniform.sdWaterCaster < 0.0 && sdKind > 13.5 && sdKind < 14.5 && sdFp >= 0.25 && sdFp < 2.20 && sdBeachMask < 1.0) {
    let resolveBand = smoothstep(0.25,0.55,sdFp) * (1.0-smoothstep(1.45,2.2,sdFp));
    // Reuse canonical terrain UV0 so that moving the render origin cannot move glint cells.
    let sdWaterXZ = (input.vUv0 - vec2f(0.5)) * vec2f(${CANONICAL_PLANET_CIRCUMFERENCE.toFixed(1)}, ${(CANONICAL_PLANET_CIRCUMFERENCE/2).toFixed(1)});
    let swellUV = sdWaterXZ * vec2f(0.153,0.207);
    let cluster = sdNoise(swellUV);
    let phaseOffset = sdNoise(swellUV*0.57+vec2f(31.8,14.4));
    let pulse = 0.5+0.5*cos(uniform.sdTime*(3.4+phaseOffset*2.3)+6.283185*phaseOffset);
    let breakup = smoothstep(0.72,0.93,cluster)*smoothstep(0.56,0.96,pulse);
    // Bright water needs a wider solar lobe to keep separated flashes readable.
    let alignment = pow(max(dot(reflect(-sdL,sdN),sdV),0.0),mix(24.0,16.0,uniform.sdSunDaylight));
    let broad = resolveBand * breakup * alignment * (1.0-sdBeachMask) * uniform.sdStrength;
    sdMoonSparkle += vec3f(0.78,0.87,1.0) * broad * (1.0-uniform.sdSunDaylight) * 0.012;
    sdGlint += vec3f(1.0,0.97,0.91) * broad * uniform.sdSunDaylight * 0.055;
  }
  sdShade = mix(sdShade, 1.0, sdBeachMask);` : ""}
}
#endif
`;

// Keep the terrain shader (including #550 rock normals) byte-for-byte
// unchanged. Only the existing lit opaque material admits indoor tags.
const GLSL_INDOOR_PATTERN=`
  // Distinct native indoor finishes. Grout is recessed, never raised.
  if (kind > 22.5 && kind < 23.5) {
    vec2 c = sdCells(uv * 1.6); float edge = c.x / 1.6;
    float joint = sdGroove(edge, 0.035, fp) * sdVis(0.62, fp);
    float grain = (sdNoise(uv * 11.0) - 0.5) * sdVis(0.09, fp);
    float tone = (c.y - 0.5) * 0.26 * sdVis(0.62, fp);
    return vec4(vec3(1.0 + tone + grain * 0.12) * (1.0 - 0.32 * joint), -joint * 0.017 + grain * 0.004);
  } else if (kind > 23.5 && kind < 24.5) {
    float n = (sdNoise(uv * 1.2) - 0.5) * sdVis(0.83, fp);
    float grain = (sdNoise(uv * 8.0) - 0.5) * sdVis(0.12, fp);
    return vec4(vec3(1.0 + n * 0.22 + grain * 0.11), n * 0.007 + grain * 0.003);
  } else if (kind > 24.5 && kind < 25.5) {
    float n = (sdNoise(uv * 1.4) - 0.5) * sdVis(0.71, fp);
    float grain = (sdNoise(uv * 20.0) - 0.5) * sdVis(0.05, fp);
    return vec4(vec3(1.0 + n * 0.16 + grain * 0.08), n * 0.002 + grain * 0.001);
  } else if (kind > 25.5 && kind < 26.5) {
    float row = floor(uv.y / 0.48);
    float edge = min(fract(uv.y / 0.48), 1.0 - fract(uv.y / 0.48)) * 0.48;
    float seam = sdGroove(edge, 0.034, fp) * sdVis(0.48, fp);
    float grain = (sdNoise(vec2(uv.x * 0.7, uv.y * 18.0)) - 0.5) * sdVis(0.055, fp);
    float tone = (sdHash(vec2(row, 7.3)) - 0.5) * 0.18 * sdVis(0.48, fp);
    return vec4(vec3((1.0 + tone + grain * 0.14) * (1.0 - 0.34 * seam)), -seam * 0.009 + grain * 0.003);
  } else if (kind > 26.5 && kind < 27.5) {
    float row = floor(uv.y / 0.24);
    vec2 plank = vec2(uv.x / 1.65 + sdHash(vec2(row, 2.1)), uv.y / 0.24);
    vec2 e = min(fract(plank), 1.0 - fract(plank)) * vec2(1.65, 0.24);
    float seam = sdGroove(min(e.x,e.y), 0.018, fp) * sdVis(0.24, fp);
    float grain = (sdNoise(vec2(uv.x * 0.8, uv.y * 22.0)) - 0.5) * sdVis(0.045, fp);
    float tone = (sdHash(floor(plank)) - 0.5) * 0.20 * sdVis(0.24, fp);
    return vec4(vec3((1.0 + tone + grain * 0.16) * (1.0 - 0.34 * seam)), -seam * 0.008 + grain * 0.003);
  }
`;
const WGSL_INDOOR_PATTERN=`
  // Distinct native indoor finishes. Grout is recessed, never raised.
  if (kind > 22.5 && kind < 23.5) {
    let c = sdCells(uv * 1.6); let edge = c.x / 1.6;
    let joint = sdGroove(edge, 0.035, fp) * sdVis(0.62, fp);
    let grain = (sdNoise(uv * 11.0) - 0.5) * sdVis(0.09, fp);
    let tone = (c.y - 0.5) * 0.26 * sdVis(0.62, fp);
    return vec4f(vec3f(1.0 + tone + grain * 0.12) * (1.0 - 0.32 * joint), -joint * 0.017 + grain * 0.004);
  } else if (kind > 23.5 && kind < 24.5) {
    let n = (sdNoise(uv * 1.2) - 0.5) * sdVis(0.83, fp);
    let grain = (sdNoise(uv * 8.0) - 0.5) * sdVis(0.12, fp);
    return vec4f(vec3f(1.0 + n * 0.22 + grain * 0.11), n * 0.007 + grain * 0.003);
  } else if (kind > 24.5 && kind < 25.5) {
    let n = (sdNoise(uv * 1.4) - 0.5) * sdVis(0.71, fp);
    let grain = (sdNoise(uv * 20.0) - 0.5) * sdVis(0.05, fp);
    return vec4f(vec3f(1.0 + n * 0.16 + grain * 0.08), n * 0.002 + grain * 0.001);
  } else if (kind > 25.5 && kind < 26.5) {
    let row = floor(uv.y / 0.48);
    let edge = min(fract(uv.y / 0.48), 1.0 - fract(uv.y / 0.48)) * 0.48;
    let seam = sdGroove(edge, 0.034, fp) * sdVis(0.48, fp);
    let grain = (sdNoise(vec2f(uv.x * 0.7, uv.y * 18.0)) - 0.5) * sdVis(0.055, fp);
    let tone = (sdHash(vec2f(row, 7.3)) - 0.5) * 0.18 * sdVis(0.48, fp);
    return vec4f(vec3f((1.0 + tone + grain * 0.14) * (1.0 - 0.34 * seam)), -seam * 0.009 + grain * 0.003);
  } else if (kind > 26.5 && kind < 27.5) {
    let row = floor(uv.y / 0.24);
    let plank = vec2f(uv.x / 1.65 + sdHash(vec2f(row, 2.1)), uv.y / 0.24);
    let e = min(fract(plank), 1.0 - fract(plank)) * vec2f(1.65, 0.24);
    let seam = sdGroove(min(e.x,e.y), 0.018, fp) * sdVis(0.24, fp);
    let grain = (sdNoise(vec2f(uv.x * 0.8, uv.y * 22.0)) - 0.5) * sdVis(0.045, fp);
    let tone = (sdHash(floor(plank)) - 0.5) * 0.20 * sdVis(0.24, fp);
    return vec4f(vec3f((1.0 + tone + grain * 0.16) * (1.0 - 0.34 * seam)), -seam * 0.008 + grain * 0.003);
  }
`;
const GLSL_INDOOR_TAGS=`
  if (abs(tag * 255.0 - ${WORLD_SURFACE.interiorMasonry}.0) < 0.5) return 13.0;
  if (abs(tag * 255.0 - ${WORLD_SURFACE.flagstone}.0) < 0.5) return 23.0;
  if (abs(tag * 255.0 - ${WORLD_SURFACE.ceilingStone}.0) < 0.5) return 24.0;
  if (abs(tag * 255.0 - ${WORLD_SURFACE.ceilingPlaster}.0) < 0.5) return 25.0;
  if (abs(tag * 255.0 - ${WORLD_SURFACE.ceilingWood}.0) < 0.5) return 26.0;
  if (abs(tag * 255.0 - ${WORLD_SURFACE.floorPlank}.0) < 0.5) return 27.0;
`;
const WGSL_INDOOR_TAGS=`
  if (abs(tag * 255.0 - ${WORLD_SURFACE.interiorMasonry}.0) < 0.5) { return 13.0; }
  if (abs(tag * 255.0 - ${WORLD_SURFACE.flagstone}.0) < 0.5) { return 23.0; }
  if (abs(tag * 255.0 - ${WORLD_SURFACE.ceilingStone}.0) < 0.5) { return 24.0; }
  if (abs(tag * 255.0 - ${WORLD_SURFACE.ceilingPlaster}.0) < 0.5) { return 25.0; }
  if (abs(tag * 255.0 - ${WORLD_SURFACE.ceilingWood}.0) < 0.5) { return 26.0; }
  if (abs(tag * 255.0 - ${WORLD_SURFACE.floorPlank}.0) < 0.5) { return 27.0; }
`;
const GLSL_LIT_DECLARATION=GLSL_DECLARATION
 .replace("  return vec4(1.0, 1.0, 1.0, 0.0);\n}\nfloat sdKindLit", GLSL_INDOOR_PATTERN+"  return vec4(1.0, 1.0, 1.0, 0.0);\n}\nfloat sdKindLit")
 .replace("  float lum = dot(c, vec3(0.3, 0.59, 0.11));",GLSL_INDOOR_TAGS+"  float lum = dot(c, vec3(0.3, 0.59, 0.11));");
const WGSL_LIT_DECLARATION=WGSL_DECLARATION
 .replace("  return vec4f(1.0, 1.0, 1.0, 0.0);\n}\nfn sdKindLit", WGSL_INDOOR_PATTERN+"  return vec4f(1.0, 1.0, 1.0, 0.0);\n}\nfn sdKindLit")
 .replace("  let lum = dot(c, vec3f(0.3, 0.59, 0.11));",WGSL_INDOOR_TAGS+"  let lum = dot(c, vec3f(0.3, 0.59, 0.11));");

/** Shader pieces for one material; installLodCoverage composes them with its own coverage code. */
export function surfaceDetailChunks(mode: SurfaceDetailMode,residencePartition=false) {
  const partition=mode==="lit"&&residencePartition;
  return {
    glslDeclaration: (mode==="lit"?GLSL_LIT_DECLARATION:GLSL_DECLARATION) + (mode==="terrain"?"uniform vec4 stairSkirtOrigin; uniform vec4 stairSkirtInverse; uniform vec4 stairSkirtBounds;":"")+(partition?"uniform float sdPartitionRelief;":""),
    glslMainStart: glslMainStart(mode,partition),
    wgslDeclaration: (mode==="lit"?WGSL_LIT_DECLARATION:WGSL_DECLARATION) + (mode==="terrain"?"uniform stairSkirtOrigin: vec4f; uniform stairSkirtInverse: vec4f; uniform stairSkirtBounds: vec4f;":"")+(partition?"uniform sdPartitionRelief: f32;":""),
    wgslMainStart: wgslMainStart(mode,partition),
  };
}

/** Lit material: detail tints the albedo and bends the normal so the real lights see the relief. */
export const LIT_DIFFUSE_GLSL = `
uniform vec3 material_diffuse;
void getAlbedo() {
  dAlbedo = material_diffuse.rgb;
  #ifdef STD_DIFFUSE_VERTEX
    dAlbedo *= saturate(vVertexColor.rgb);
  #endif
  dAlbedo *= sdMul;
}
`;
export const LIT_DIFFUSE_WGSL = `
uniform material_diffuse: vec3f;
fn getAlbedo() {
  dAlbedo = uniform.material_diffuse.rgb;
  #ifdef STD_DIFFUSE_VERTEX
    dAlbedo = dAlbedo * saturate(vVertexColor.rgb);
  #endif
  dAlbedo = dAlbedo * sdMul;
}
`;
export const LIT_NORMAL_GLSL = `
void getNormal() { dNormalW = normalize(dVertexNormalW - sdGrad); }
`;
export const LIT_NORMAL_WGSL = `
fn getNormal() { dNormalW = normalize(dVertexNormalW - sdGrad); }
`;
/** Per-pixel shine: water, metal and window glass get glossy highlights from the sun and lamps. */
export const LIT_GLOSS_GLSL = `
void getGlossiness() { dGlossiness = sdGloss + 0.0000001; }
`;
export const LIT_GLOSS_WGSL = `
fn getGlossiness() { dGlossiness = sdGloss + 0.0000001; }
`;
export const LIT_SPECULAR_GLSL = `
void getSpecularity() { dSpecularity = vec3(sdSpec); }
`;
export const LIT_SPECULAR_WGSL = `
fn getSpecularity() { dSpecularity = vec3f(sdSpec); }
`;

/**
 * Terrain keeps its emissive colour but is rendered as a shadow catcher: PlayCanvas then writes only the
 * sun's shadow factor, so the colour is saved just before that (debugOutputPS) and multiplied back after
 * it (outlineOutputPS). Shadows darken the ground by up to sdShadowStrength.
 */
export const TERRAIN_SAVE_COLOR_GLSL = `sdOutColor = gl_FragColor.rgb;`;
export const TERRAIN_SAVE_COLOR_WGSL = `sdOutColor = output.color.rgb;`;
export const TERRAIN_APPLY_SHADOW_GLSL = `
#ifdef LIT_SHADOW_CATCHER
  float groundVisibility = clamp(gl_FragColor.r, 0.0, 1.0);
  gl_FragColor.rgb = sdOutColor * (vec3(mix(1.0, groundVisibility, sdShadowStrength)) + sdMoonGroundRGB * groundVisibility);
#endif
`;
export const TERRAIN_APPLY_SHADOW_WGSL = `
#ifdef LIT_SHADOW_CATCHER
  let groundVisibility = clamp(output.color.r, 0.0, 1.0);
  output.color = vec4f(sdOutColor * (vec3f(mix(1.0, groundVisibility, uniform.sdShadowStrength)) + uniform.sdMoonGroundRGB * groundVisibility), output.color.a);
#endif
`;
