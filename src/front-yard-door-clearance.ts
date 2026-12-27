import {INSPECTION_BODY} from "./inspection-locomotion.ts";
import {residenceEntranceWidthM} from "./residence-dimensions.ts";
/** Existing both GLB variants (340/320 triangles), and procedural fallback,
 * fit the stock 2.60 x .60m envelope. No asset fetch in the placement layer. */
export const FRONT_BENCH_WIDTH_M=2.60,FRONT_BENCH_DEPTH_M=.60;
export type FrontDoorApproach=Readonly<{across:number;outside:number}>;
/** The player's axis-aligned standing prism can project to sqrt(2)*radius
 * in an arbitrary facade frame. Reserve the actual native opening, complete
 * prism clearance, and a 5cm placement tolerance. Also reserve the authored
 * street path where it crosses the front-prop strip. */
export function frontDoorReservedAcross(width:number,depth:number,house:Parameters<typeof residenceEntranceWidthM>[2],propDepth:number,outside:number,approach?:FrontDoorApproach){
 const body=INSPECTION_BODY.radiusM*Math.SQRT2+.05;
 const half=residenceEntranceWidthM(width,depth,house)/2+body;
 let min=-half,max=half;
 if(approach&&approach.outside>0){
  const at=(b:number)=>approach.across*Math.min(1,Math.max(0,b/approach.outside));
  const lo=at(outside-propDepth/2),hi=at(outside+propDepth/2);
  const pathHalf=.6*Math.hypot(1,approach.across/approach.outside)+body;
  min=Math.min(min,lo-pathHalf,hi-pathHalf);max=Math.max(max,lo+pathHalf,hi+pathHalf);
 }
 return {min,max};
}
export function frontBenchAcrossCandidates(original:number,halfWidth:number,range:Readonly<{min:number;max:number}>){
 if(![original,halfWidth,range.min,range.max].every(Number.isFinite)||halfWidth<=0||range.min>=range.max)return [];
 const safe=(x:number)=>x+halfWidth<=range.min-1e-5||x-halfWidth>=range.max+1e-5;
 const side=original<0?-1:1,left=range.min-halfWidth-.01,right=range.max+halfWidth+.01;
 return [...new Set([...(safe(original)?[original]:[]),side<0?Math.min(original,left):Math.max(original,right),side<0?right:left])].filter(safe);
}
