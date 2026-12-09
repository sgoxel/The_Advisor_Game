import { WORLD_FOUNDATION_VERSION, WORLD_SEED } from "./config.ts";
import { GAZELLE_TERRITORY_LEVEL, type GazelleHerd } from "./gazelle-herd.ts";
import { canonicalCell, type LonLat } from "./planet.ts";
import { seededGazelleHerdAt } from "./world-gazelles.ts";
import type { Rabbit } from "./rabbit-warren.ts";
import type { Gazelle } from "./gazelle-herd.ts";
import { worldFaunaDensityAt } from "./world-fauna-density.ts";

export type GazelleLookup = Readonly<{ id: string; seed: string; point: LonLat; includeDensity?: boolean }>;
export type DensityViewGroups=Readonly<{rabbits:readonly Rabbit[];gazelles:readonly Gazelle[];
  target:number;existingWorldGroups:number|null;actualWorldGroups:number|null;areaM2:number}>;
export type GazelleLookupResult = Readonly<{ id: string; seed: string; herd: GazelleHerd | null; rejected: boolean; density?:DensityViewGroups }>;

export function gazelleRegistryLookup({id,seed,point,includeDensity}: GazelleLookup): GazelleLookupResult {
  const result = {id,seed:WORLD_SEED,herd:null,rejected:true} as const;
  if (seed!==WORLD_SEED || !point || ![point.lon,point.lat].every(Number.isFinite)
    || Math.abs(point.lon)>Math.PI || Math.abs(point.lat)>Math.PI/2
    || canonicalCell(point.lon,point.lat,GAZELLE_TERRITORY_LEVEL,seed,WORLD_FOUNDATION_VERSION).id!==id) return result;
  try {
    const accepted={...result,herd:seededGazelleHerdAt(point),rejected:false};
    if(includeDensity!==true)return accepted;
    try {
      const y=worldFaunaDensityAt(canonicalCell(point.lon,point.lat,GAZELLE_TERRITORY_LEVEL,seed,WORLD_FOUNDATION_VERSION));
      return {...accepted,density:{target:y.target,existingWorldGroups:y.existingGroups,actualWorldGroups:y.actualGroups,
        areaM2:y.areaM2,rabbits:y.added.flatMap(g=>"rabbits" in g.group?g.group.rabbits:[]),
        gazelles:y.added.flatMap(g=>"members" in g.group?g.group.members:[])}};
    } catch {
      // A supplemental lookup failure cannot remove the existing herd.
      return accepted;
    }
  } catch {
    return result;
  }
}

if (typeof self !== "undefined") self.onmessage=(event: MessageEvent<GazelleLookup>)=>{
  self.postMessage(gazelleRegistryLookup(event.data));
};
