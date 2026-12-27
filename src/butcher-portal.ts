import type {FarmsteadPortalFeature} from "./farmstead-portal.ts";
import {isValidSeedCode} from "./config.ts";
// Existing rectangular butcher facade, actual bounded front doorway. Other
// orientations remain opaque until their matching shell/route is certified.
// Native feature/actor authority, not a named place or seed allowlist.
export const BUTCHER_CLEAR_SHELL_HEIGHT=3.95;
export function butcherPortalEligible(f:FarmsteadPortalFeature):boolean{
 const e=f.serviceEntrance;
 if(f.kind!=="service"||f.service!=="butcher"||f.fpsSupplement||f.widthM!==10||f.depthM!==11||!e||
   ![e.x,e.z,e.wallYaw,e.width,e.height].every(Number.isFinite)||Math.abs(e.wallYaw)>1e-8||Math.abs(e.z-5.5)>1e-8||Math.abs(e.x)>.9||e.width!==1.3||e.height!==2.2)return false;
 const owner=/^(.*)\/RESIDENT\/(0|[1-9]\d*)$/.exec(f.ownerId??"");
 if(!owner)return false;
 const seed=owner[1].split("/")[0];
 return isValidSeedCode(seed)&&f.code.startsWith(seed+"/")&&f.code.endsWith("/"+owner[1]+"/PLOT/BUTCHER");
}
export type ButcherFixture=Readonly<{kind:"counter"|"block"|"rack";box:readonly[number,number,number,number,number,number]}>;
export function butcherFixtures(left:number,right:number,far:number):readonly ButcherFixture[]{
 if(![left,right,far].every(Number.isFinite)||left>-3.8||right<3.8||far<10.6)return [];
 return [
  {kind:"counter",box:[left+.45,0,2.65,left+1.35,.95,5.0]},
  {kind:"block",box:[right-1.30,0,4.1,right-.5,.84,4.9]},
  {kind:"rack",box:[right-1.35,0,7.0,right-.55,1.72,9.5]},
 ];
}
