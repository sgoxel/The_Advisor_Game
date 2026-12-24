import {DEFAULT_GRAPHICS} from "./graphics-preferences.ts";
import type {FocusFootprint,FocusPlane} from "./focus-locomotion.ts";
import {beginInspection,INSPECTION_BODY,INSPECTION_CROUCH,type InspectionCollision,type InspectionPose} from "./inspection-locomotion.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE,SOURCE_PRESENTATION_POLE_DISTANCE as POLE,wrapSourceX} from "./planet.ts";
import {LocalRenderFrame} from "./render-frame.ts";
import {tileAt,tileForPosition,type Tile,type View} from "./world.ts";

// At a 16:9 viewport, this vertical angle yields exactly 90 degrees horizontally.
// Keep the desktop vertical angle fixed on resize.
const DESKTOP_FOV_Y_DEG = 2 * Math.atan(9 / 16) * 180 / Math.PI;
// The pre-existing 60 m budget still owns close scene queries and shadows.
export const INSPECTION_LENS = Object.freeze({nearM:.08, farM:60});
/** Rotation-invariant terrain-only footprint for the current frustum.
 * The bounded coarse selector still owns its resolution and tile budget. */
export function inspectionTerrainCoverageView(eye:{x:number;z:number}, aspect:number, pixels:number,
  touch=false, farM:number=DEFAULT_GRAPHICS.distanceM):View {
  const slope = Math.tan(inspectionVerticalFov(touch,aspect) * Math.PI / 360);
  const radius = farM * Math.hypot(1, slope, slope * aspect);
  return { ...eye, halfHeight:radius/SCALE, aspect:1, pixels,
    yaw:0, elevationAngle:Math.PI/2, cameraSideReach:0 };
}
export function inspectionVerticalFov(touch = false, aspect = 16/9): number {
  if(!touch)return DESKTOP_FOV_Y_DEG;
  if(!Number.isFinite(aspect)||aspect<=0)return 124;
  // Derive vertical framing from a fixed 90° horizontal lens in landscape.
  if(aspect>1)return 2*Math.atan(1/aspect)*180/Math.PI;
  if(aspect===1)return 124;
  // Aim for 90° horizontally in portrait, but cap the vertical
  // angle on unusually tall screens instead of stretching toward 180°.
  return Math.max(124,Math.min(130,2*Math.atan(1/aspect)*180/Math.PI));
}
const offsets:ReadonlyArray<readonly [number,number]>=[[0,0],[-.5,0],[.5,0],[0,-.5],[0,.5],
  [-.8,-.8],[.8,-.8],[-.8,.8],[.8,.8]];
export function inspectionEntry(yaw:number,world:InspectionCollision,
  outside:(x:number,z:number)=>boolean=()=>true):InspectionPose|undefined {
  for(const [x,z] of offsets){
    if(!outside(x,z))continue;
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
/** Horizontal projection of the rendered perspective cone, including air and
 * relief. Scene queries still use their own caps and surface certificates. */
export function inspectionGroundFocus(frame: LocalRenderFrame, pose: InspectionPose, aspect: number,
  buffer: Pick<FocusFootprint, "entryBufferM" | "exitBufferM">, touch = false) {
  const eye = inspectionViewPoint(frame, pose);
  const sy = Math.sin(pose.yaw), cy = Math.cos(pose.yaw);
  const height = INSPECTION_LENS.farM * Math.tan(inspectionVerticalFov(touch,aspect) * Math.PI / 360);
  const width = height * aspect;
  const middle = INSPECTION_LENS.farM * Math.cos(pose.pitch), spread = height * Math.sin(pose.pitch);
  const points = [{ x: 0, y: 0 }];
  for (const lateral of [-width, width]) for (const forward of [middle - spread, middle + spread]) {
    const point = frame.renderToSource((pose.feet.x + lateral * cy + forward * sy) / SCALE,
      (pose.feet.z + lateral * sy - forward * cy) / SCALE);
    points.push({ x: wrapSourceX(point.x - eye.x) * SCALE, y: (eye.z - point.z) * SCALE });
  }
  points.sort((a,b) => a.x - b.x || a.y - b.y);
  type Point = typeof points[number];
  function halfHull(order: Point[]) {
    const out: Point[] = [];
    for (const p of order) {
      while (out.length >= 2) {
        const a = out[out.length - 2], b = out[out.length - 1];
        if ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) > 1e-8) break;
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0,-1);
  }
  const hull = [...halfHull(points), ...halfHull([...points].reverse())];
  const planes: FocusPlane[] = hull.map((a,i) => {
    const b = hull[(i + 1) % hull.length], dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
    const x = dy / length, y = -dx / length;
    return { x, y, offsetM: a.x * x + a.y * y };
  });
  return { ...eye, shape: {
    angleRad: 0 as const, planes,
    halfWidthM: Math.max(.01, ...hull.map(p => Math.abs(p.x))),
    halfDepthM: Math.max(.01, ...hull.map(p => Math.abs(p.y))),
    ...buffer,
  } };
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
