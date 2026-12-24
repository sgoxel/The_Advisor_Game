import type {RoomPartition} from "./residence-room-plan.ts";
type Position=Readonly<{acrossM:number;inwardM:number}>;
type Rect=readonly [number,number,number,number];
/** A proper local rotation (not reflection). Tangent increases from the
 * left jamb; normal is authored depth for Z walls, negative X for X walls.
 * Existing Z portals have exactly their historic coordinate and angle. */
export function roomDoorCoordinates(portal:RoomPartition,p:Position){
 return portal.axis==="x"?{along:p.inwardM,normal:-p.acrossM,plane:-portal.z}:
   {along:p.acrossM,normal:p.inwardM,plane:portal.z};
}
export function roomDoorPoint(portal:RoomPartition,along:number,normalOffset:number){
 return portal.axis==="x"?{x:portal.z-normalOffset,z:along}:{x:along,z:portal.z+normalOffset};
}
export function roomDoorRect(portal:RoomPartition,along0:number,along1:number,normal0:number,normal1:number):Rect{
 return portal.axis==="x"?[portal.z-normal1,along0,portal.z-normal0,along1]:
   [along0,portal.z+normal0,along1,portal.z+normal1];
}
export function roomDoorPlayer(portal:RoomPartition,p:Position,probe:Position,radius:number){
 const a=roomDoorCoordinates(portal,p),b=roomDoorCoordinates(portal,probe);
 return {across:a.along-portal.opening.left,depth:a.normal-a.plane,dx:(b.along-a.along)*10,dz:(b.normal-a.normal)*10,radius};
}
/** Match the ordinary E-key or aimed tap offer on the actual doorway plane.
 * Caller still verifies native current ownership and swept same-side contact. */
export function roomDoorApproach(portal:RoomPartition,p:Position,ahead?:Position,pitch=0){
 const c=roomDoorCoordinates(portal,p),centre=(portal.opening.left+portal.opening.right)/2,
   side=c.normal<c.plane?-1:1,distance=Math.hypot(c.along-centre,c.normal-c.plane);
 if(distance>1.6||Math.abs(c.along-centre)>.63)return;
 if(ahead){const next=roomDoorCoordinates(portal,ahead),direction=next.normal-c.normal;
  if(Math.abs(direction)<.05||Math.abs(pitch)>.80)return;
  const t=(c.plane-c.normal)/direction,cross=c.along+(next.along-c.along)*t;
  if(t<=0||t>1.75||cross<portal.opening.left||cross>portal.opening.right)return;
 }
 return {distance,target:roomDoorPoint(portal,centre,side*.52)};
}

/** One authoritative interior offer for either display or action. When a
 * camera ray is present, never fall back to the nearer door behind the player.
 * The caller still owns the exact active room/native swept contact. */
export function selectReachableRoomDoor(partitions:readonly RoomPartition[],player:Position,
 ahead:Position|undefined,pitch:number,opened:(key:string)=>boolean,clear:(point:{x:number;z:number})=>boolean){
 let result:{doorKey:string;distance:number}|undefined;
 for(const portal of partitions){
   if(opened(portal.doorKey))continue;
   const approach=roomDoorApproach(portal,player,ahead,pitch);
   if(!approach||(result&&approach.distance>=result.distance)||!clear(approach.target))continue;
   result={doorKey:portal.doorKey,distance:approach.distance};
 }
 return result;
}
