/** Prototype: conservative disc / 120-degree camera sector overlap. */
export function grassSectorOverlaps(x:number,z:number,fx:number,fz:number,radius:number) {
 const forward=x*fx+z*fz, lateral=Math.abs(x*fz-z*fx);
 if(x*x+z*z<=radius*radius)return true;
 return forward*.5+lateral*.8660254037844386>0&&lateral*.5-forward*.8660254037844386<=radius;
}
