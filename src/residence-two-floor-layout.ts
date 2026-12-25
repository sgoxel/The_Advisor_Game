import type {ResidenceRoomPlan,RoomPartition} from "./residence-room-plan.ts";
import type {ResidenceInteriorSource} from "./residence-interior-source.ts";
import type {ResidenceLayoutFacts} from "./residence-seeded-layout.ts";
import type {ResidenceShell} from "./residence-shell.ts";
type Rect=readonly [number,number,number,number];
/** Exact standard stock 2F envelope. Leave the existing right-hand flight and
 * both landings in one uninterrupted common hall; two west-side private
 * rooms per floor have their own leaves, none are a through-route. */
export function planTwoFloorResidenceRooms(seed:string,source:ResidenceInteriorSource,shell:ResidenceShell,facts:ResidenceLayoutFacts,alternate=0):readonly [ResidenceRoomPlan,ResidenceRoomPlan]|undefined{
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
  const partitions:RoomPartition[]=rooms.slice(1).map((r,i)=>{const mid=(r.near+r.far)/2;return {floor:level,doorKey:key+"/CONNECTION/0-"+(i+1),rooms:[common.id,r.id],axis:"x",z:plane,span:[r.near,r.far],opening:{left:mid-.5,right:mid+.5,height:2.1}};});
  const transfer=level===0?.70:flight.endZM+.55;
  const circulation:Rect[]=[[-.8,0,.8,d],[-.15,transfer-.50,w,transfer+.50]];
  return {layout:"circulation-rects",style:"I",rooms,partitions,circulation,solidWalls:[[-w,split-.06,plane,split+.06]]} satisfies ResidenceRoomPlan;
 });
 return [plans[0],plans[1]];
}
