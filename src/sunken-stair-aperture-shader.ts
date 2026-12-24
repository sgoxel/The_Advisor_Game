import {CANONICAL_METRES_PER_SOURCE_UNIT} from "./planet.ts";
const scale=CANONICAL_METRES_PER_SOURCE_UNIT.toFixed(6);
/** Appended only to the depth-disabled coarse background material. The
 * fragment guard runs after the ordinary procedural derivatives. */
export const SUNKEN_APERTURE_GLSL_DECL="uniform vec4 stairApertureOrigin; uniform vec4 stairApertureInverse; uniform vec4 stairApertureBounds;";
export const SUNKEN_APERTURE_WGSL_DECL="uniform stairApertureOrigin: vec4f; uniform stairApertureInverse: vec4f; uniform stairApertureBounds: vec4f;";
export const SUNKEN_APERTURE_GLSL=`
#ifdef FORWARD_PASS
if(stairApertureOrigin.w>0.5){
  vec2 shaftDelta=vPositionW.xz* ${scale}-stairApertureOrigin.xz;
  vec2 shaftLocal=vec2(dot(stairApertureInverse.xy,shaftDelta),dot(stairApertureInverse.zw,shaftDelta));
  if(abs(shaftLocal.x)<stairApertureBounds.x&&shaftLocal.y>stairApertureBounds.y&&shaftLocal.y<stairApertureBounds.z) discard;
}
#endif`;
export const SUNKEN_APERTURE_WGSL=`
#ifdef FORWARD_PASS
if(uniform.stairApertureOrigin.w>0.5){
  let shaftDelta=vPositionW.xz* ${scale}-uniform.stairApertureOrigin.xz;
  let shaftLocal=vec2f(dot(uniform.stairApertureInverse.xy,shaftDelta),dot(uniform.stairApertureInverse.zw,shaftDelta));
  if(abs(shaftLocal.x)<uniform.stairApertureBounds.x&&shaftLocal.y>uniform.stairApertureBounds.y&&shaftLocal.y<uniform.stairApertureBounds.z){discard;}
}
#endif`;
