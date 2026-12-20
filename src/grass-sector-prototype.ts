/** Preserve all grass that can fall in the actual camera lens and a small
 * preload margin. Very wide lenses fall back to all directions. */
export function grassSectorForCamera(fieldOfViewDeg:number,aspect:number,horizontalFov:boolean,comparison=false){
 if(comparison)return 120;
 if(!Number.isFinite(fieldOfViewDeg)||fieldOfViewDeg<=0||fieldOfViewDeg>=180||
    !Number.isFinite(aspect)||aspect<=0)return 360;
 const horizontal=horizontalFov?fieldOfViewDeg:2*Math.atan(Math.tan(fieldOfViewDeg*Math.PI/360)*aspect)*180/Math.PI;
 const padded=Math.ceil(Math.max(120,horizontal+20));
 return padded>=179?360:padded;
}
export function grassSectorOverlaps(x:number,z:number,fx:number,fz:number,radius:number,
  cosHalf=.5,sinHalf=.8660254037844386){
 const forward=x*fx+z*fz, lateral=Math.abs(x*fz-z*fx);
 if(x*x+z*z<=radius*radius)return true;
 return forward*cosHalf+lateral*sinHalf>0&&lateral*cosHalf-forward*sinHalf<=radius;
}
