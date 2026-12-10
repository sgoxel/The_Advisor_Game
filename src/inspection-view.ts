import {beginInspection,INSPECTION_BODY,INSPECTION_CROUCH,type InspectionCollision,type InspectionPose} from "./inspection-locomotion.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE,SOURCE_PRESENTATION_POLE_DISTANCE as POLE} from "./planet.ts";
import {LocalRenderFrame} from "./render-frame.ts";
import {tileAt,tileForPosition,type Tile} from "./world.ts";

// PlayCanvas uses the vertical angle for this camera. Keep the FPS-only
// lens separate from the top-down camera settings.
export const INSPECTION_LENS = Object.freeze({nearM:.08, farM:60, fov:124});
const offsets:ReadonlyArray<readonly [number,number]>=[[0,0],[-.5,0],[.5,0],[0,-.5],[0,.5],
  [-.8,-.8],[.8,-.8],[-.8,.8],[.8,.8]];
export function inspectionEntry(yaw:number,world:InspectionCollision):InspectionPose|undefined {
  for(const [x,z] of offsets){
    const pose=beginInspection(x,z,yaw,world);
    if(pose)return {...pose,pitch:-7*Math.PI/180};
  }
}
export function inspectionTile(x:number,z:number):Tile|undefined{
  if(!Number.isFinite(x)||!Number.isFinite(z)||Math.abs(z)>=POLE)return;
  try{return tileForPosition(x,z);}catch{return;}
}
export function inspectionHalo(tile:Tile):Tile[]|undefined{
  const tiles:Tile[]=[], side=2**tile.level;
  if(tile.z<=0||tile.z>=side-1||side<3||tile.minZ-tile.size< -POLE||tile.minZ+tile.size*2>POLE)return;
  for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++)
    tiles.push(tileAt(tile.level,(tile.x+dx+side)%side,tile.z+dz));
  if(new Set(tiles.map(t=>t.key)).size===9)return tiles;
}
export function inspectionViewPoint(frame:LocalRenderFrame,pose:InspectionPose,aheadM=0){
  const {feet,yaw}=pose;
  return frame.renderToSource((feet.x+Math.sin(yaw)*aheadM)/SCALE,(feet.z-Math.cos(yaw)*aheadM)/SCALE);
}
// Prioritize the adjacent collision halo before a walking substep reaches a
// seam. Near a corner the four possible next centres need at most 16 tiles.
export function inspectionNearCandidates(frame:LocalRenderFrame,pose:InspectionPose):Tile[]{
  const out=new Map<string,Tile>();
  for(const [dx,dz] of [[0,0],[-2.2,-2.2],[-2.2,2.2],[2.2,-2.2],[2.2,2.2]]){
    const p=frame.renderToSource((pose.feet.x+dx)/SCALE,(pose.feet.z+dz)/SCALE);
    const center=inspectionTile(p.x,p.z);
    for(const t of (center&&inspectionHalo(center))??[])out.set(t.key,t);
  }
  return [...out.values()];
}
export function inspectionViewLine(frame:LocalRenderFrame,pose:InspectionPose) {
  const eyeHeightM=pose.crouched?INSPECTION_CROUCH.eyeHeightM:INSPECTION_BODY.eyeHeightM;
  return {
    eye:inspectionViewPoint(frame,pose),
    look:inspectionViewPoint(frame,pose,Math.cos(pose.pitch)*4),
    eyeM:pose.feet.y+eyeHeightM,
    lookM:pose.feet.y+eyeHeightM+Math.sin(pose.pitch)*4,
  };
}
// Some browsers report the unlocked cursor's recenter as a large first
// relative motion after capture. Ignore just that transition, not look input.
export function inspectionRecenterMotion(samples:number,x:number,y:number):boolean{
  return samples<=2&&(Math.abs(x)>200||Math.abs(y)>200);
}
export function inspectionStreamRefresh(anchor:InspectionPose|undefined,next:InspectionPose):boolean{
  if(!anchor)return true;
  const delta=next.yaw-anchor.yaw;
  const angle=Math.abs(Math.atan2(Math.sin(delta),Math.cos(delta)));
  return angle>=Math.PI/8||Math.hypot(next.feet.x-anchor.feet.x,next.feet.z-anchor.feet.z)>=1;
}
