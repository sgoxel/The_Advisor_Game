import type {FarmsteadPortalFeature} from "./farmstead-portal.ts";
import {facadeWindows} from "./street-lighting.ts";
import {residenceWallBands,type WallRect} from "./residence-window-plan.ts";
export const WATCHHOUSE_HEIGHT=4.7;
export function watchhousePortalEligible(f:FarmsteadPortalFeature):boolean{
 const e=f.serviceEntrance;
 return f.kind==="service"&&f.service==="guard-office"&&!f.fpsSupplement&&!!f.ownerId&&f.code.endsWith("/PLOT/GUARD-OFFICE")&&
   f.widthM===9&&f.depthM===10&&!!e&&[e.x,e.z,e.wallYaw,e.width,e.height].every(Number.isFinite)&&
   Math.abs(e.x)<=.9&&e.z===5&&e.wallYaw===0&&e.width===1.3&&e.height===2.2;
}
export function watchhouseFront(across:number){
 if(!Number.isFinite(across)||Math.abs(across)>.9)return;
 const windows=facadeWindows(9,10,4,1).filter(w=>w.yaw===0&&Math.abs(w.x-across)>=(w.width+1.3)/2+.18)
   .map(w=>({left:w.x-w.width/2,right:w.x+w.width/2,bottom:w.y,top:w.y+w.height} satisfies WallRect));
 const bands=residenceWallBands({left:-4.5,right:4.5,bottom:-.08,top:4.82},[...windows,{left:across-.65,right:across+.65,bottom:-.08,top:2.2}]);
 if(bands&&windows.length===2)return {bands,windows};
}
export type WatchhouseFixture=Readonly<{kind:"table"|"bench"|"chest";box:readonly [number,number,number,number,number,number]}>;
/** Only the actual main hall; the attached rear-right tower remains solid. */
export function watchhouseFixtures(left:number,right:number,far:number):readonly WatchhouseFixture[]{
 if(![left,right,far].every(Number.isFinite)||left>-3.3||right<3.3||far<9)return [];
 return [{kind:"table",box:[left+.6,0,2.55,left+2.2,.84,3.5]},{kind:"bench",box:[left+.72,0,3.85,left+2.05,.48,4.23]},
  {kind:"chest",box:[left+.55,0,7.6,left+1.75,.75,8.25]},{kind:"bench",box:[right-1.62,0,3.7,right-.48,.48,4.12]}];
}