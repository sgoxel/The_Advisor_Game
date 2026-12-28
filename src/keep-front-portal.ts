/** Native stock 15x13m three-floor keep frontage only. The authored radial
 * entrance may lie inside the .45m wall; retain its actual across coordinate
 * and project onto the existing front plane. No new plot or owner. */
import {isValidSeedCode} from "./config.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {wrapSourceX} from "./planet.ts";
export type KeepFrontFeature=Readonly<{kind:string;code:string;x:number;z:number;yawRad?:number;widthM?:number;depthM?:number;entranceX?:number;entranceZ?:number;ownerId?:string;fpsSupplement?:boolean}>;
export function stockKeepFrontProjection(seed:string,f:KeepFrontFeature){
 if(!isValidSeedCode(seed)||f.kind!=="keep"||f.ownerId||f.fpsSupplement||f.widthM!==15||f.depthM!==13||
   !f.code.startsWith(seed+"/")||!f.code.endsWith("/PLOT/KEEP")||!f.code.includes("/"+seed+"/v4/CONT/")||
   ![f.x,f.z,f.yawRad,f.entranceX,f.entranceZ].every(Number.isFinite))return;
 const u=sourceUnitsPerMetreAt(f.z),s=Math.sin(f.yawRad!),c=Math.cos(f.yawRad!),ex=wrapSourceX(f.entranceX!-f.x)/u.x,ez=(f.entranceZ!-f.z)/u.z;
 const across=ex*c-ez*s,inward=6.5-(ex*s+ez*c);
 // Door must remain safely between actual solid front turrets, and the raw
 // native source must intersect the real masonry thickness, never a side/rear.
 if(Math.abs(across)>2.2||inward<-.025||inward>.45)return;
 return {x:wrapSourceX(f.x+(across*c+6.5*s)*u.x),z:f.z+(-across*s+6.5*c)*u.z,across,inward};
}
