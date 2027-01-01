/** #1457/#1458: sparse reversible closure for one actual owned street edge.
 * The world delta store remains the sole persistent authority. No resident
 * records, world scan or route search is performed by this event adapter.
 * Runtime admission must supply a real current SEED street-plan resolver;
 * merely constructing an ID cannot authorize a road closure. */
import {isValidSeedCode} from "./config.ts";
import {commitDefaultRelativeWorldDelta,readWorldDelta,worldDeltaStorageKey,type DeltaCodec,type DeltaWrite,type MutableDeltaStorage,type WorldDeltaScope} from "./world-entity-delta.ts";
import {LivingActiveRouteDependencies} from "./living-route-admission.ts";

export type SourcePoint=Readonly<{x:number;z:number}>;
type StreetPlan=Readonly<{id:string;points:readonly SourcePoint[]}>;
export type NativeOwnerPlan=Readonly<{owner:string;streets:readonly StreetPlan[]}>;
export type StreetSelection=Readonly<{owner:string;streetId:string;segment:number}>;
export type Edge=Readonly<StreetSelection&{entity:string;from:SourcePoint;to:SourcePoint}>;
/** A single sparse, CAS-written owner record avoids scanning every road to
 * discover existing changes when a newly admitted walker enters the owner.
 * Suffixes contain exact street/segment/ordered geometry, never arbitrary
 * actor histories. There is no persistent secondary index to reconcile. */
type ClosedOwner=Readonly<{edges:readonly string[]}>;
const MAX_OWNER_CLOSURES=24,MAX_CACHED_OWNERS=128;
function parseEdgeSuffix(suffix:string){
 const m=/^\/STREET\/([^/]+)\/SEGMENT\/(0|[1-9]\d*)\/([^/]+)$/.exec(suffix);
 if(!m)return;
 try{
  const streetId=decodeURIComponent(m[1]),segment=Number(m[2]),coordinates=JSON.parse(decodeURIComponent(m[3]));
  if(!streetId||streetId.length>128||encodeURIComponent(streetId)!==m[1]||!Number.isSafeInteger(segment)||
    !Array.isArray(coordinates)||coordinates.length!==4||!coordinates.every(Number.isFinite)||
    coordinates[0]===coordinates[2]&&coordinates[1]===coordinates[3]||
    encodeURIComponent(JSON.stringify(coordinates))!==m[3])return;
  return {streetId,segment};
 }catch{return;}
}
const closedCodec:DeltaCodec<ClosedOwner>={kind:"route-obstacle-owner",decode(v){
 if(!v||typeof v!=="object"||Object.keys(v).length!==1)return;
 const rows=(v as ClosedOwner).edges;
 if(!Array.isArray(rows)||!rows.length||rows.length>MAX_OWNER_CLOSURES||
  rows.some((r,i)=>typeof r!=="string"||r.length>2048||!parseEdgeSuffix(r)||i>0&&rows[i-1]>=r))return;
 return {edges:[...rows]};
}};
const ownerScope=(campaign:string,seed:string,owner:string):WorldDeltaScope=>({campaign,seed,owner,entity:owner+"/ROUTE-CLOSURES"});
export function roadClosureOwnerStorageKey(campaign:string,seed:string,owner:string){
 return worldDeltaStorageKey(ownerScope(campaign,seed,owner),closedCodec);
}
/** Raw journal recovery can only touch the exact validated owner record.
 * Native geometry is reverified separately by the domain host. */
export function validRoadClosureOwnerStorageValue(campaign:string,seed:string,owner:string,raw:string|null){
 if(!roadClosureOwnerStorageKey(campaign,seed,owner))return false;
 return readWorldDelta({getItem:()=>raw,setItem(){throw Error("read only");}},ownerScope(campaign,seed,owner),closedCodec).state!=="invalid";
}
const finite=(p:SourcePoint|undefined)=>!!p&&Number.isFinite(p.x)&&Number.isFinite(p.z);
/** Derive the exact segment identity from the immutable owner plan. The
 * ordered endpoint string changes if the generator moves that segment.
 * No coordinate quantization or guessed road/actor identity. */
export function nativeStreetEdge(seed:string,plan:NativeOwnerPlan,selection:StreetSelection):Edge|undefined{
 if(plan.owner!==selection.owner)return;
 const streets=plan.streets.filter(s=>s.id===selection.streetId);if(streets.length!==1)return;
 return nativeStreetEdgeForStreet(seed,plan.owner,streets[0],selection.segment);
}
/** For a caller which has already established unique native street ownership,
 * avoid rescanning the owner's street list once per segment. */
export function nativeStreetEdgeForStreet(seed:string,owner:string,street:StreetPlan,segment:number):Edge|undefined{
 if(!isValidSeedCode(seed)||!owner.startsWith(seed+"/")||owner.length>1024||
 !street.id||street.id.length>128||!Number.isSafeInteger(segment)||segment<0)return;
 const selection={owner,streetId:street.id,segment},points=street.points,from=points[segment],to=points[segment+1];
 if(!finite(from)||!finite(to)||from.x===to.x&&from.z===to.z)return;
 const geometry=JSON.stringify([from.x,from.z,to.x,to.z]);
 const entity=owner+"/STREET/"+encodeURIComponent(selection.streetId)+"/SEGMENT/"+selection.segment+"/"+encodeURIComponent(geometry);
 if(entity.length>2048)return;
 return Object.freeze({...selection,entity,from:Object.freeze({x:from.x,z:from.z}),to:Object.freeze({x:to.x,z:to.z})});
}
/** Parse only the compact stored exact identity, then verify against the
 * current immutable native owner plan. An old generator's segment cannot
 * silently obstruct a new one; malformed stored identity is invalid. */
function decodeEdgeSuffix(seed:string,plan:NativeOwnerPlan,suffix:string):Edge|"stale"|undefined{
 const parsed=parseEdgeSuffix(suffix);if(!parsed)return;
 const actual=nativeStreetEdge(seed,plan,{owner:plan.owner,...parsed});
 return actual?.entity===plan.owner+suffix?actual:"stale";
}
export type OwnerClosures=Readonly<{state:"open"|"blocked"|"invalid";edges:readonly Edge[]}>;
/** Decode bounded actor-history edge identifiers against their exact current
 * native owner geometry. Unlike an old immutable owner cache row, a stale
 * historical edge is never silently ignored: it would change a saved walker.
 * No storage writes, world scan or actor placement may be triggered here. */
export function historicalOwnerClosures(seed:string,owner:string,entities:unknown,
 resolve:(owner:string)=>NativeOwnerPlan|undefined):OwnerClosures|undefined{
 if(!isValidSeedCode(seed)||!owner.startsWith(seed+"/")||owner.length>1024||
    !Array.isArray(entities)||entities.length>MAX_OWNER_CLOSURES||
    entities.some((e,i)=>typeof e!=="string"||e.length>2048||
      !e.startsWith(owner+"/STREET/")||i>0&&entities[i-1]>=e))return;
 if(!entities.length)return Object.freeze({state:"open",edges:Object.freeze([])});
 const plan=resolve(owner);if(!plan||plan.owner!==owner)return;
 const edges:Edge[]=[];
 for(const entity of entities){
   const edge=decodeEdgeSuffix(seed,plan,entity.slice(owner.length));
   if(!edge||edge==="stale")return;
   edges.push(edge);
 }
 return Object.freeze({state:"blocked",edges:Object.freeze(edges)});
}

/** Load exactly one relevant owner once. A missing closure record returns
 * without generating its native plan. Events read/write the single current
 * owner snapshot, so no extra owner index or all-world key scan is needed.
 * Caller is the exclusive campaign host; rebind on campaign/SEED change. */
export function createRouteObstacleEvents(campaign:string,seed:string,storage:MutableDeltaStorage|undefined,
 resolve:(owner:string)=>NativeOwnerPlan|undefined,active:LivingActiveRouteDependencies){
 const cache=new Map<string,OwnerClosures>();
 const scope=(owner:string):WorldDeltaScope=>ownerScope(campaign,seed,owner);
 const edge=(selection:StreetSelection)=>{
  const plan=resolve(selection.owner);return plan?nativeStreetEdge(seed,plan,selection):undefined;
 };
 const absent:OwnerClosures=Object.freeze({state:"open",edges:Object.freeze([])}),invalid:OwnerClosures=Object.freeze({state:"invalid",edges:Object.freeze([])});
 function remember(owner:string,result:OwnerClosures){
  cache.delete(owner);cache.set(owner,result);
  while(cache.size>MAX_CACHED_OWNERS)cache.delete(cache.keys().next().value!);
  return result;
 }
 function ownerState(owner:string):OwnerClosures{
  const prior=cache.get(owner);if(prior)return remember(owner,prior);
  const row=readWorldDelta(storage,scope(owner),closedCodec);
  if(row.state!=="present"){const result=row.state==="missing"?absent:invalid;return remember(owner,result);}
  const plan=resolve(owner);
  if(!plan||plan.owner!==owner){return remember(owner,invalid);}
  const edges:Edge[]=[];
  for(const suffix of row.value.edges){const e=decodeEdgeSuffix(seed,plan,suffix);if(!e){return remember(owner,invalid);}if(e!=="stale")edges.push(e);}
  const result=edges.length?Object.freeze({state:"blocked" as const,edges:Object.freeze(edges)}):absent;
  return remember(owner,result);
 }
 return {
  ownerState,
  read(selection:StreetSelection){
   const e=edge(selection);if(!e)return {state:"invalid"} as const;
   const r=readWorldDelta(storage,scope(e.owner),closedCodec);
   return {state:r.state==="present"&&r.value.edges.includes(e.entity.slice(e.owner.length))?"blocked":r.state==="invalid"?"invalid":"open",edge:e} as const;
  },
  set(selection:StreetSelection,blocked:boolean,accepted:boolean):{status:DeltaWrite;routes:readonly string[];examined:number;edge?:Edge}{
   if(!accepted||typeof blocked!=="boolean")return {status:"refused",routes:[],examined:0};
   const e=edge(selection);if(!e)return {status:"refused",routes:[],examined:0};
   const s=scope(e.owner),current=readWorldDelta(storage,s,closedCodec);
   if(current.state==="invalid")return {status:"refused",routes:[],examined:0,edge:e};
   const expected=current.state==="present"?current.value:undefined,suffix=e.entity.slice(e.owner.length),
    existing=expected?.edges??[],next=blocked?[...new Set([...existing,suffix])].sort():existing.filter(x=>x!==suffix),
    status=commitDefaultRelativeWorldDelta(storage,s,closedCodec,expected,next.length?{edges:next}:undefined,true);
   if(status==="saved")cache.delete(e.owner);
   // A verified transition is the only notification; only the changed
   // active edge is indexed. Duplicate events do not disturb the cache.
   return {status,edge:e,...(status==="saved"?active.invalidateChangedEdges([e.entity]):{routes:[],examined:0})};
  }
 };
}
