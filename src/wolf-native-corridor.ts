import {nativeLandCorridor,requiredNativeLandTiles,type CorridorPoint,type NativeCorridorTile} from "./native-land-corridor.ts";
import type {WildWolfPack} from "./wild-wolf-pack.ts";
import {WOLF_ROUTE_RADIUS_M} from "./wild-wolf-pack.ts";
import {wildWolfModel,type WolfPose,type WolfTier} from "./wild-wolf-model.ts";
export type WolfNativeTile=NativeCorridorTile;
function modelEnvelope(){
  let r=0,h=0;
  const tiers: WolfTier[]=["hero","close"], poses: WolfPose[]=["stand","watch","walk-a","walk-b","run-a","run-b"];
  for(const tier of tiers)for(const pose of poses){
    const {positions}=wildWolfModel(tier,pose);
    for(let i=0;i<positions.length;i+=3){
      r=Math.max(r,Math.hypot(positions[i],positions[i+2]));
      h=Math.max(h,positions[i+1]);
    }
  }
  return {r,h};
}
const envelope=modelEnvelope();
const profile=Object.freeze({radiusM:WOLF_ROUTE_RADIUS_M,bodyRadiusM:envelope.r,bodyHeightM:envelope.h,
 maxGrade:Math.tan(22*Math.PI/180),maxSpacingM:.5201});
export function wolfRequiredNativeTiles(pack:WildWolfPack){return requiredNativeLandTiles(pack.members.map(m=>m.lane));}
export function wolfNativeCorridor(origin:CorridorPoint,pack:WildWolfPack,supplied:readonly WolfNativeTile[]){
 return nativeLandCorridor(origin,pack.members.map(m=>m.lane),supplied,profile);
}
