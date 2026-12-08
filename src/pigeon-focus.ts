import {nearbyPlaces} from "./geography.ts";
import {greatCircleDistance,sourceToLonLat} from "./planet.ts";
import type {PigeonFlock} from "./settlement-pigeons.ts";

export const PIGEON_DETAIL_LIMIT_M=38;
const SETTLEMENT_LOOKUP_M=850;

/** A lookup key, not a habitat or spawn choice. No world generation occurs here. */
export function pigeonSettlementNear(x:number,z:number):string|null{
  if(!Number.isFinite(x)||!Number.isFinite(z))return null;
  const focus=sourceToLonLat(x,z);
  let nearest:string|null=null,limit=SETTLEMENT_LOOKUP_M;
  for(const p of nearbyPlaces(x,z)){
    if(p.kind!=="village" && p.kind!=="city")continue;
    const d=greatCircleDistance(focus,p.canonicalPosition);
    if(d<limit || (d===limit && nearest!==null && p.code<nearest)){
      nearest=p.code;limit=d;
    }
  }
  return nearest;
}

export function pigeonFlockInView(flock:PigeonFlock|null,x:number,z:number,halfHeightM:number){
  if(!flock || !Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(halfHeightM) ||
      halfHeightM<=0 || halfHeightM>=PIGEON_DETAIL_LIMIT_M)return null;
  return greatCircleDistance(sourceToLonLat(x,z),flock.roost.origin)<=halfHeightM*1.85+7.5?flock:null;
}
