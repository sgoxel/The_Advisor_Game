import { sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { wrapSourceX } from "./planet.ts";
import { INSPECTION_BODY } from "./inspection-locomotion.ts";
import { gateClearHalfWidth, SETTLEMENT_GATE_WIDTH_M } from "./settlement-gate-geometry.ts";

type Point={x:number;z:number};
// Existing reserved .6m square footprint contains the .12m real pole;
// circumscribed radius protects its entirety at any source yaw, plus .05m.
const LAMP_RESERVE_M=.3*Math.SQRT2+.05;
const BODY_PROJECTION_M=INSPECTION_BODY.radiusM*Math.SQRT2+.05;
const local=(point:Point,origin:Point,yaw:number)=>{
 const metric=sourceUnitsPerMetreAt(origin.z),x=wrapSourceX(point.x-origin.x)/metric.x,
  z=(point.z-origin.z)/metric.z,c=Math.cos(yaw),s=Math.sin(yaw);
 return {x:x*c-z*s,z:x*s+z*c};
};
const nearRect=(x:number,z:number,halfW:number,lowZ:number,highZ:number)=>
 Math.hypot(Math.max(0,Math.abs(x)-halfW),Math.max(0,lowZ-z,z-highZ))<=LAMP_RESERVE_M;
/** Native path centre/yaw/width/length, in real physical metres. */
export function lampEntranceRectBlocked(point:Point,path:Point&{yawRad:number},widthM:number,lengthM:number){
 const {x,z}=local(point,path,path.yawRad);
 return nearRect(x,z,widthM/2,-lengthM/2,lengthM/2);
}
/** Existing physical wall opening: standing body can clear leaf/jamb even
 * when a close street does not produce a long visible gravel path. */
export function lampDoorLandingBlocked(point:Point,door:Point,yaw:number,widthM:number){
 const {x,z}=local(point,door,yaw);
 return nearRect(x,z,widthM/2+BODY_PROJECTION_M,0,2*BODY_PROJECTION_M);
}
/** Keep actual gate aperture clear across the stock 3m proximity zone,
 * rather than merely protecting a circle around its centre. */
export function lampGateCorridorBlocked(point:Point,gate:Point,yaw:number){
 const {x,z}=local(point,gate,yaw);
 return nearRect(x,z,gateClearHalfWidth(SETTLEMENT_GATE_WIDTH_M),-3,3);
}
