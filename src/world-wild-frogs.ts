import {climateSampleAt,type TerrainClass} from "./climate.ts";
import {WORLD_FOUNDATION_VERSION,WORLD_SEED} from "./config.ts";
import type {FinalSurface} from "./final-surface.ts";
import {macroLakes,macroSampleAt,type LakeRecipe} from "./macro-geography.ts";
import {CANONICAL_PLANET_RADIUS,greatCircleDistance,lonLatToSource,type LonLat} from "./planet.ts";
import {finalSurfaceAt,finalSurfaceLocalSlopeAt,wildlifeLegOutsideIntercityRoad} from "./world-core.ts";
import {frogOffset,resolveWildFrogChorus,type FrogBank,type FrogBankSample,type WildFrogChorus} from "./wild-frog-chorus.ts";

type FrogSurface=Pick<FinalSurface,"groundHeight"|"water"|"walkable"|"traversal"|
  "deckHeight"|"groundMaterialOwnerId"|"reservedUse">;

export function frogBankFromSurface(final:FrogSurface,terrain:TerrainClass,lakeCode:string|null,grade:number):FrogBankSample {
  const open=final.deckHeight===null && final.groundMaterialOwnerId===null && final.reservedUse===null;
  const water=final.water.kind==="lake" && lakeCode
    ? {kind:"lake" as const,code:lakeCode,depthM:final.water.level-final.groundHeight}
    : null;
  return {terrain,grade,elevation:final.groundHeight,water,unreserved:open && (final.water.kind==="none" || water!==null),
    walkable:final.walkable && (final.traversal==="open" || final.traversal==="difficult")};
}

export function worldFrogBankAt(p:LonLat):FrogBankSample {
  const {x,z}=lonLatToSource(p.lon,p.lat), macro=macroSampleAt(p), final=finalSurfaceAt(x,z);
  return frogBankFromSurface(final,climateSampleAt(p,undefined,macro).terrainClass,
    macro.domain==="Lake"?macro.code:null,
    final.water.kind==="none" && final.walkable && final.deckHeight===null?finalSurfaceLocalSlopeAt(x,z):0);
}

const spokes=16, bisections=28, dryMargin=4, wetMargin=3;
export const FROG_DETAIL_LIMIT_M=24;
const envelopeM=(lake:Pick<LakeRecipe,"radiusRad"|"aspect">)=>
  lake.radiusRad*Math.max(1,lake.aspect)*1.8*CANONICAL_PLANET_RADIUS;

/** The macro footprint produces candidates only. Final ground and water channels
 * independently validate each lane. Bounded work, one chorus at most per lake. */
export function selectFrogChorusForLake(lake:Pick<LakeRecipe,"code"|"center"|"radiusRad"|"aspect"|"phase">,
  sameLake:(p:LonLat)=>boolean, resolve:(bank:FrogBank)=>WildFrogChorus|null):WildFrogChorus|null {
  const bound=envelopeM(lake);
  if(!Number.isFinite(bound) || bound<=2*dryMargin || !sameLake(lake.center)) return null;
  for(let i=0;i<spokes;i++){
    const outward=lake.phase+2*Math.PI*i/spokes;
    let wet=0,dry=bound;
    if(sameLake(frogOffset(lake.center,outward,dry))) continue;
    for(let j=0;j<bisections;j++){
      const mid=(dry+wet)/2;
      if(sameLake(frogOffset(lake.center,outward,mid))) wet=mid;
      else dry=mid;
    }
    const shore=frogOffset(lake.center,outward,dry+dryMargin), delta=lake.center.lon-shore.lon;
    const towardWater=Math.atan2(Math.sin(delta)*Math.cos(lake.center.lat),
      Math.cos(shore.lat)*Math.sin(lake.center.lat)-Math.sin(shore.lat)*Math.cos(lake.center.lat)*Math.cos(delta));
    const chorus=resolve({shore,towardWater,waterCode:lake.code,edgeProbeM:dryMargin+wetMargin});
    if(chorus) return chorus;
  }
  return null;
}

const choruses=new Map<string,WildFrogChorus|null>();

export function seededWildFrogChorusForLake(lakeCode:string):WildFrogChorus|null {
  const cached=choruses.get(lakeCode);
  if(cached!==undefined) return cached;
  const lake=macroLakes.find(l=>l.code===lakeCode);
  if(!lake) return null;
  const chorus=selectFrogChorusForLake(lake,p=>{
    const sample=macroSampleAt(p);
    return sample.domain==="Lake" && sample.code===lakeCode;
  },bank=>resolveWildFrogChorus(bank,WORLD_SEED,WORLD_FOUNDATION_VERSION,worldFrogBankAt,(a,b)=>wildlifeLegOutsideIntercityRoad(
    lonLatToSource(a.lon,a.lat),lonLatToSource(b.lon,b.lat),.5)));
  choruses.set(lakeCode,chorus);
  return chorus;
}

/** Viewport culling cannot generate a new location or change the chorus schedule. */
export function wildFrogChorusNearFocus(focus:LonLat,halfHeightM:number):WildFrogChorus|null {
  if(!Number.isFinite(halfHeightM) || halfHeightM<=0 || halfHeightM>=FROG_DETAIL_LIMIT_M ||
    !Number.isFinite(focus.lon) || !Number.isFinite(focus.lat)) return null;
  let distance=halfHeightM*1.8+2,best:WildFrogChorus|null=null;
  for(const lake of macroLakes){
    if(greatCircleDistance(focus,lake.center)>envelopeM(lake)+dryMargin+distance) continue;
    const chorus=seededWildFrogChorusForLake(lake.code);
    if(!chorus) continue;
    const d=greatCircleDistance(focus,chorus.shore);
    if(d<distance || (d===distance && best!==null && chorus.code<best.code)){
      best=chorus;distance=d;
    }
  }
  return best;
}

// Motion may be first observed in the offscreen buffer; only query certified
// lake placements, without letting the camera create habitat or alter a lane.
export function wildFrogChorusesInMotionRange(focus:LonLat, radius:number):WildFrogChorus[] {
  const limit=radius+3; // 1.65 m lateral spread plus the 1.2 m certified hop.
  const result:WildFrogChorus[]=[];
  for(const lake of macroLakes){
    if(greatCircleDistance(focus,lake.center)>envelopeM(lake)+dryMargin+limit) continue;
    const chorus=seededWildFrogChorusForLake(lake.code);
    if(chorus&&greatCircleDistance(focus,chorus.shore)<=limit) result.push(chorus);
  }
  return result;
}
