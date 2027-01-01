/** Player action only: select one exact native local street segment by
 * physical distance to an existing map focus. No simulation/replanning on a
 * hover or frame. Macro-aligned/shared street edges remain under the
 * separate transport authority; an ambiguous junction cannot be closed. */
import {nativeStreetEdgeForStreet,type Edge,type NativeOwnerPlan,type SourcePoint} from "./route-obstacle-delta.ts";
import type {LocalMetrePoint} from "./living-route-admission.ts";
type LocalStreet=NativeOwnerPlan["streets"][number]&Readonly<{sharedSegments?:readonly number[]}>;
export type LocalStreetSelectionPlan=Readonly<{owner:string;streets:readonly LocalStreet[]}>;
export type LocalRoadPick=Readonly<{state:"selected";edge:Edge;distanceM:number}>|
 Readonly<{state:"none"|"ambiguous"|"shared-road"|"invalid"}>;
const MAX_PICK_M=3,AMBIGUITY_M=.05,MAX_OWNER_PLANS=8,MAX_SEGMENTS=4096;
function pointSegmentDistance(p:LocalMetrePoint,a:LocalMetrePoint,b:LocalMetrePoint){
 const dx=b.eastM-a.eastM,dz=b.northM-a.northM,l=dx*dx+dz*dz;
 if(!Number.isFinite(l)||l<=1e-14||![p.eastM,p.northM,a.eastM,a.northM,b.eastM,b.northM].every(Number.isFinite))return Infinity;
 const at=Math.max(0,Math.min(1,((p.eastM-a.eastM)*dx+(p.northM-a.northM)*dz)/l));
 return Math.hypot(p.eastM-a.eastM-at*dx,p.northM-a.northM-at*dz);
}
export function pickNativeLocalRoad(seed:string,plans:readonly LocalStreetSelectionPlan[],point:SourcePoint,
 project:(point:SourcePoint)=>LocalMetrePoint,maxDistanceM=MAX_PICK_M):LocalRoadPick{
 if(!Number.isFinite(point.x)||!Number.isFinite(point.z)||!Number.isFinite(maxDistanceM)||maxDistanceM<=0||
    maxDistanceM>MAX_PICK_M||plans.length>MAX_OWNER_PLANS||new Set(plans.map(p=>p.owner)).size!==plans.length)return {state:"invalid"};
 const p=project(point),hits:{edge:Edge;distanceM:number;shared:boolean}[]=[];
 let examined=0;
 for(const plan of plans){
  const counts=new Map<string,number>();for(const street of plan.streets)counts.set(street.id,(counts.get(street.id)??0)+1);
  for(const street of plan.streets){
   if(counts.get(street.id)!==1)return {state:"invalid"};
   for(let segment=0;segment+1<street.points.length;segment++){
    if(++examined>MAX_SEGMENTS)return {state:"invalid"};
    const edge=nativeStreetEdgeForStreet(seed,plan.owner,street,segment);if(!edge)continue;
    const d=pointSegmentDistance(p,project(edge.from),project(edge.to));
    if(d<=maxDistanceM)hits.push({edge,distanceM:d,shared:street.sharedSegments?.includes(segment)===true});
   }
  }
 }
 hits.sort((a,b)=>a.distanceM-b.distanceM||a.edge.entity.localeCompare(b.edge.entity));
 const first=hits[0];if(!first)return {state:"none"};
 if(hits[1]&&hits[1].distanceM-first.distanceM<=AMBIGUITY_M)return {state:"ambiguous"};
 if(first.shared)return {state:"shared-road"};
 return {state:"selected",edge:first.edge,distanceM:first.distanceM};
}
