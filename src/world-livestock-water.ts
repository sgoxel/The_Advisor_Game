import { macroSampleAt, macroLakes } from "./macro-geography.ts";
import { greatCircleDistance, lonLatToSource, sourceToLonLat, type LonLat } from "./planet.ts";
import { settlementExteriorFor } from "./settlement-exterior.ts";
import type { Place } from "./geography.ts";
import { featuresFor, finalSurfaceAt, finalSurfaceLocalSlopeAt, tileForPosition } from "./world.ts";
import type { LivestockWaterSource } from "./livestock-water-access.ts";

function dryApproach(p: LonLat, placeCode?: string) {
  const {x,z}=lonLatToSource(p.lon,p.lat), s=finalSurfaceAt(x,z);
  if (!s.walkable || s.water.kind !== "none" || s.deckHeight !== null
    || (s.reservedUse !== null && s.reservedUse !== placeCode && s.reservedUse !== "road")
    || !(finalSurfaceLocalSlopeAt(x,z) <= Math.tan(15*Math.PI/180))) return null;
  return {...p,elevation:s.surfaceHeight};
}

/** Lake identity, liquid water and usable dry bank must all agree. A deep
 * drop from a valid duck/frog shoreline is not a place a horse can drink. */
export function seededLakeDrinkingPoint(lakeId: string, bank: LonLat, wetProbe: LonLat): LivestockWaterSource | null {
  const distance=greatCircleDistance(bank,wetProbe);
  if (!macroLakes.some(l=>l.code===lakeId) || !(distance>.5 && distance<=1.6)) return null;
  const {x,z}=lonLatToSource(wetProbe.lon,wetProbe.lat), wet=finalSurfaceAt(x,z);
  const approach=dryApproach(bank);
  if (!approach || macroSampleAt(wetProbe).code!==lakeId || wet.water.kind!=="lake" || wet.deckHeight!==null
    || wet.reservedUse!==null || !Number.isFinite(wet.water.level) || wet.water.level-approach.elevation>.15
    || approach.elevation-wet.water.level>.60) return null;
  return {id:lakeId,kind:"lake",approach};
}

/** A resolved/emitted well must additionally have an explicit service record
 * from Simulation. The visible roof or a wet-looking prop isn't a supply. */
export function suppliedVillageWellPoint(
  place: Place, wellId: string, bank: LonLat,
  service: Readonly<{wellId:string;placeCode:string;potable:boolean;openForStock:boolean}> | null,
): LivestockWaterSource | null {
  if (place.kind!=="village" || !service?.potable || !service.openForStock
    || service.placeCode!==place.code || service.wellId!==wellId) return null;
  const plot=settlementExteriorFor(place).plots.find(p=>p.kind==="well");
  if (!plot) return null;
  const seen=new Set<string>();
  for(const candidate of plot.candidates){
    const tile=tileForPosition(candidate.x,candidate.z);
    if(seen.has(tile.key))continue;
    seen.add(tile.key);
    const f=featuresFor(tile).find(q=>q.kind==="well"&&q.code===wellId&&q.code.endsWith("/"+plot.id));
    if(!f)continue;
    const distance=greatCircleDistance(sourceToLonLat(f.x,f.z),bank);
    // Keep the approach beyond the actual 3 m square well roof footprint.
    if(!(distance>=2.25&&distance<=4.5))return null;
    const approach=dryApproach(bank,place.code);
    return approach?{id:wellId,kind:"well",approach}:null;
  }
  return null;
}
