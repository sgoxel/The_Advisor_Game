import type {PropPhysicsProfile as Profile} from "./prop-physics-profile.ts";

/** A bounded yaw-only restoration shape: circular, balanced on its native
 * upright axis, nonfragile, and within the existing pilot height envelope. */
export function circularUprightProfile(p:Profile):boolean{
 return p.body==="dynamic"&&p.shape==="cylinder"&&!p.durability&&
  p.sizeM[0]===p.sizeM[2]&&p.sizeM[1]<=.88&&p.centerOfMassM[0]===0&&p.centerOfMassM[2]===0;
}
