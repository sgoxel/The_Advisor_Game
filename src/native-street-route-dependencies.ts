/** #1458: exact provenance for the remaining certified active street path.
 * Built on demand for one canonical owner. No population scanning, road
 * geometry approximation, or per-frame route regeneration. A junction or
 * unowned connector is not falsely called a native street edge. */
import {type LocalMetrePoint,LivingActiveRouteDependencies} from "./living-route-admission.ts";
import {nativeStreetEdgeForStreet,type NativeOwnerPlan,type SourcePoint,type Edge} from "./route-obstacle-delta.ts";
import {prepareMetricRoute} from "./focus-locomotion.ts";
const pointKey=(p:LocalMetrePoint)=>JSON.stringify([p.eastM,p.northM]);
function pairKey(a:LocalMetrePoint,b:LocalMetrePoint){
 const x=pointKey(a),y=pointKey(b);return x<y?x+"|"+y:y+"|"+x;
}
export function nativeStreetRouteLookup(seed:string,plan:NativeOwnerPlan,project:(p:SourcePoint)=>LocalMetrePoint){
 const pairs=new Map<string,Set<string>>(),streetCounts=new Map<string,number>();
 for(const street of plan.streets)streetCounts.set(street.id,(streetCounts.get(street.id)??0)+1);
 for(const street of plan.streets)if(streetCounts.get(street.id)===1)for(let segment=0;segment+1<street.points.length;segment++){
  const e=nativeStreetEdgeForStreet(seed,plan.owner,street,segment);if(!e)continue;
  const a=project(e.from),b=project(e.to);
  if(![a.eastM,a.northM,b.eastM,b.northM].every(Number.isFinite))continue;
  const key=pairKey(a,b),ids=pairs.get(key)??new Set<string>();ids.add(e.entity);pairs.set(key,ids);
 }
 const canonical=new Map([...pairs].map(([key,ids])=>[key,Object.freeze([...ids].sort())] as const));
 const empty:readonly string[]=Object.freeze([]);
 return (a:LocalMetrePoint,b:LocalMetrePoint):readonly string[]=>canonical.get(pairKey(a,b))??empty;
}
type Registration={segments:readonly (readonly string[])[];cursor:number;counts:Map<string,number>};
/** Register only an already admitted physical leg. Normalize zero-length
 * vertices using the exact metric cursor implementation. Advancing the
 * cursor drops traversed edges incrementally, including repeated edges.
 * A replacement leg gets a new identity; no stale cursor/provenance. */
export class NativeStreetRouteDependencies{
 private registrations=new Map<string,Registration>();
 readonly reverse:LivingActiveRouteDependencies;
 constructor(reverse:LivingActiveRouteDependencies){this.reverse=reverse;}
 remove(route:string){this.registrations.delete(route);this.reverse.remove(route);}
 register(route:string,path:readonly LocalMetrePoint[],cursorSegment:number,lookup:(a:LocalMetrePoint,b:LocalMetrePoint)=>readonly string[]){
  const points=prepareMetricRoute(path).points;
  if(!Number.isSafeInteger(cursorSegment)||cursorSegment<0||cursorSegment>points.length-1)throw RangeError("invalid active cursor");
  const segments:readonly (readonly string[])[]=points.slice(1).map((p,i)=>i<cursorSegment?[]:[...new Set(lookup(points[i],p))]);
  const counts=new Map<string,number>();
  for(let i=cursorSegment;i<segments.length;i++)for(const edge of segments[i])counts.set(edge,(counts.get(edge)??0)+1);
  this.reverse.register(route,[...counts.keys()]);
  this.registrations.set(route,{segments,cursor:cursorSegment,counts});
 }
 advance(route:string,segment:number){
  const r=this.registrations.get(route);if(!r)return;
  if(!Number.isSafeInteger(segment)||segment<r.cursor||segment>r.segments.length)throw RangeError("invalid active cursor advance");
  for(let i=r.cursor;i<segment;i++)for(const edge of r.segments[i]){
   const count=(r.counts.get(edge)??0)-1;
   if(count<=0){r.counts.delete(edge);this.reverse.drop(route,edge);}else r.counts.set(edge,count);
  }
  r.cursor=segment;
 }
}

/** A closed real street segment is not a new terrain authority. In the
 * closure-only planner, reject travel along or across its open interior.
 * Touching the endpoint alone keeps other legitimate junction roads usable.
 * An actor already within the closure is held until a lawful replacement. */
export function nativeStreetClosureAllows(edge:Edge,project:(p:SourcePoint)=>LocalMetrePoint){
 const a=project(edge.from),b=project(edge.to),dx=b.eastM-a.eastM,dy=b.northM-a.northM,
   lengthSq=dx*dx+dy*dy,eps=1e-7;
 return (from:LocalMetrePoint,to:LocalMetrePoint)=>{
  if(!Number.isFinite(lengthSq)||lengthSq<=eps*eps||
    ![from.eastM,from.northM,to.eastM,to.northM].every(Number.isFinite))return false;
  const rx=from.eastM-a.eastM,ry=from.northM-a.northM,
    sx=to.eastM-from.eastM,sy=to.northM-from.northM,det=dx*sy-dy*sx;
  const tolerance=eps*Math.sqrt(lengthSq),t0=(rx*dx+ry*dy)/lengthSq;
  if(Math.abs(det)<=tolerance){
   if(Math.abs(dx*ry-dy*rx)>tolerance)return true;
   const t1=t0+(sx*dx+sy*dy)/lengthSq;
   return Math.max(t0,t1)<=eps||Math.min(t0,t1)>=1-eps;
  }
  const t=(rx*sy-ry*sx)/det,u=(rx*dy-ry*dx)/det;
  return !(t>eps&&t<1-eps&&u>=-eps&&u<=1+eps);
 };
}

/** Event-time geometric dependency check covers connectors that cross an
 * actual road edge without being identical to it. No cached or remote NPC
 * roster is enumerated; only this owner's already admitted active routes.
 * The callback reads current cursor/feet once, not a stale initial route. */
export class ActiveOwnerRoadRoutes{
 private byOwner=new Map<string,Map<string,()=>readonly LocalMetrePoint[]|undefined>>();
 private routeOwners=new Map<string,string>();
 remove(route:string){const owner=this.routeOwners.get(route);if(!owner)return;const rows=this.byOwner.get(owner);rows?.delete(route);if(!rows?.size)this.byOwner.delete(owner);this.routeOwners.delete(route);}
 register(owner:string,route:string,remainingRelevantPath:()=>readonly LocalMetrePoint[]|undefined){
  if(!owner||!route)throw Error("Invalid active owner dependency");this.remove(route);
  const rows=this.byOwner.get(owner)??new Map();rows.set(route,remainingRelevantPath);this.byOwner.set(owner,rows);this.routeOwners.set(route,owner);
 }
 assess(edge:Edge,project:(p:SourcePoint)=>LocalMetrePoint){
  const rows=this.byOwner.get(edge.owner),routes:string[]=[],checked:string[]=[],deferred:string[]=[];let active=0,segments=0;
  if(!rows?.size)return {routes,checked,deferred,active,segments};
  const allows=nativeStreetClosureAllows(edge,project);
  for(const [id,remaining] of rows){const path=remaining();if(!path||path.length<2){deferred.push(id);continue;}active++;checked.push(id);
   for(let i=1;i<path.length;i++){segments++;if(!allows(path[i-1],path[i])){routes.push(id);break;}}
  }
  return {routes:routes.sort(),checked:checked.sort(),deferred:deferred.sort(),active,segments};
 }
 affected(edge:Edge,project:(p:SourcePoint)=>LocalMetrePoint){const {routes,active,segments}=this.assess(edge,project);return {routes,active,segments};}
}
