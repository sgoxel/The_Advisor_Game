import type * as pc from "playcanvas";
import { metresToSource } from "./physical-scale.ts";
import { MIN_HALF_HEIGHT } from "./handoff.ts";

/** Render-only breeze: weights and phase live in one immutable UINT8x4 stream. */
export const NATURE_WIND_MAX_M = .10;
export const NATURE_WIND_PERIOD_S = 12;
const OMEGA = 2*Math.PI/NATURE_WIND_PERIOD_S;
const shaderScale = metresToSource(NATURE_WIND_MAX_M);

export function natureWindWeight(y: number, base: number, height: number, amplitudeM: number) {
  const t=Math.max(0,Math.min(1,(y-base)/Math.max(.001,height)));
  return Math.max(0,Math.min(255,Math.round(255*t*t*amplitudeM/NATURE_WIND_MAX_M)));
}
export function natureWindPhase(variant: number) { return (variant >>> 16) & 255; }
export function natureWindStrength(halfHeight: number) {
  if (!Number.isFinite(halfHeight)) return 0;
  const t=Math.max(0,Math.min(1,(halfHeight-MIN_HALF_HEIGHT)/MIN_HALF_HEIGHT));
  return 1-t*t*(3-2*t);
}

/** Only our rigid, ordinary nature meshes use this variant. Model, depth and
 * shadow passes all use the same getPosition, so the same leaf bends in each. */
const transformGLSL = `
attribute vec4 vertex_wind;
uniform vec2 natureWind;
vec4 getPosition() {
  dModelMatrix = getModelMatrix();
  vec3 localPos = getLocalPosition(vertex_position.xyz);
  float phase = natureWind.x * ${OMEGA} + vertex_wind.y * 6.283185307179586;
  float gain = natureWind.y * vertex_wind.x * ${shaderScale};
  localPos.xz += vec2(sin(phase), 0.48 * cos(phase * 2.0)) * gain;
  vec4 posW = dModelMatrix * vec4(localPos, 1.0);
  dPositionW = posW.xyz;
  return matrix_viewProjection * posW;
}
vec3 getWorldPosition() { return dPositionW; }`;

/** Full-scene WebGPU allocation and draw verification is still pending.
 * Keep that backend on the existing static material, with no wind GPU stream. */
export function createNatureWindMaterial(world: pc.StandardMaterial, runtime: typeof pc, deviceType: string) {
  if(deviceType!=="webgl2")return undefined;
  const material=world.clone();
  material.name="Nearest-detail nature breeze";
  material.setAttribute("vertex_wind",runtime.SEMANTIC_ATTR10);
  material.getShaderChunks(runtime.SHADERLANGUAGE_GLSL).set("transformVS",transformGLSL);
  material.setParameter("natureWind",new Float32Array(2));
  material.update();
  return material;
}

export function uploadNatureWind(mesh: pc.Mesh, wind: Uint8Array, runtime: typeof pc) {
  mesh.setVertexStream(runtime.SEMANTIC_ATTR10,wind,4,undefined,runtime.TYPE_UINT8,true);
}

export function padNatureWindBounds(mesh: pc.Mesh) {
  // Maximum longitudinal excursion plus slack for diagonal excursion.
  mesh.aabb.halfExtents.x+=shaderScale;
  mesh.aabb.halfExtents.z+=shaderScale;
}
