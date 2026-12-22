import type { CaveInteriorPlan } from "./cave-room-plan.ts";
import { cavePortalFrame } from "./cave-runtime-packet.ts";
import type { CaveMouthReceipt } from "./cave-mouth-approach.ts";
import type { LocalRenderFrame } from "./render-frame.ts";
import { SUNKEN_STAIR_VERSION } from "./sunken-stair-approach.ts";

import {STAIR_SKIRT_VERTICAL_NORMAL_Y,STAIR_SKIRT_GROUND_GAP_M} from "./sunken-skirt-rules.ts";
const safeBox=(plan:CaveInteriorPlan)=>{
  const rows=plan.rooms;
  if(!rows.length||rows.some(r=>![r.point[0],r.point[1],r.radiusM].every(Number.isFinite)||r.radiusM<0))return;
  const lo=Math.min(...rows.map(r=>r.point[0]-r.radiusM)),hi=Math.max(...rows.map(r=>r.point[0]+r.radiusM));
  const end=Math.max(...rows.map(r=>r.point[1]+r.radiusM));
  // The outward half of the actual doorway is never masked.
  if(lo< -15||hi>15||end>45||lo>=hi||end<1)return;
  return new Float32Array([lo,hi,.08,end]);
};

/** Pure projection for a render-only guard, never part of native support.
 * Keeps the world render frame rather than assuming the physics frame origin. */
export function sunkenSkirtUniforms(mouth:CaveMouthReceipt,plan:CaveInteriorPlan,frame:LocalRenderFrame){
  if(plan.recipeVersion!==SUNKEN_STAIR_VERSION||plan.interiorId!==mouth.interiorId)return;
  const basis=cavePortalFrame(mouth,frame),box=safeBox(plan);
  if(!basis||!box)return;
  const a=basis.project(0,0,0),u=basis.local(a.x+1,a.z),v=basis.local(a.x,a.z+1);
  return {origin:new Float32Array([a.x,a.y,a.z,1]),
    inverse:new Float32Array([u.acrossM,v.acrossM,u.inwardM,v.inwardM]),box};
}
export function guardSunkenSkirt(u:NonNullable<ReturnType<typeof sunkenSkirtUniforms>>,p:{x:number;y:number;z:number},normalY:number){
  const dX=p.x-u.origin[0],dZ=p.z-u.origin[2];
  const a=u.inverse[0]*dX+u.inverse[1]*dZ,b=u.inverse[2]*dX+u.inverse[3]*dZ;
  return u.origin[3]>.5&&Math.abs(normalY)<STAIR_SKIRT_VERTICAL_NORMAL_Y&&p.y<u.origin[1]-STAIR_SKIRT_GROUND_GAP_M&&
    a>u.box[0]&&a<u.box[1]&&b>u.box[2]&&b<u.box[3];
}
