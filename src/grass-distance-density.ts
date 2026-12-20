import {CANONICAL_METRES_PER_SOURCE_UNIT,sourceToLonLat,wrapSourceX} from "./planet.ts";

export const GRASS_DISTANCE_KEEP_M=25;
export const GRASS_DISTANCE_WIDTH_FULL_M=85;
export const GRASS_DISTANCE_WIDTH_GAIN=.25;
export const GRASS_DENSITY_REFRESH_M=3;
const BUCKETS=256;

type Point=Readonly<{x:number;z:number}>;
type Root=Point & {kind:"grass"|"shrub";variant:number;wideGrassSafe?:boolean};

export function grassHorizontalDistanceFrom(eye:Point){
  const xScale=Math.cos(sourceToLonLat(eye.x,eye.z).lat)*CANONICAL_METRES_PER_SOURCE_UNIT;
  return (other:Point)=>Math.hypot(wrapSourceX(other.x-eye.x)*xScale,
    (other.z-eye.z)*CANONICAL_METRES_PER_SOURCE_UNIT);
}

export function grassDistanceWidthMultiplier(distanceM:number,wideSafe:boolean){
  const t=Math.max(0,Math.min(1,(distanceM-GRASS_DISTANCE_KEEP_M)/(GRASS_DISTANCE_WIDTH_FULL_M-GRASS_DISTANCE_KEEP_M)));
  return wideSafe?1+GRASS_DISTANCE_WIDTH_GAIN*t*t*(3-2*t):1;
}

function grassSeed(root:Root) {
  // Canonical root positions and the generated style form stable presentation IDs.
  let h=Math.imul(Math.round(root.x*65536),0x9e3779b1)^Math.imul(Math.round(root.z*65536),0x85ebca6b)^root.variant;
  h=Math.imul(h^(h>>>16),0x7feb352d);
  h=Math.imul(h^(h>>>15),0x846ca68b);
  return (h^(h>>>16))>>>0;
}

const band=(m:number)=>m<=GRASS_DISTANCE_KEEP_M?0:m<=65?1:m<=140?2:3;

/** Exact quarter removal where permitted. Weighted priorities avoid distance rings
 * and a spatial hash scatters survivors. Counting buckets only sort the tie
 * bucket, never the whole tile set. Root objects and draw ordering are retained. */
export function selectDistanceGrass<T extends Root>(roots:readonly T[],distance:(p:T)=>number){
  const ranges=[0,0,0,0],kept=[0,0,0,0],binCount=new Uint16Array(BUCKETS);
  const bins=new Uint8Array(roots.length),bands=new Int8Array(roots.length).fill(-1);
  const scores=new Float64Array(roots.length),distances=new Float32Array(roots.length);
  let total=0,eligible=0;
  for(let i=0;i<roots.length;i++){
    const root=roots[i];
    if(root.kind!=="grass")continue;
    total++;
    const m=distance(root);distances[i]=m;
    const b=band(m);
    bands[i]=b;ranges[b]++;
    // Keep an extra three metre margin between movement-triggered updates.
    const excess=m-(GRASS_DISTANCE_KEEP_M+GRASS_DENSITY_REFRESH_M);
    if(!(excess>0))continue;
    const weight=excess/(excess+75);
    const uniform=(grassSeed(root)+.5)/4294967296;
    const score=weight/(weight+uniform);
    const bin=1+Math.min(BUCKETS-2,Math.floor(score*(BUCKETS-1)));
    scores[i]=score;bins[i]=bin;binCount[bin]++;eligible++;
  }
  const remove=Math.min(eligible,Math.round(total*.25));
  let threshold=BUCKETS-1,remaining=remove;
  while(threshold>0&&remaining>binCount[threshold]){
    remaining-=binCount[threshold--];
  }
  const boundary:number[]=[];
  if(remaining)for(let i=0;i<roots.length;i++)if(bins[i]===threshold)boundary.push(i);
  boundary.sort((a,b)=>scores[b]-scores[a]||roots[a].x-roots[b].x||roots[a].z-roots[b].z||roots[a].variant-roots[b].variant);
  const cutoff=new Set(boundary.slice(0,remaining));
  let farthestSafeMetres=0;
  const result=roots.filter((r,i)=>{
    if(remove&&(bins[i]>threshold||cutoff.has(i)))return false;
    if(bands[i]>=0){kept[bands[i]]++;if(r.wideGrassSafe)farthestSafeMetres=Math.max(farthestSafeMetres,distances[i]);}
    return true;
  });
  return {roots:result,baseline:total,removed:remove,ranges,kept,farthestSafeMetres,maxAppliedWidth:grassDistanceWidthMultiplier(farthestSafeMetres,true)};
}
