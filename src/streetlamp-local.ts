import { sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { wrapSourceX } from "./planet.ts";

export const STREETLAMP_STOCK_RADIUS_M = 3;
export const STREETLAMP_FPS_RADIUS_M = STREETLAMP_STOCK_RADIUS_M * Math.SQRT2;
export const STREETLAMP_LOCAL_BUDGET = 2;
export const STREETLAMP_LOCAL_ENTER_M = 16;
export const STREETLAMP_LOCAL_EXIT_M = 18;

/** Canonical data emitted with an existing pool; not a new world feature. */
export type StreetlampPoolAnchor = Readonly<{
  code: string; x: number; z: number; y: number; yaw?:number;
  /** Half-open offsets in the existing lampPools triangle index buffer. */
  start: number; end: number;
}>;
export function localLampCandidates<T extends StreetlampPoolAnchor>(
  lamps: readonly T[], focus: {x:number;z:number} | undefined,
  previous: ReadonlySet<string>,
): T[] {
  if(!focus)return [];
  const scale=sourceUnitsPerMetreAt(focus.z);
  const unique=new Map<string,{lamp:T;distance:number;rank:number}>();
  for(const lamp of lamps){
    const d=Math.hypot(wrapSourceX(lamp.x-focus.x)/scale.x,(lamp.z-focus.z)/scale.z);
    const retained=previous.has(lamp.code);
    if(d>(retained?STREETLAMP_LOCAL_EXIT_M:STREETLAMP_LOCAL_ENTER_M))continue;
    if(!unique.has(lamp.code))unique.set(lamp.code,{lamp,distance:d,rank:d-(retained?1.25:0)});
  }
  return [...unique.values()].sort((a,b)=>a.rank-b.rank||a.lamp.code.localeCompare(b.lamp.code))
    .slice(0,STREETLAMP_LOCAL_BUDGET).map(({lamp})=>lamp);
}

export function unownedPoolIndices(
  original: Uint32Array, anchors: readonly StreetlampPoolAnchor[], active: ReadonlySet<string>
): Uint32Array {
  const blocks=anchors.filter(a=>active.has(a.code)).sort((a,b)=>a.start-b.start);
  if(!blocks.length)return original;
  let count=original.length, end=0;
  for(const a of blocks){
    // Avoid hiding anything if a cached render packet has mismatched metadata.
    if(!Number.isInteger(a.start)||!Number.isInteger(a.end)||a.start<end||a.end<=a.start||
      a.end>original.length||a.start%3!==0||a.end%3!==0)return original;
    count-=a.end-a.start;end=a.end;
  }
  const next=new Uint32Array(count);
  let source=0,dest=0;
  for(const a of blocks){
    next.set(original.subarray(source,a.start),dest);
    dest+=a.start-source;source=a.end;
  }
  next.set(original.subarray(source),dest);
  return next;
}

/** Soften the hotspot produced by the small close-projection spotlight while
 * leaving the low-energy shoulder to meet the stock cutoff. This is a ground
 * receiver profile, not a change to the actual lamp's color or shadow map. */
const RECEIVER_OPACITIES=[.20,.22,.32,.78,1,1,1,1,1] as const;
export function streetlampReceiverOpacity(fraction:number):number{
  const x=Math.max(0,Math.min(1,fraction))*(RECEIVER_OPACITIES.length-1);
  const i=Math.min(RECEIVER_OPACITIES.length-2,Math.floor(x));
  return RECEIVER_OPACITIES[i]+(RECEIVER_OPACITIES[i+1]-RECEIVER_OPACITIES[i])*(x-i);
}
