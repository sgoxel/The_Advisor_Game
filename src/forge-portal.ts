import type {FarmsteadPortalFeature} from "./farmstead-portal.ts";
/** Bounded stock 13x12m blacksmith workshop, true central front entrance.
 * Other side/corner door profiles retain opaque scenery until proved. */
export const FORGE_CLEAR_SHELL_HEIGHT=4.05;
export function forgePortalEligible(f:FarmsteadPortalFeature):boolean{
 const e=f.serviceEntrance;
 return f.kind==="service"&&f.service==="blacksmith"&&!f.fpsSupplement&&!!f.ownerId&&f.code.endsWith("/PLOT/BLACKSMITH")&&
   f.widthM===13&&f.depthM===12&&!!e&&[e.x,e.z,e.wallYaw,e.width,e.height].every(Number.isFinite)&&
   Math.abs(e.x)<=.9&&Math.abs(e.z-6)<1e-8&&Math.abs(e.wallYaw)<1e-8&&e.width===1.3&&e.height===2.2;
}
export type ForgeFixture=Readonly<{kind:"anvil"|"bench"|"coal-box";box:readonly [number,number,number,number,number,number]}>;
/** All three fixed props are clear of the portal aisle and stock front-left
 * forge. These bounds own actual drawn geometry and native contact together. */
export function forgeFixtures(left:number,right:number,far:number):readonly ForgeFixture[]{
 if(![left,right,far].every(Number.isFinite)||left>-5.3||right<5.3||far<11.6)return [];
 return [
   {kind:"anvil",box:[left+.9,0,4.4,left+2.1,.92,5.2]},
   {kind:"bench",box:[right-2.2,0,3.8,right-.55,.90,4.75]},
   {kind:"coal-box",box:[right-1.45,0,7.1,right-.55,.70,8]},
 ];
}
