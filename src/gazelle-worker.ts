import { WORLD_FOUNDATION_VERSION, WORLD_SEED } from "./config.ts";
import { GAZELLE_TERRITORY_LEVEL, type GazelleHerd } from "./gazelle-herd.ts";
import { canonicalCell, type LonLat } from "./planet.ts";
import { seededGazelleHerdAt } from "./world-gazelles.ts";

export type GazelleLookup = Readonly<{ id: string; seed: string; point: LonLat }>;
export type GazelleLookupResult = Readonly<{ id: string; seed: string; herd: GazelleHerd | null; rejected: boolean }>;

export function gazelleRegistryLookup({id,seed,point}: GazelleLookup): GazelleLookupResult {
  const result = {id,seed:WORLD_SEED,herd:null,rejected:true} as const;
  if (seed!==WORLD_SEED || !point || ![point.lon,point.lat].every(Number.isFinite)
    || Math.abs(point.lon)>Math.PI || Math.abs(point.lat)>Math.PI/2
    || canonicalCell(point.lon,point.lat,GAZELLE_TERRITORY_LEVEL,seed,WORLD_FOUNDATION_VERSION).id!==id) return result;
  try {
    return {...result,herd:seededGazelleHerdAt(point),rejected:false};
  } catch {
    return result;
  }
}

if (typeof self !== "undefined") self.onmessage=(event: MessageEvent<GazelleLookup>)=>{
  self.postMessage(gazelleRegistryLookup(event.data));
};
