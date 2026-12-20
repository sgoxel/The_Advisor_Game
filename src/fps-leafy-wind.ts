// Animation is presentation-only. Phase belongs to the seeded tree identity,
// never its tile origin, world rebase, camera direction, or current LOD.
import { WIND_ANGULAR_RATE, windPhase } from "./wind.ts";

export const LEAFY_SWAY_MAX_DEG=5;
export const LEAFY_SWAY_Z_HARMONIC=.45;
const TIP_SLOPE=Math.tan(LEAFY_SWAY_MAX_DEG*Math.PI/180);
const DIRECTION_LENGTH=Math.hypot(.11,.05);
// Slope per unit of vertex lever. Normalize the two harmonics' combined bound.
export const LEAFY_SWAY_LEAN_RENDER=Object.freeze([.11,0,.05].map(axis=>
  axis*TIP_SLOPE/(DIRECTION_LENGTH*(1+LEAFY_SWAY_Z_HARMONIC))));

export function leafyWindCullPad(wind:Float32Array){
  let longest=0;
  for(let i=0;i<wind.length;i+=2)longest=Math.max(longest,wind[i]);
  return longest*TIP_SLOPE+1e-6;
}

export function leafyWindClock(seconds:number){
  // Wrap each angle after its own rate, not the first angle before scaling.
  return [windPhase(seconds),windPhase(seconds,WIND_ANGULAR_RATE*1.7)] as const;
}
export function leafyWindSeed(seed:string,treeCode:string){
  const key=seed+"\0"+treeCode;
  let hash=2166136261;
  for(let i=0;i<key.length;i++)hash=Math.imul(hash^key.charCodeAt(i),16777619);
  // Avalanche similar neighboring IDs before mapping to a phase.
  hash=Math.imul(hash^(hash>>>16),0x85ebca6b);
  hash=Math.imul(hash^(hash>>>13),0xc2b2ae35);
  return ((hash^(hash>>>16))>>>0)*2*Math.PI/4294967296;
}
export function leafyWindWeight(heightM:number,rigidUntilM:number,tipM:number){
  const t=Math.max(0,Math.min(1,(heightM-rigidUntilM)/Math.max(1e-6,tipM-rigidUntilM)));
  return t*t;
}
export function leafyWindOffsetRender(clock:readonly [number,number],phase:number,leverRender:number){
  const gust=(Math.sin(clock[0]+phase)+LEAFY_SWAY_Z_HARMONIC*Math.sin(clock[1]-phase*.73))*leverRender;
  return LEAFY_SWAY_LEAN_RENDER.map(axis=>axis*gust);
}
