/** Shared living-entity relevance. Coordinates must be expressed in the same
 * canonical local physical metre frame (including longitude wrap). This gate
 * is not a route certificate or pose; it only decides when active movement can
 * require expensive obstacle work. */
export type LocalMetrePoint=Readonly<{eastM:number;northM:number}>;
export const PLAYER_ROUTE_RELEVANCE_M=1000;
const finitePoint=(p:LocalMetrePoint|undefined)=>!!p&&Number.isFinite(p.eastM)&&Number.isFinite(p.northM);
const distanceSq=(a:LocalMetrePoint,b:LocalMetrePoint)=>(a.eastM-b.eastM)**2+(a.northM-b.northM)**2;
function segmentDistanceSq(p:LocalMetrePoint,a:LocalMetrePoint,b:LocalMetrePoint){
 const dx=b.eastM-a.eastM,dy=b.northM-a.northM,d=dx*dx+dy*dy;
 if(!Number.isFinite(d))return NaN;
 const t=d>0?Math.max(0,Math.min(1,((p.eastM-a.eastM)*dx+(p.northM-a.northM)*dy)/d)):0;
 return distanceSq(p,{eastM:a.eastM+t*dx,northM:a.northM+t*dy});
}
export type ActiveLivingRoute=Readonly<{
 active:boolean;player?:LocalMetrePoint;from?:LocalMetrePoint;to?:LocalMetrePoint;
 /** Verified conservative maximum deviation of any possible route from the
  * direct segment, not an arbitrary assumed detour. Missing means unknown. */
 detourBoundM?:number;
 /** Optional verified maximum displacement from origin during this leg. */
 travelReachM?:number;
}>;
export function needsLivingRouteObstacleCheck(r:ActiveLivingRoute):boolean{
 if(!r.active)return false;
 if(!finitePoint(r.player)||!finitePoint(r.from))return true;
 const player=r.player!,from=r.from!,radius=PLAYER_ROUTE_RELEVANCE_M;
 // Either conservative envelope may prove that no active route can reach the
 // interaction area. Missing/invalid evidence is not a reason to skip work.
 if(Number.isFinite(r.travelReachM)&&r.travelReachM!>=0){const limit=radius+r.travelReachM!,d=distanceSq(player,from);if(Number.isFinite(d)&&Number.isFinite(limit*limit)&&d>limit*limit)return false;}
 if(finitePoint(r.to)&&Number.isFinite(r.detourBoundM)&&r.detourBoundM!>=0){const limit=radius+r.detourBoundM!,d=segmentDistanceSq(player,from,r.to!);if(Number.isFinite(d)&&Number.isFinite(limit*limit)&&d>limit*limit)return false;}
 return true;
}
/** Transient reverse dependency index for *verified active* paths only. A road
 * event addresses only changed edge IDs, never scans the unrelated population.
 * Remove the affected paths' dependencies until the legal planner re-registers
 * them; a duplicate closure event cannot invalidate them twice. */
export class LivingActiveRouteDependencies{
 private byEdge=new Map<string,Set<string>>();private byRoute=new Map<string,Set<string>>();
 remove(route:string){const edges=this.byRoute.get(route);if(!edges)return;for(const edge of edges){const routes=this.byEdge.get(edge);routes?.delete(route);if(!routes?.size)this.byEdge.delete(edge);}this.byRoute.delete(route);}
 /** Drop an edge already traversed without rebuilding the remaining path. */
 drop(route:string,edge:string){
  const edges=this.byRoute.get(route);if(!edges?.delete(edge))return;
  const routes=this.byEdge.get(edge);routes?.delete(route);
  if(!routes?.size)this.byEdge.delete(edge);
  if(!edges.size)this.byRoute.delete(route);
 }
 register(route:string,edges:readonly string[]){if(!route||edges.some(e=>!e))throw Error('invalid active route dependency');this.remove(route);const unique=new Set(edges);this.byRoute.set(route,unique);for(const edge of unique){const routes=this.byEdge.get(edge)??new Set<string>();routes.add(route);this.byEdge.set(edge,routes);}}
 invalidateChangedEdges(edges:readonly string[]){const affected=new Set<string>();let examined=0;for(const e of new Set(edges)){examined++;for(const id of this.byEdge.get(e)??[])affected.add(id);}for(const id of affected)this.remove(id);return {routes:[...affected].sort(),examined};}
}


/** Exact schedule anchor transitions, not nominal activity names. The current
 * physical leg can still walk during a later errand/rest at the same anchor.
 * The daily replay never creates a leg before its first changed anchor. Until
 * the next changed anchor, maximum possible travelled distance is elapsed
 * schedule time since that first departure, at the verified fastest speed. */
export function scheduleTravelEnvelope<T extends {anchor:string;start:number}>(plan:readonly T[],index:number,daySeconds:number,maxSpeedMps:number){
 if(!Number.isSafeInteger(index)||index<0||index>=plan.length||!Number.isFinite(daySeconds)||!Number.isFinite(maxSpeedMps)||maxSpeedMps<0)return null;
 let first=-1;for(let i=1;i<=index;i++)if(plan[i].anchor!==plan[i-1].anchor){first=i;break;}
 if(first<0)return {possible:false as const,reachM:0};
 let end=daySeconds;for(let i=index+1;i<plan.length;i++)if(plan[i].anchor!==plan[i-1].anchor){end=plan[i].start;break;}
 const reachM=(end-plan[first].start)*maxSpeedMps;
 if(!Number.isFinite(reachM)||reachM<0)return null;
 return {possible:true as const,reachM};
}
