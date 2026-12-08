import { climateSampleAt, type TerrainClass } from "./climate.ts";
import { localSecondOfDay } from "./clock.ts";
import { LIVESTOCK_WATER_LIMIT_M, livestockWaterDistance, type LivestockWaterFor } from "./livestock-water-access.ts";
import { greatCircleDistance, sourceToLonLat, wrapSourceX, type CanonicalPosition } from "./planet.ts";
import { sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { finalSurfaceAt, finalSurfaceLocalSlopeAt, resolvedHorsePaddocksFor } from "./world.ts";
import type { Place } from "./geography.ts";

type Paddock = ReturnType<typeof resolvedHorsePaddocksFor>[number];
/** From a resolved owned stable and an explicit stable–paddock association.
 * A farmstead, trough, or field by itself is not stable authority. */
export type HorseStable = Readonly<{
  id: string; placeCode: string; ownerId: string; farmsteadId: string; paddockId: string;
  stalls: number; horses: number;
}>;
type Horse = Readonly<{ code: string; position: Readonly<CanonicalPosition>; yaw: number }>;
export type HorseHerd = Readonly<{ stableId: string; ownerId: string; paddockId: string;
  waterDistanceM: number; members: readonly Horse[] }>;
type HorseSite = Readonly<{ terrain: TerrainClass; clear: boolean; gradient: number; waterM: number; elevation: number }>;
const WATER_M = LIVESTOCK_WATER_LIMIT_M.horse, MAX_GRADIENT = Math.tan(15 * Math.PI / 180), SPACING_M = 3.4, EDGE_M = 1.8;
const HABITATS = new Set<TerrainClass>(["grassland","meadow","dryland"]);
const digest = (s: string) => Array.from(s).reduce((h,c)=>Math.imul(h^c.charCodeAt(0),16777619),2166136261)>>>0;
const nearWater = (m: number) => Number.isFinite(m) && m >= 0 && m <= WATER_M;

export function horseSiteAt(p: Paddock, x: number, z: number, supply?: LivestockWaterFor): HorseSite {
  const point = sourceToLonLat(x,z), s = finalSurfaceAt(x,z);
  const clear = s.walkable && s.water.kind==="none" && s.deckHeight===null &&
    (s.traversal==="open"||s.traversal==="difficult") && (s.reservedUse===null||s.reservedUse===p.placeCode);
  const origin={...point,elevation:s.surfaceHeight};
  return { clear, elevation:s.surfaceHeight, terrain:climateSampleAt(point,s.surfaceHeight).terrainClass,
    gradient:clear?finalSurfaceLocalSlopeAt(x,z):Infinity,
    waterM:clear&&supply?livestockWaterDistance(origin,supply(origin)):Infinity };
}

function matchesPaddock(p:Paddock, stable:HorseStable|null):stable is HorseStable {
  return !!stable?.ownerId && !!stable.id && !!p.farmsteadId && stable.paddockId===p.id &&
    stable.placeCode===p.placeCode && stable.ownerId===p.ownerId && stable.farmsteadId===p.farmsteadId;
}

/** Read a bounded paddock at its canonical placement; fail closed on missing
 * stable, bad occupancy, unsuitable land or lack of water. Never spawn a
 * partial herd if the assigned horses do not all have safe standing space. */
export function horsesForPaddock(p: Paddock, stable: HorseStable | null,
  siteAt: (x: number,z: number)=>HorseSite = (x,z)=>horseSiteAt(p,x,z)): HorseHerd | null {
  if (!matchesPaddock(p,stable) ||
      !Number.isInteger(stable.stalls) || !Number.isInteger(stable.horses) ||
      stable.horses<1 || stable.horses>5 || stable.horses>stable.stalls ||
      ![p.widthM,p.depthM,p.yawRad,p.centre.x,p.centre.z].every(Number.isFinite) ||
      Math.min(p.widthM,p.depthM)<EDGE_M*2) return null;
  const waterDistanceM=siteAt(p.centre.x,p.centre.z).waterM;
  if (!nearWater(waterDistanceM)) return null;
  const scale=sourceUnitsPerMetreAt(p.centre.z), c=Math.cos(p.yawRad),s=Math.sin(p.yawRad),
    code=`${p.id}/HERD/HORSES/${stable.id}`, members:Horse[]=[];
  const slots=[0,-1,1].flatMap(j=>[0,-1,1].map(i=>({i,j,key:`${i+1}/${j+1}`})))
    .sort((a,b)=>digest(`${code}/${a.key}`)-digest(`${code}/${b.key}`)||a.j-b.j||a.i-b.i);
  for(const slot of slots){
    const east=slot.i*SPACING_M,south=slot.j*SPACING_M;
    if(Math.abs(east)+EDGE_M>p.widthM/2||Math.abs(south)+EDGE_M>p.depthM/2)continue;
    const x=wrapSourceX(p.centre.x+(east*c+south*s)*scale.x),
      z=p.centre.z+(-east*s+south*c)*scale.z,
      point=sourceToLonLat(x,z), site=siteAt(x,z);
    if(!site.clear||!HABITATS.has(site.terrain)||!nearWater(site.waterM)||
       !Number.isFinite(site.gradient)||site.gradient<0||site.gradient>MAX_GRADIENT||
       !Number.isFinite(site.elevation)||members.some(h=>greatCircleDistance(h.position,point)<3.35))continue;
    const id=`${code}/${slot.key}`;
    members.push(Object.freeze({code:id,position:Object.freeze({...point,elevation:site.elevation}),yaw:digest(id)%360}));
    if(members.length===stable.horses)return Object.freeze({stableId:stable.id,ownerId:stable.ownerId,paddockId:p.id,
      waterDistanceM,members:Object.freeze(members)});
  }
  return null;
}

/** No renderer state involved. An ID duplicated on two valid assignments
 * is rejected for both, irrespective of the source or query order. */
export function registeredHorsePaddocks(paddocks:readonly Paddock[], stableFor:(id:string)=>HorseStable|null) {
  const assignments=paddocks.flatMap(p=>{
    const stable=stableFor(p.id);
    return matchesPaddock(p,stable)?[{p,stable}]:[];
  });
  const counts=new Map<string,number>();
  for(const {stable} of assignments) counts.set(stable.id,(counts.get(stable.id)??0)+1);
  return assignments.filter(({stable})=>counts.get(stable.id)===1);
}

export function horseHerdsFor(place: Place, stableFor: (paddockId: string)=>HorseStable | null = ()=>null,
  supply?:LivestockWaterFor): readonly HorseHerd[] {
  return registeredHorsePaddocks(resolvedHorsePaddocksFor(place),stableFor).flatMap(({p,stable})=>{
    const herd=horsesForPaddock(p,stable,(x,z)=>horseSiteAt(p,x,z,supply));
    return herd?[herd]:[];
  });
}

export function horseStateAt(horse: Horse, tick: number) {
  if (!Number.isSafeInteger(tick)||tick<0)throw new RangeError("Expected a non-negative Fantasy tick");
  const second=localSecondOfDay(tick,horse.position.lon),stagger=digest(`${horse.code}/GRAZE`)%600;
  return {position:horse.position,yaw:horse.yaw,
    action:second>=6*3600&&second<18*3600&&(second+stagger)%600<420?"graze" as const:"rest" as const};
}

/** A physical stable has capacity but no animals until an authoritative stock
 * record explicitly names it. Water is still checked by horsesForPaddock. */
export function registerHorseStable(
  infrastructure: import("./world.ts").FarmHorseInfrastructure,
  stock: Readonly<{ stableId: string; ownerId: string; horses: number }> | null,
): HorseStable | null {
  if (!stock || stock.stableId !== infrastructure.id || stock.ownerId !== infrastructure.ownerId
    || !Number.isInteger(stock.horses) || stock.horses < 1 || stock.horses > infrastructure.stalls) return null;
  return Object.freeze({ ...infrastructure, horses: stock.horses });
}
