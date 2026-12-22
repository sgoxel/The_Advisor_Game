/** A deterministic, capped kinematic hinge. Angles are degrees, metres in
 * the doorway plane; positive opens towards increasing authored depth. */
export const ROOM_HINGE_OPEN_DEG = 86;
export const ROOM_HINGE_LIMIT_DEG = 105;
export const ROOM_HINGE_OPEN_SECONDS = .30;
export type HingePoint = Readonly<{x:number;z:number}>;
export type RoomHinge = Readonly<{angle:number;target:number}>;
export const startRoomHinge=(inward:number,doorDepth:number):RoomHinge=>
  ({angle:0,target:inward<doorDepth?ROOM_HINGE_OPEN_DEG:-ROOM_HINGE_OPEN_DEG});

export function rotateRoomLeaf<T extends HingePoint>(p:T,pivot:HingePoint,angle:number):T{
  const t=angle*Math.PI/180,c=Math.cos(t),s=Math.sin(t),x=p.x-pivot.x,z=p.z-pivot.z;
  return {...p,x:pivot.x+c*x+s*z,z:pivot.z-s*x+c*z};
}
function leafDistance(a:number,b:number,angle:number,length:number){
  const t=angle*Math.PI/180,c=Math.cos(t),s=Math.sin(t);
  const lever=Math.max(0,Math.min(length,a*c+b*s));
  return {gap:Math.hypot(a-lever*c,b-lever*s),lever,tx:-s,tz:c};
}
export function advanceRoomHinge(state:RoomHinge,seconds:number,
  player:Readonly<{across:number;depth:number;dx:number;dz:number;radius:number}>,length:number):RoomHinge{
  if(!Number.isFinite(seconds)||seconds<=0||!Number.isFinite(length)||length<=0)return state;
  const dt=Math.min(seconds,1/15),sign=Math.sign(state.target);
  if(!sign)return state;
  const old=leafDistance(player.across,player.depth,state.angle,length);
  let target=state.target;
  const push=sign*(player.dx*old.tx+player.dz*old.tz);
  if(Math.abs(state.angle)>=ROOM_HINGE_OPEN_DEG-1 && old.lever>=.17 && push>.12 &&
      old.gap<=player.radius+.065){
    target=sign*Math.min(ROOM_HINGE_LIMIT_DEG,Math.max(Math.abs(target),Math.abs(state.angle)+push*dt*116));
  }
  const speed=Math.abs(state.angle)<ROOM_HINGE_OPEN_DEG?ROOM_HINGE_OPEN_DEG/ROOM_HINGE_OPEN_SECONDS:116;
  const delta=target-state.angle,angle=state.angle+Math.sign(delta)*Math.min(Math.abs(delta),speed*dt);
  const next=leafDistance(player.across,player.depth,angle,length);
  // Never sweep the leaf towards an occupied capsule. Let the existing
  // swept collider reject player motion until a legal angle is reached.
  if(next.gap<player.radius+.04&&next.gap<old.gap-1e-5)return {angle:state.angle,target};
  return {angle,target};
}
