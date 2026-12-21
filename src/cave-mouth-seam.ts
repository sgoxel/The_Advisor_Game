import type {InspectionGround,InspectionPoint} from "./inspection-locomotion.ts";

type FramePoint=Readonly<{acrossM:number;inwardM:number;feetHeightM:number}>;
type PointSupport=(x:number,z:number)=>InspectionGround|undefined;
const offsets=[[0,0],[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]] as const;

/** A narrow footprint spanning one certified open doorway. The centre
 * chooses ownership; every other sample still needs real support on its
 * own side. No outdoor fallback for an empty underground sample. */
export function caveSeamGround(
  center:InspectionPoint,radiusM:number,maxRiseM:number,
  thresholdYM:number,usableWidthM:number,local:(p:InspectionPoint)=>FramePoint,
  exterior:PointSupport,interior:PointSupport,
):InspectionGround|undefined {
  const p=local(center);
  if(![center.x,center.y,center.z,radiusM,maxRiseM,thresholdYM,usableWidthM,p.acrossM,p.inwardM,p.feetHeightM].every(Number.isFinite)||
     radiusM<=0||radiusM>.5||maxRiseM<=0||maxRiseM>.35||usableWidthM<=0||
     Math.abs(p.inwardM)>radiusM*Math.SQRT2+.02||
     Math.abs(p.acrossM)+radiusM*Math.SQRT2>usableWidthM*.5||
     Math.abs(p.feetHeightM-thresholdYM)>maxRiseM+1e-8)return;
  let base:InspectionGround|undefined,slope=0;
  for(const [sx,sz] of offsets){
    const x=center.x+sx*radiusM,z=center.z+sz*radiusM,l=local({x,y:center.y,z});
    if(!Number.isFinite(l.inwardM)||!Number.isFinite(l.acrossM)||Math.abs(l.acrossM)>usableWidthM*.5)return;
    const hit=(l.inwardM>0?interior:exterior)(x,z);
    if(!hit?.walkable||!Number.isFinite(hit.heightM)||!Number.isFinite(hit.slope)||hit.slope<0||
       Math.abs(hit.heightM-thresholdYM)>maxRiseM)return;
    base??=hit;
    if(Math.abs(hit.heightM-base.heightM)>maxRiseM)return;
    slope=Math.max(slope,hit.slope);
  }
  return base&&{heightM:base.heightM,slope,walkable:true};
}
