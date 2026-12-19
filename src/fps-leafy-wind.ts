// Animation is presentation-only. Per-tree phase comes from canonical variant
// bits, not tile origin, world rebase, camera direction, or the current LOD.
import { CANONICAL_METRES_PER_SOURCE_UNIT } from "./planet.ts";
import { WIND_ANGULAR_RATE, windPhase } from "./wind.ts";

export const LEAFY_SWAY_HALF_SCALE=.5;
export const LEAFY_SWAY_Z_HARMONIC=.45;
export const LEAFY_SWAY_LEAN_M=Object.freeze([.11,0,.05] as const);
export const LEAFY_SWAY_LEAN_RENDER=Object.freeze(LEAFY_SWAY_LEAN_M.map(m=>m*LEAFY_SWAY_HALF_SCALE/CANONICAL_METRES_PER_SOURCE_UNIT));
export const LEAFY_SWAY_CULL_PAD=Math.hypot(...LEAFY_SWAY_LEAN_RENDER)*(1+LEAFY_SWAY_Z_HARMONIC);

export function leafyWindClock(seconds:number){
  // Wrap each angle after its own rate, not the first angle before scaling.
  return [windPhase(seconds),windPhase(seconds,WIND_ANGULAR_RATE*1.7)] as const;
}
export function leafyWindSeed(variant:number){
  return ((variant>>>8)&0xffff)*2*Math.PI/65536;
}
export function leafyWindWeight(heightM:number,rigidUntilM:number,tipM:number){
  const t=Math.max(0,Math.min(1,(heightM-rigidUntilM)/Math.max(1e-6,tipM-rigidUntilM)));
  return t*t;
}
export function leafyWindOffsetRender(clock:readonly [number,number],phase:number,weight:number){
  const gust=(Math.sin(clock[0]+phase)+LEAFY_SWAY_Z_HARMONIC*Math.sin(clock[1]-phase*.73))*weight;
  return LEAFY_SWAY_LEAN_RENDER.map(axis=>axis*gust);
}
