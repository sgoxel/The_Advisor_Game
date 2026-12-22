import type {CaveInteriorPlan} from "./cave-room-plan.ts";

/** The first connected room is deliberately treated as the entrance hall,
 * including its far wall. With several entrance branches, protect them all. */
export function undergroundEntranceEnd(plan:CaveInteriorPlan):number|undefined {
  const mouth=plan.rooms.find(room=>room.id===plan.entranceId);
  if(!mouth)return;
  let far=mouth.point[1]+mouth.radiusM, found=false;
  for(const link of plan.links){
    const next=link.from===mouth.id?link.to:link.to===mouth.id?link.from:undefined;
    if(!next)continue;
    const room=plan.rooms.find(section=>section.id===next);
    if(!room)continue;
    found=true;
    far=Math.max(far,room.point[1]+room.radiusM);
  }
  if(found&&Number.isFinite(far)&&far>0)return far;
}

export function pauseSurfacePresentation(physicalUnderground:boolean,inwardM:number,
 entranceEndM:number|undefined,wasPaused:boolean):boolean {
  if(!physicalUnderground||entranceEndM===undefined||!Number.isFinite(inwardM))return false;
  // Warm before reaching the hall on return; never pause inside it.
  return inwardM>entranceEndM+(wasPaused?.15:.65);
}