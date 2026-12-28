import type {FarmsteadPortalFeature} from "./farmstead-portal.ts";
import {INN_ROOF} from "./inn-roof-layout.ts";
export const INN_CLEAR_SHELL_HEIGHT=INN_ROOF.bottomM;
/** Native city front only, with the existing terrace centre lane preserved.
 * Side/rear, smaller village inns and blocked native terrain stay stock. */
export function innPortalEligible(f:FarmsteadPortalFeature){
 const e=f.serviceEntrance;
 return f.kind==="service"&&f.service==="inn"&&!f.fpsSupplement&&!!f.ownerId&&f.code.endsWith("/PLOT/INN")&&
  f.widthM===17&&f.depthM===19&&!!e&&[e.x,e.z,e.wallYaw,e.width,e.height].every(Number.isFinite)&&
  Math.abs(e.x)<=.65&&Math.abs(e.z-9.5)<1e-8&&Math.abs(e.wallYaw)<1e-8&&e.width===1.3&&e.height===2.2;
}
