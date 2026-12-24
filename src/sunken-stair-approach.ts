import { sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { wrapSourceX } from "./planet.ts";
import { inspectionTile } from "./inspection-view.ts";
import type { WildernessSite } from "./wilderness.ts";

export type DungeonArchetype="sunken-stair"|"forgotten-vault"|"buried-gate";
export const SUNKEN_STAIR_VERSION="sunken-stair-v1";
export const SUNKEN_STAIR_LEAF_OFFSET_M=-5.28;
export const SUNKEN_STAIR_TREAD_M=.5, SUNKEN_STAIR_RISE_M=.20;
const WIDTH_M=3.6, TREAD_M=SUNKEN_STAIR_TREAD_M, RISE_M=SUNKEN_STAIR_RISE_M, STEPS=13, LANDING_M=1.5;
export const SUNKEN_STAIR_DROP_M=RISE_M*STEPS;
export const SUNKEN_STAIR_FLAT_LIP_M=TREAD_M;
export const SUNKEN_STAIR_LANDING_START_M=SUNKEN_STAIR_FLAT_LIP_M+TREAD_M*STEPS;
export const SUNKEN_STAIR_LANDING_END_M=SUNKEN_STAIR_LANDING_START_M+LANDING_M;
export const SUNKEN_STAIR_APERTURE_DEPTH_M=SUNKEN_STAIR_LANDING_START_M+.35;
type Site = Pick<WildernessSite,"code"|"kind"|"variant"|"x"|"z"|"yaw"|"canonicalPosition">;

/** Classify by the source identity's immutable archetype, not a translated name. */
export function isSunkenStair(site:Pick<Site,"kind"|"variant">){
  return site.kind==="dungeon"&&Number.isInteger(site.variant)&&site.variant>=0&&((site.variant>>>4)%3)===0;
}

/** Forgotten Vaults use the same authored exterior gate and certified stepped shaft.
 * Preserve their immutable archetype identity; only the existing geometry recipe is shared. */
export function isForgottenVault(site:Pick<Site,"kind"|"variant">){
  return site.kind==="dungeon"&&Number.isInteger(site.variant)&&site.variant>=0&&((site.variant>>>4)%3)===1;
}

/** Buried Gate uses the same authored stair, aperture and closed leaf as Sunken Stair. */
export function isBuriedGate(site:Pick<Site,"kind"|"variant">){
  return site.kind==="dungeon"&&Number.isInteger(site.variant)&&site.variant>=0&&((site.variant>>>4)%3)===2;
}

export function dungeonArchetype(site:Pick<Site,"kind"|"variant">):DungeonArchetype|undefined{
  return isSunkenStair(site)?"sunken-stair":isForgottenVault(site)?"forgotten-vault":isBuriedGate(site)?"buried-gate":undefined;
}

/** Keep the source gate and exterior approach. Candidate geometry remains fail-closed
 * until this full stair footprint can be clipped and installed by one live owner. */
export function sunkenStairApproach(site:Site){
  const archetype=dungeonArchetype(site);
  if(!archetype||!site.code||![site.x,site.z,site.yaw,site.canonicalPosition.elevation].every(Number.isFinite))return;
  const metric=sourceUnitsPerMetreAt(site.z),c=Math.cos(site.yaw),s=Math.sin(site.yaw);
  const point=(acrossM:number,inwardM:number)=>{
    const z=inwardM+SUNKEN_STAIR_LEAF_OFFSET_M;
    return {x:wrapSourceX(site.x+(acrossM*c-z*s)*metric.x),z:site.z+(acrossM*s+z*c)*metric.z};
  };
  const anchor=point(0,0),owner=inspectionTile(anchor.x,anchor.z);
  if(!owner||inspectionTile(site.x,site.z)?.key!==owner.key)return;
  // Exactly the authored exterior approach and the full terrain cut. The
  // far end of the landing is already under an intact exterior roof.
  // All corners must share the same projected ground owner; the geometry
  // installation must separately prove clipped triangles and dry step support.
  for(const a of [-WIDTH_M/2,0,WIDTH_M/2])for(const b of [-4,0,3.5,SUNKEN_STAIR_APERTURE_DEPTH_M]){
    const p=point(a,b);
    if(inspectionTile(p.x,p.z)?.key!==owner.key)return;
  }
  const treads=Array.from({length:STEPS},(_,i)=>({
    section:site.code+"/STAIR/"+(i+1),startM:SUNKEN_STAIR_FLAT_LIP_M+i*TREAD_M,endM:SUNKEN_STAIR_FLAT_LIP_M+(i+1)*TREAD_M,heightM:-(i+1)*RISE_M,
  }));
  return {interiorId:site.code,archetype,recipeVersion:SUNKEN_STAIR_VERSION,ownerKey:owner.key,anchor,point,widthM:WIDTH_M,treads,
    landing:{id:site.code+"/LANDING",startM:SUNKEN_STAIR_LANDING_START_M,endM:SUNKEN_STAIR_LANDING_END_M,heightM:-SUNKEN_STAIR_DROP_M}};
}
