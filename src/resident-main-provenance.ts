/** Main-owned sparse evidence only; no route/schedule work, worker dispatch,
 * persistence or gameplay activation. The current source cannot prove all
 * absence flags: cache eviction / disabled storage / cold reload are UNKNOWN.
 */
import {decodeResidentProvenance,RESIDENT_PROVENANCE_LIMITS,RESIDENT_PROVENANCE_VERSION,
 type ProtectedResident,type ResidentProvenanceContext,type ResidentProvenancePacket} from "./resident-provenance-packet.ts";

export type MainProfileEvidence={code:string;advice?:ProtectedResident["advice"]};
export type MainMovementEvidence={code:string;movement:Exclude<ProtectedResident["movement"],"none">;
 closure:ProtectedResident["closure"];stamp:string};
export type MainJourneyEvidence={code:string;decidedTick:number;homeReturnTick?:number};
export type MainResidentSources={
 profiles:readonly MainProfileEvidence[];movement:readonly MainMovementEvidence[];
 journeys:readonly MainJourneyEvidence[];journeysRestored:boolean;roadRevision:number;
 /** Affirmative completeness for actual existing local sparse exception stores;
  * an absent valid key is ordinary untouched, not proof of historical replay. */
 completeOwners?:readonly {owner:string;profiles:boolean;movement:boolean;closures:boolean;closureWitness?:string;closureEntities?:readonly string[]}[];
};
/** Null denotes an untrusted/overflow/unavailable source. Never silently
 * truncate positive records. Bounds are intake safety, not a gameplay quota. */
export const MAIN_SPARSE_READ_LIMIT=1024;
export type ResidentClosureIdentityRow=Readonly<{owner:string;entities:readonly string[]}>;
export type ResidentWorkerAuthority=Readonly<{campaignId:string;epoch:string;revision:number;packet:ResidentProvenancePacket;closures:readonly ResidentClosureIdentityRow[]}>;
export type CapturedResidentAuthority={packet:ResidentProvenancePacket;witness:string;policyWitness:string;closures:readonly ResidentClosureIdentityRow[];classify:ReturnType<typeof decodeResidentProvenance>["classify"]};
export function captureMainResidentProvenance(context:ResidentProvenanceContext,source:MainResidentSources|null):CapturedResidentAuthority|null{
 if(!source||!Array.isArray(context.owners)||context.owners.length>RESIDENT_PROVENANCE_LIMITS.owners||
  !Array.isArray(source.profiles)||!Array.isArray(source.movement)||!Array.isArray(source.journeys)||
  source.profiles.length+source.movement.length+source.journeys.length>MAIN_SPARSE_READ_LIMIT||
  !Number.isSafeInteger(source.roadRevision)||source.roadRevision<0||typeof source.journeysRestored!=="boolean")return null;
 const rows=new Map(context.owners.map(owner=>[owner,new Map<string,ProtectedResident>()]));
 const key=(code:string)=>typeof code==="string"?code.slice(0,code.lastIndexOf("/RESIDENT/")):"";
 const seen=new Set<string>();
 function put(code:string,patch:Partial<ProtectedResident>,kind:string){
  const owner=key(code), local=rows.get(owner);
  // Source readers are scoped. Foreign/malformed rows are not silently
  // ignored here because that could conceal a broken source adapter.
  if(!local||seen.has(kind+"|"+code))return false;
  seen.add(kind+"|"+code);
  local.set(code,{...(local.get(code)??{code,profile:false,movement:"none",acceptedJourney:false,closure:"none"}),...patch});
  return true;
 }
 for(const item of source.profiles)if(!item||!put(item.code,{profile:true,...(item.advice===undefined?{}:{advice:item.advice})},"profile"))return null;
 for(const item of source.movement)if(!item||typeof item.stamp!=="string"||!item.stamp||item.stamp.length>1024||
  !put(item.code,{movement:item.movement,closure:item.closure},"movement"))return null;
 for(const item of source.journeys)if(!item||!Number.isSafeInteger(item.decidedTick)||item.decidedTick<0||item.decidedTick>context.tick||
  item.homeReturnTick!==undefined&&(!Number.isSafeInteger(item.homeReturnTick)||item.homeReturnTick<=item.decidedTick||item.homeReturnTick>context.tick)||
  !put(item.code,{acceptedJourney:true},"journey"))return null;
 const {owners,...binding}=context;
 const completeness=new Map<string,{profiles:boolean;movement:boolean;closures:boolean;closureWitness?:string;closureEntities?:readonly string[]}>();
 if(source.completeOwners!==undefined){
  if(!Array.isArray(source.completeOwners)||source.completeOwners.length!==owners.length)return null;
  for(const r of source.completeOwners){
   if(!r||!rows.has(r.owner)||completeness.has(r.owner)||typeof r.profiles!=="boolean"||typeof r.movement!=="boolean"||typeof r.closures!=="boolean"||r.closureWitness!==undefined&&(typeof r.closureWitness!=="string"||r.closureWitness.length>32))return null;
   completeness.set(r.owner,r);
  }
 }
 const raw:ResidentProvenancePacket={version:RESIDENT_PROVENANCE_VERSION,binding,owners:owners.map(owner=>({
  owner,complete:{profiles:completeness.get(owner)?.profiles??false,movement:completeness.get(owner)?.movement??false,
    journeys:source.journeysRestored,closures:completeness.get(owner)?.closures??false},
  protected:[...rows.get(owner)!.values()].sort((a,b)=>a.code<b.code?-1:a.code>b.code?1:0)
 }))};
 const decoded=decodeResidentProvenance(raw,context);if(!decoded.ok)return null;
 const closures:ResidentClosureIdentityRow[]=[];
 for(const owner of owners){
  const row=completeness.get(owner);
  if(row?.closureEntities!==undefined){
   if(!row.closures||!Array.isArray(row.closureEntities)||row.closureEntities.length>24||
     row.closureEntities.some((id,i)=>typeof id!=="string"||id.length>2048||!id.startsWith(owner+"/STREET/")||i>0&&row.closureEntities![i-1]>=id))return null;
   closures.push({owner,entities:[...row.closureEntities]});
  }
 }
 if(new TextEncoder().encode(JSON.stringify(closures)).byteLength>RESIDENT_PROVENANCE_LIMITS.bytes)return null;
 // Private main-only bounded observation witness; no full profile, history,
 // coordinate arrays or route geometry sent to the worker. Source adapters
 // supply stable primitive stamps of actual tracked movement, not routes.
 const byCode=<T extends {code:string}>(a:T,b:T)=>a.code<b.code?-1:a.code>b.code?1:0;
 const policyWitness=JSON.stringify([decoded.packet,source.roadRevision,owners.map(owner=>completeness.get(owner)?.closureWitness??null),closures,
  [...source.journeys].sort(byCode).map(({code,decidedTick,homeReturnTick})=>[code,decidedTick,homeReturnTick??null])]);
 const witness=JSON.stringify([policyWitness,[...source.movement].sort(byCode).map(({code,stamp})=>[code,stamp])]);
 if(new TextEncoder().encode(witness).byteLength>2*RESIDENT_PROVENANCE_LIMITS.bytes)return null;
 return {packet:decoded.packet,witness,policyWitness,closures,classify:decoded.classify};
}
/** Revalidate before EACH future authority-bearing preview/progress/final
 * acceptance. Current context must be recomputed from host, not echoed from
 * the dispatched message. This deliberately refuses even an otherwise valid
 * previous tick after a sparse event. It is not installed on current workers.
 */
export function mainResidentProvenanceStillCurrent(captured:CapturedResidentAuthority|null,current:ResidentProvenanceContext,source:MainResidentSources|null){
 if(!captured||!decodeResidentProvenance(captured.packet,current).ok)return false;
 const fresh=captureMainResidentProvenance(current,source);
 return fresh!==null&&fresh.witness===captured.witness;
}

/** Sample age remains owned by existing ResidentQueryQueue. Changing an
 * ordinary carried cursor does not change its protected/main-owned status.
 * A new owner/profile/advice/accepted journey/closure or protection change
 * invalidates the sampled authority. Exact job context is independently
 * recreated by main; no packet echo is treated as source truth. */
export function mainResidentPolicyStillCurrent(captured:CapturedResidentAuthority|null,current:ResidentProvenanceContext,source:MainResidentSources|null){
 if(!captured||!decodeResidentProvenance(captured.packet,current).ok)return false;
 const fresh=captureMainResidentProvenance(current,source);
 return fresh!==null&&fresh.policyWitness===captured.policyWitness;
}

export function decodeResidentWorkerAuthority(raw:ResidentWorkerAuthority|undefined,expected:ResidentProvenanceContext){
 if(!raw||raw.campaignId!==expected.campaignId||raw.epoch!==expected.epoch||raw.revision!==expected.revision||
  !Array.isArray(raw.closures)||raw.closures.length>expected.owners.length)return null;
 const decoded=decodeResidentProvenance(raw.packet,expected);if(!decoded.ok)return null;
 const closures=new Map<string,readonly string[]>();
 for(const r of raw.closures){
  if(!r||typeof r.owner!=="string"||!expected.owners.includes(r.owner)||closures.has(r.owner)||!Array.isArray(r.entities)||r.entities.length>24||
    !decoded.packet.owners.find(owner=>owner.owner===r.owner)?.complete.closures||
    r.entities.some((id:unknown,i:number)=>typeof id!=="string"||id.length>2048||!id.startsWith(r.owner+"/STREET/")||i>0&&r.entities[i-1]>=id))return null;
  closures.set(r.owner,Object.freeze([...r.entities]));
 }
 if(new TextEncoder().encode(JSON.stringify(raw.closures)).byteLength>RESIDENT_PROVENANCE_LIMITS.bytes)return null;
 return {classify:decoded.classify,closureIds:(owner:string)=>closures.get(owner)};
}
