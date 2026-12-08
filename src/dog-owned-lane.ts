import type { CampaignRecord } from "./campaign.ts";
import { dogVerifiedDryFrontage } from "./dog-dry-frontage.ts";
import { currentDogForOwnedFrontage } from "./dog-initial-ownership.ts";
import { dogEmittedObstacleGuard, type DogSceneTile } from "./dog-scene-occupancy.ts";
import { dogEmittedGradeGuard } from "./dog-terrain-evidence.ts";
import { sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { wrapSourceX } from "./planet.ts";
import type { DogPoint } from "./domestic-dog.ts";
import { places } from "./geography.ts";
import type { featuresFor } from "./world.ts";
import { domesticDogForSettlementHome, ownedDogFrontageLane } from "./world-domestic-dog.ts";

const canonicalPlaces=new Map(places.map(place=>[place.id,place]));

/** Resolve actual initial/registered ownership into one fixed lane, with
 * independent frontage, water, grade and rendered collision facts. Call only
 * when a complete real halo is available, not per render frame. */
export function resolveOwnedDogLane(campaign: CampaignRecord, placeId: string, index: number, tick: number,
  features: ReturnType<typeof featuresFor>, surveyed: readonly DogSceneTile[],
  registry?: Parameters<typeof currentDogForOwnedFrontage>[4]) {
  const place=canonicalPlaces.get(placeId);
  if(!place)return null;
  const lane=ownedDogFrontageLane(place,index,features);
  if(!lane)return null;
  const record=currentDogForOwnedFrontage(campaign,{placeId:place.id,index},tick,features,registry);
  if(!record)return null;
  const rendered=dogEmittedObstacleGuard(lane.home,surveyed);
  if(!rendered)return null;
  const grade=dogEmittedGradeGuard(lane.home);
  if(!grade)return null;
  const certifies=(a:DogPoint,b:DogPoint,radius:number)=>
    lane.fits(a,b,radius)&&dogVerifiedDryFrontage(a,b,radius)&&grade(a,b,radius)&&rendered(a,b,radius);
  const [start,end]=lane.route, scale=sourceUnitsPerMetreAt(start.z),
    dx=wrapSourceX(end.x-start.x),dz=end.z-start.z,length=Math.hypot(dx/scale.x,dz/scale.z);
  // Traverse this single predetermined candidate from the doorstep exactly
  // once. Stop at the first unproved leg; never skip scenery or try a detour.
  const count=Math.ceil(length/.5);
  if(!(count>=6&&count<=17))return null;
  const route:DogPoint[]=[start];
  for(let i=1;i<=count;i++){
    const next=i===count?end:{x:wrapSourceX(start.x+dx*i/count),z:start.z+dz*i/count};
    if(!certifies(route.at(-1)!,next,.45))break;
    route.push(next);
  }
  const last=route.at(-1)!;
  if(Math.hypot(wrapSourceX(last.x-start.x)/scale.x,(last.z-start.z)/scale.z)<3)return null;
  return domesticDogForSettlementHome(place,index,record,route,certifies);
}
