import {watchhouseFront} from "./watchhouse-portal.ts";
import {buildWindowWallFaces,residenceWindowPlan,type WallRect} from "./residence-window-plan.ts";
import {wrapSourceX} from "./planet.ts";
import type {ResidenceInteriorSource} from "./residence-interior-source.ts";

/** The native facade owns the exterior front plane. Interior floor/ceiling slabs
 * still meet that plane at the threshold, so their vertical skin must not
 * overlap a solid facade band. Actual apertures and uncovered foundation stay. */
export function residenceFrontFacadeCoverage(source:ResidenceInteriorSource,floorYM:number):readonly WallRect[]|undefined{
 if(source.keepInteriorPilot||source.chateauInteriorPilot||!source.closedLeafDetailRange||
    source.closedLeafDetailRange[1]-source.closedLeafDetailRange[0]!==30)return;
 const w=source.halfWidthM,d=source.halfDepthM,h=source.authoredWallHeightM,
   a=source.openingWidthM*.5,b=source.openingHeightM,dy=source.centreY-floorYM;
 if(h===undefined||![w,d,h,a,b,dy].every(Number.isFinite)||w<=a||d<=0||a<=0||b<=0||b>=h)return;
 // The generic entry planner allows a small placement tolerance. Do not
 // suppress skin unless its physical plane is actually the native front.
 const east=wrapSourceX(source.entranceX-source.centreX)/source.unitsPerMetreX,
   south=(source.entranceZ-source.centreZ)/source.unitsPerMetreZ,
   lx=east*source.cosYaw-south*source.sinYaw,lz=east*source.sinYaw+south*source.cosYaw;
 if(![lx,lz].every(Number.isFinite)||Math.abs(lz-d)>1e-5)return;
 if(source.innInteriorPilot){
   const door=source.entranceAcrossM;
   if(door===undefined||!Number.isFinite(door)||Math.abs(door)>.65||Math.abs(lx-door)>1e-5||w!==8.5||d!==9.5||h!==5.35||a!==.65||b!==2.2)return;
   const bottom=dy-.06,top=dy+5.64;
   return [{left:-w-door,right:-a,bottom,top},{left:a,right:w-door,bottom,top},{left:-a,right:a,bottom:dy+b,top}];
 }
 if(source.butcherInteriorPilot){
   const door=source.entranceAcrossM;
   if(door===undefined||!Number.isFinite(door)||Math.abs(door)>.9||Math.abs(lx-door)>1e-5||w!==5||d!==5.5||h!==3.95||a!==.65||b!==2.2)return;
   const bottom=dy-.05,top=dy+4.1;
   return [{left:-w-door,right:-a,bottom,top},{left:a,right:w-door,bottom,top},{left:-a,right:a,bottom:dy+b,top}];
 }
 if(source.forgeInteriorPilot){
   const door=source.entranceAcrossM;
   if(door===undefined||!Number.isFinite(door)||Math.abs(door)>.9||Math.abs(lx-door)>1e-5||w!==6.5||d!==6||h!==4.05||a!==.65||b!==2.2)return;
   const bottom=dy-.05,top=dy+4.25;
   return [{left:-w-door,right:-a,bottom,top},{left:a,right:w-door,bottom,top},{left:-a,right:a,bottom:dy+b,top}];
 }
 if(source.watchhouseInteriorPilot){
   const door=source.entranceAcrossM;
   if(door===undefined||Math.abs(lx-door)>1e-5||w!==4.5||d!==5||h!==4.7||a!==.65||b!==2.2)return;
   return watchhouseFront(door)?.bands.map(r=>({left:r.left-door,right:r.right-door,bottom:r.bottom+dy,top:r.top+dy}));
 }
 if(source.farmsteadInteriorPilot){
   const door=source.entranceAcrossM;
   if(door===undefined||!Number.isFinite(door)||Math.abs(door)>2.1||w-Math.abs(door)<6.3||Math.abs(lx-door)>1e-5||!((w===9&&d===7.5)||(w===7.5&&d===9))||h!==4.8||a!==.65||b!==2.2)return;
   // Barn wall slabs are measured in the centre basis but the floor is
   // measured from its exact offset doorway; translate only the X bounds.
   const bottom=dy-.05,top=dy+h-.05;
   return [
     {left:-w-door,right:-a,bottom,top},
     {left:a,right:w-door,bottom,top},
     {left:-a,right:a,bottom:dy+b,top},
   ];
 }
 if(Math.abs(lx)>1e-5)return;
 if(source.hasWindowOpenings){
   const p=residenceWindowPlan(2*w,2*d,h,1,2*a,b),front=p&&buildWindowWallFaces(p,2*a,b)?.find(s=>s.side===0);
   return front?.bands.map(r=>({...r,bottom:r.bottom+dy,top:r.top+dy}));
 }
 return [
   {left:-w,right:-a,bottom:dy-.05,top:dy+h-.05},
   {left:a,right:w,bottom:dy-.05,top:dy+h-.05},
   {left:-a,right:a,bottom:dy+b,top:dy+h},
 ];
}

/** Subtract only measured positive-area intersections. No offsets, extra
 * backing surface, material changes or depth-bias workarounds. */
export function uncoveredResidenceFrontSkin(face:WallRect,coverage:readonly WallRect[]):readonly WallRect[]{
 const eps=1e-8;
 let remaining=[face];
 for(const band of coverage)remaining=remaining.flatMap(r=>{
   const l=Math.max(r.left,band.left),R=Math.min(r.right,band.right),
     b=Math.max(r.bottom,band.bottom),t=Math.min(r.top,band.top);
   if(R-l<=eps||t-b<=eps)return [r];
   return [
     {left:r.left,right:r.right,bottom:r.bottom,top:b},
     {left:r.left,right:r.right,bottom:t,top:r.top},
     {left:r.left,right:l,bottom:b,top:t},
     {left:R,right:r.right,bottom:b,top:t},
   ].filter(q=>q.right-q.left>eps&&q.top-q.bottom>eps);
 });
 return remaining;
}
