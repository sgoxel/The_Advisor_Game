import {someCanonicalPlaceWithin} from './geography.ts';
import {settlementExteriorFor} from './settlement-exterior.ts';
import type {LonLat} from './planet.ts';
/** Same exclusion for terrestrial herbivores, only queried on dry natural ground.
 * Keep species-specific terrain, footprint, water and slope decisions outside. */
export function outsideWildlifeSettlement(point:LonLat):boolean{
 return !someCanonicalPlaceWithin(point,3500,(place,distance)=>distance<=settlementExteriorFor(place).radiusM*1.4+40);
}
