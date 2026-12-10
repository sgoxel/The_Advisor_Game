import { WORLD_FOUNDATION_VERSION, WORLD_SEED } from "./config.ts";
import { sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { greatCircleDistance,sourceToLonLat } from "./planet.ts";
import { nearbyPlaces } from "./geography.ts";
import { settlementExteriorFor } from "./settlement-exterior.ts";
import { WOLF_ROUTE_RADIUS_M,wildWolfPackAt,type WolfTerritory } from "./wild-wolf-pack.ts";
import { seededWolfHabitatForCell,wildWolfPackForCell } from "./world-wild-wolf.ts";
import { finalSurfaceAt } from "./world.ts";
import { outsideIntercityWildlifeExclusion,wildlifeLegOutsideIntercityRoad } from "./world-core.ts";
import { wolfNativeCorridor,wolfRequiredNativeTiles,type WolfNativeTile } from "./wolf-native-corridor.ts";

/**
 * One bounded pilot policy: retain the established 24 m patrol geometry.
 * Input is an already selected, authoritative SEED habitat address, not the
 * current camera. This does NOT enumerate or select wild residency density.
 */
export function planWolfResidency(cellX:number,cellZ:number){
  const habitat=seededWolfHabitatForCell(cellX,cellZ);
  if(!habitat||habitat.terrain!=="dry-woodland"
    ||!outsideIntercityWildlifeExclusion(habitat.centre.x,habitat.centre.z,WOLF_ROUTE_RADIUS_M))return null;
  const {x,z}=habitat.centre, w=sourceToLonLat(x,z);
  const claim=nearbyPlaces(x,z).some(p=>{
    const d=greatCircleDistance(w,p.canonicalPosition);
    // Same wilderness/settlement buffer semantics as rabbits and gazelles,
    // with room for the entire 24 m corridor and dress radius.
    return d<=3500+25&&d<=settlementExteriorFor(p).radiusM*1.4+40+25;
  });
  if(claim)return null;
  const territory:WolfTerritory={id:`${habitat.id}/WILD/wolves/TERRITORY/0`,
    habitatId:habitat.id,centre:habitat.centre,bearing:Math.PI/2,packSize:3,distanceM:24};
  const candidate=wildWolfPackForCell(cellX,cellZ,territory,wildlifeLegOutsideIntercityRoad);
  if(!candidate)return null;
  const required=wolfRequiredNativeTiles(candidate);
  if(!required)return null;
  // Preserve generation provenance, not a caller-supplied "clear" bit.
  return {seed:WORLD_SEED,foundation:WORLD_FOUNDATION_VERSION,territory,candidate,required};
}

export function registerNativeWolfResidency(cellX:number,cellZ:number,tiles:readonly WolfNativeTile[]){
  const plan=planWolfResidency(cellX,cellZ);
  if(!plan)return {status:"invalid-site" as const};
  const survey=wolfNativeCorridor(plan.territory.centre,plan.candidate,tiles);
  if(!survey)return {status:"incomplete-native" as const};
  const u=sourceUnitsPerMetreAt(plan.territory.centre.z);
  const prove=(territory:WolfTerritory,corridor:NonNullable<typeof survey>)=>
    wildWolfPackForCell(cellX,cellZ,territory,(a,b,r)=>{
      if(!wildlifeLegOutsideIntercityRoad(a,b,r)||!corridor.certifies(a,b,r))return false;
      // Extra authority probes on the pad edge and midline. Full continuous
      // physical coverage comes from clipped emitted triangles, not these point probes.
      for(const p of [a,b,{x:(a.x+b.x)/2,z:(a.z+b.z)/2}])for(const dx of [-r,0,r])for(const dz of [-r,0,r]){
        const s=finalSurfaceAt(p.x+dx*u.x,p.z+dz*u.z);
        if(s.water.kind!=="none"||!s.walkable||s.deckHeight!==null||s.reservedUse!==null||s.groundMaterialOwnerId!==null||
          s.traversal!=="open"&&s.traversal!=="difficult")return false;
      }
      return true;
    });
  const measured=(s:NonNullable<typeof survey>)=>({...s.checked,triangles:s.triangles,
    renderOnlySkirtTriangles:s.renderOnlySkirtTriangles,tileCount:s.tileCount});
  const registered=(territory:WolfTerritory,pack:NonNullable<ReturnType<typeof prove>>,corridor:NonNullable<typeof survey>)=>
    ({status:"registered" as const,evidence:measured(corridor),seed:plan.seed,foundation:plan.foundation,territory,pack,
      at(tick:number){return wildWolfPackAt(pack,tick)}});
  const full=prove(plan.territory,survey);
  if(full)return registered(plan.territory,full,survey);
  // The only alternate is a shorter prefix of the same three lanes,
  // with the same starts, direction and terrain evidence. No retry on
  // missing/invalid proof, a road restriction, or non-vegetation solids.
  if(survey.vegetationOnlyBlock){
    const territory={...plan.territory,distanceM:15};
    const shortSurvey=wolfNativeCorridor(plan.territory.centre,plan.candidate,tiles);
    if(shortSurvey){
      const prefix=prove(territory,shortSurvey);
      if(prefix)return registered(territory,prefix,shortSurvey);
    }
  }
  return {status:"blocked" as const,evidence:measured(survey)};
}
