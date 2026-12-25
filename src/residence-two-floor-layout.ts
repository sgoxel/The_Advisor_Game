import type {ResidenceRoomPlan,RoomPartition} from "./residence-room-plan.ts";
import type {ResidenceInteriorSource} from "./residence-interior-source.ts";
import type {ResidenceLayoutFacts} from "./residence-seeded-layout.ts";
import type {ResidenceShell} from "./residence-shell.ts";
type Rect=readonly [number,number,number,number];
export const TWO_FLOOR_TRANSFERS=[.70,.66,.62,.74,.78,.82] as const;
/** Exact standard stock 2F envelope. Leave the existing right-hand flight and
 * both landings in one uninterrupted common hall; two west-side private
 * rooms per floor have their own leaves, none are a through-route. */
export function planTwoFloorResidenceRooms(seed:string,source:ResidenceInteriorSource,shell:ResidenceShell,facts:ResidenceLayoutFacts,alternate=0,groundTransfer:number=.70):readonly [ResidenceRoomPlan,ResidenceRoomPlan]|undefined{
 if(!TWO_FLOOR_TRANSFERS.some(v=>v===groundTransfer))return;
 const id=facts.identity,outer=shell.floors[0]?.panels[0],flight=shell.stairs[0];
 if(!source.ownerId||id?.code!==source.ownerId||id.homeOwner!==id.code||!source.interiorId.endsWith("/"+id.homeBuilding)||!source.interiorId.startsWith(seed+"/")||
  source.authoredStoreys!==2||source.authoredRoomCount!==6||source.layoutHints?.houseType!=="large-house"||!source.hasUpperLeftWindowOpenings||source.halfWidthM!==4||source.halfDepthM!==5||source.authoredWallHeightM!==5.6||
  shell.storeys!==2||shell.roomPlan||shell.upperRoomPlan||!outer||!flight||flight.steps.length!==14||Math.abs(shell.clearHeightM-2.63)>.001||Math.abs(outer[0]+3.7)>.001||Math.abs(outer[3]-9)>.001||flight.opening[0]<2.40)return;
 let bits=2166136261;for(const c of JSON.stringify([seed,source.interiorId,id.role,facts.zone,source.layoutHints,"two-floor-programme-v1"]))bits=Math.imul(bits^c.charCodeAt(0),16777619);
 const plans=([0,1] as const).map(level=>{
  // Existing left apertures are at b1.6–2.4,3.6–4.4,5.6–6.4,7.6–8.4.
  // Both candidate partitions meet solid wall between glass, never a pane.
  const split=((bits>>level)&1)!==((alternate>>level)&1)?3:5,plane=-.9,w=3.7,d=9,key=source.interiorId+"/FLOOR/"+level;
  const common={id:key+"/OPEN-HALL",near:0,far:d,lateral:[plane,w] as const,purpose:"shared-living" as const};
  const frontPurpose=level===0?(id.role==="artisan"||id.role==="blacksmith"?"tool-storage":id.role==="merchant"||id.role==="trader"?"trade-storage":"storage"):"sleeping";
  const backPurpose=level===0?"wash":(id.role==="noble"?"wash":"sleeping");
  const rooms:ResidenceRoomPlan["rooms"]=[common,{id:key+"/PRIVATE-FRONT",near:0,far:split,lateral:[-w,plane],purpose:frontPurpose},{id:key+"/PRIVATE-BACK",near:split,far:d,lateral:[-w,plane],purpose:backPurpose}];
  // In a three-metre front room the centred old leaf sits inside the
  // folded exterior leaf lane. Keep the new 1m aperture farther inward.
  const partitions:RoomPartition[]=rooms.slice(1).map((r,i)=>{const mid=level===0&&i===0?Math.max(2,(r.near+r.far)/2):(r.near+r.far)/2;return {floor:level,doorKey:key+"/CONNECTION/0-"+(i+1),rooms:[common.id,r.id],axis:"x",z:plane,span:[r.near,r.far],opening:{left:mid-.5,right:mid+.5,height:2.1}};});
  const transfer=level===0?groundTransfer:flight.endZM+.55;
  const circulation:Rect[]=[[-.8,0,.8,d],[-.15,transfer-.50,w,transfer+.50]];
  return {layout:"circulation-rects",style:"I",rooms,partitions,circulation,solidWalls:[[-w,split-.06,plane,split+.06]]} satisfies ResidenceRoomPlan;
 });
 return [plans[0],plans[1]];
}

/** Exact previously admitted Fordhand upper-private pilot. Extend the stock
 * common landing without changing the witnessed sleeping door identity, x
 * plane, aperture or height. No other pilot enters this migration. */
export function fordhandSixRoomPlans(seed:string,source:ResidenceInteriorSource,stock:ResidenceShell,prior:ResidenceRoomPlan|undefined,facts:ResidenceLayoutFacts,alternate:number):readonly [ResidenceRoomPlan,ResidenceRoomPlan]|undefined{
 const actor="ADVISOR-0126-ALDERWICK/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/1/VILLAGE/0/RESIDENT/12";
 const home=seed+"/v5/F/0/0/1/0/"+actor.replace("/RESIDENT/","/RESIDENCE/");
 if(seed!=="ADVISOR-0126-ALDERWICK"||source.ownerId!==actor||source.interiorId!==home||facts.identity?.role!=="artisan"||
   prior?.layout!=="upper-private"||prior.rooms.length!==2||prior.partitions.length!==1)return;
 const [hall,oldSleep]=prior.rooms,[oldDoor]=prior.partitions;
 if(oldSleep.purpose!=="sleeping"||oldDoor.floor!==1||oldDoor.axis!=="x"||oldDoor.z!==-.9||
    oldDoor.opening.left!==6.15||oldDoor.opening.right!==7.15||oldDoor.opening.height!==2.1||
    oldDoor.rooms[0]!==hall.id||oldDoor.rooms[1]!==oldSleep.id)return;
 const plans=planTwoFloorResidenceRooms(seed,source,stock,facts,alternate,.66);
 if(!plans)return;const [ground,upper]=plans,[common,front,back]=upper.rooms,[frontDoor,backDoor]=upper.partitions;
 // The exact split at five metres ends between existing left window panes.
 // The original sleeping aperture stays in the rear, spanning its own wall.
 if(front.far!==5||back.near!==5||common.id!==hall.id||!frontDoor||!backDoor)return;
 const sleep={...back,id:oldSleep.id,purpose:"sleeping" as const};
 const frontRoom={...front,purpose:"wash" as const};
 const doors=[{...frontDoor,doorKey:backDoor.doorKey,rooms:[hall.id,frontRoom.id] as const},
  {...oldDoor,span:[sleep.near,sleep.far] as const,rooms:[hall.id,sleep.id] as const}];
 const transfer=ground.circulation?.[1];
 if(!transfer||ground.circulation?.length!==2)return;
 // This actual rotated Fordhand stair permits lateral ground transfer at
 // .66m, not the generic .70m. Preserve the .50m half-width walk strip.
 const [groundFront,groundBack]=ground.partitions;
 if(!groundFront||!groundBack||groundFront.axis!=="x"||groundFront.z!==-.9||groundFront.opening.left!==1.5||groundFront.opening.right!==2.5)return;
 // The opened exterior leaf folds inward beside the first new private room.
 // Keep its new private doorway one half metre farther into the same room.
 // The old 1..2m opening overlaps the real exterior leaf's swept body lane.
 const fordGround={...ground,circulation:[ground.circulation![0],[transfer[0],.16,transfer[2],1.16] as const]};
 return [fordGround,{...upper,rooms:[common,frontRoom,sleep],partitions:doors}];
}
