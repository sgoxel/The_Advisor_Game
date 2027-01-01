/** Explicit map-focus street inspection, never a frame/query-time route
 * calculation. Uses the existing immutable nearby-owner buckets and precise
 * native segment picker. Macro-aligned edges retain their separate authority. */
import {WORLD_SEED} from "./config.ts";
import {nearbyPlaces} from "./geography.ts";
import {greatCircleDistance,sourceToLonLat,positionToEnu} from "./planet.ts";
import {settlementExteriorFor} from "./settlement-exterior.ts";
import {pickNativeLocalRoad,type LocalRoadPick} from "./native-local-road-selection.ts";
import type {SourcePoint,Edge} from "./route-obstacle-delta.ts";
export type LocalRoadControlState={state:"ready";edge:Edge;blocked:boolean}|
  {state:"read-only"|"none"|"ambiguous"|"shared-road"|"invalid"};
export function nativeRoadAtMapFocus(point:SourcePoint):LocalRoadPick{
 if(!Number.isFinite(point.x)||!Number.isFinite(point.z))return {state:"invalid"};
 const origin={...sourceToLonLat(point.x,point.z),elevation:0};
 // Broad, conservative physical planning envelopes. The exact <=3m picker
 // still owns the decision. Refuse excessive local ambiguity, not a truncate.
 const owners=nearbyPlaces(point.x,point.z).filter(p=>(p.kind==="city"||p.kind==="village")&&
   greatCircleDistance(origin,p.canonicalPosition)<=3500);
 if(owners.length>8)return {state:"invalid"};
 const plans=owners.map(p=>({owner:p.code,streets:settlementExteriorFor(p).streets}));
 return pickNativeLocalRoad(WORLD_SEED,plans,point,p=>{
   const q=positionToEnu({...sourceToLonLat(p.x,p.z),elevation:0},origin);
   return {eastM:q.east,northM:q.north};
 });
}
