import type {CaveMouthReceipt} from "./cave-mouth-approach.ts";
import type {CaveInteriorPlan} from "./cave-room-plan.ts";
import type {CaveCutVolume} from "./cave-vestibule-cut.ts";
import type {LocalRenderFrame} from "./render-frame.ts";
import {cavePortalFrame} from "./cave-runtime-packet.ts";
import {SUNKEN_STAIR_APERTURE_DEPTH_M,SUNKEN_STAIR_VERSION} from "./sunken-stair-approach.ts";

/** Only the non-contact background coverage draw needs this visibility aperture.
 * The exact native detail mesh was clipped with this same opening and its
 * collision packet; do not mask native detail triangles or arbitrary world points. */
export function sunkenApertureUniforms(mouth:CaveMouthReceipt,plan:CaveInteriorPlan,frame:LocalRenderFrame,opening:CaveCutVolume){
  if(plan.recipeVersion!==SUNKEN_STAIR_VERSION||plan.interiorId!==mouth.interiorId||
     opening.profile!=="sunken-stair"||opening.halfWidth!==Math.min(mouth.widthM*.5-.10,1.55)||
     opening.depth!==SUNKEN_STAIR_APERTURE_DEPTH_M||opening.halfWidth<=0)return;
  const basis=cavePortalFrame(mouth,frame);
  if(!basis)return;
  const a=basis.project(0,0,0),u=basis.local(a.x+1,a.z),v=basis.local(a.x,a.z+1);
  return {origin:new Float32Array([a.x,a.y,a.z,1]),inverse:new Float32Array([u.acrossM,v.acrossM,u.inwardM,v.inwardM]),
    bounds:new Float32Array([opening.halfWidth,0,opening.depth,0])};
}
export function guardSunkenAperture(u:NonNullable<ReturnType<typeof sunkenApertureUniforms>>,p:{x:number;z:number}){
  const dX=p.x-u.origin[0],dZ=p.z-u.origin[2],a=u.inverse[0]*dX+u.inverse[1]*dZ,b=u.inverse[2]*dX+u.inverse[3]*dZ;
  return u.origin[3]>.5&&Math.abs(a)<u.bounds[0]&&b>u.bounds[1]&&b<u.bounds[2];
}
