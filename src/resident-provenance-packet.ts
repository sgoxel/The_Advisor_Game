/** Staged sparse main-owner authority contract. No resident enumeration,
 * persistence, runtime installation or physical pose/route creation.
 *
 * Completeness is an affirmative producer assertion from the main authority
 * AFTER validated restore and consistent snapshots of all relevant sources.
 * This decoder checks the assertion's binding and shape; it cannot certify
 * the source store by itself. An absent worker record alone is never proof.
 */
import {needsLivingRouteObstacleCheck,type ActiveLivingRoute} from "./living-route-admission.ts";

export const RESIDENT_PROVENANCE_VERSION="resident-provenance-v1";
export const RESIDENT_PROVENANCE_LIMITS=Object.freeze({owners:64,protectedRows:512,bytes:64*1024});
const COMPLETE_KEYS=["profiles","movement","journeys","closures"] as const;
type Completeness=Readonly<Record<typeof COMPLETE_KEYS[number],boolean>>;
type Movement="none"|"observed-settled"|"carried"|"held"|"blocked";
type Closure="none"|"affected"|"pending"|"held";
type Advice="inn"|"market"|"home";
export type ProtectedResident=Readonly<{
 code:string;profile:boolean;advice?:Advice;movement:Movement;acceptedJourney:boolean;closure:Closure;
}>;
export type ResidentProvenanceOwner=Readonly<{
 owner:string;complete:Completeness;protected:readonly ProtectedResident[];
}>;
/** The expected binding is derived independently from the job/host and the
 * exact nearby SEED settlement scope, never from the packet being decoded.
 * epoch is the host's restored campaign authority instance; revision advances
 * on any applicable profile/advice, movement, journey or closure mutation.
 */
export type ResidentProvenanceContext=Readonly<{
 campaignId:string;seed:string;foundation:string;epoch:string;revision:number;
 jobId:number;viewKey:string;tick:number;shard:Readonly<{index:number;count:number}>;
 owners:readonly string[];
}>;
export type ResidentProvenancePacket=Readonly<{
 version:typeof RESIDENT_PROVENANCE_VERSION;binding:Omit<ResidentProvenanceContext,"owners">;
 owners:readonly ResidentProvenanceOwner[];
}>;
export type ResidentProvenance=
 |Readonly<{kind:"unknown";reason:"invalid-packet"|"scope"|"incomplete"}>
 |Readonly<{kind:"protected";record:ProtectedResident}>
 |Readonly<{kind:"known-untouched"}>;

function plain(v:unknown):v is Record<string,unknown>{
 return !!v&&typeof v==="object"&&!Array.isArray(v)&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null);
}
function exact(v:unknown,required:readonly string[],optional:readonly string[]=[]):v is Record<string,unknown>{
 return plain(v)&&Object.keys(v).every(k=>required.includes(k)||optional.includes(k))&&required.every(k=>Object.hasOwn(v,k));
}
const text=(v:unknown,max:number):v is string=>typeof v==="string"&&v.length>0&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v);
const integer=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;
const token=(v:unknown,max:number)=>text(v,max)&&/^[A-Za-z0-9._-]+$/.test(v);
const movement=(v:unknown):v is Movement=>["none","observed-settled","carried","held","blocked"].includes(v as Movement);
const closure=(v:unknown):v is Closure=>["none","affected","pending","held"].includes(v as Closure);
const advice=(v:unknown):v is Advice=>["inn","market","home"].includes(v as Advice);
function ownerCode(v:unknown,seed:string):v is string{
 // Match actual geography Place.code, not arbitrary actor or route owner.
 return text(v,256)&&v.startsWith(seed+"/")&&/^v\d+\/CONT\/\d+\/COUNTRY\/\d+\/SETTLEMENT\/v\d+\/CITY\/\d+(?:\/VILLAGE\/\d+)?$/.test(v.slice(seed.length+1));
}
function memberCode(v:unknown,owner:string):v is string{
 if(!text(v,288)||!v.startsWith(owner+"/RESIDENT/"))return false;
 const index=v.slice(owner.length+10);
 return /^(0|[1-9]\d*)$/.test(index)&&Number.isSafeInteger(Number(index));
}
const BINDING_KEYS=["campaignId","seed","foundation","epoch","revision","jobId","viewKey","tick","shard"] as const;
function validBinding(v:unknown):v is Omit<ResidentProvenanceContext,"owners">{
 if(!exact(v,BINDING_KEYS)||!token(v.campaignId,96)||!token(v.seed,96)||!token(v.foundation,96)||!token(v.epoch,128)||
  !integer(v.revision)||!integer(v.jobId)||!text(v.viewKey,2048)||!integer(v.tick)||!exact(v.shard,["index","count"]))return false;
 return integer(v.shard.index)&&integer(v.shard.count)&&v.shard.count>0&&v.shard.index<v.shard.count;
}
const UNKNOWN=Object.freeze({kind:"unknown",reason:"invalid-packet"} as const);
type Decoder=Readonly<{ok:false;reason:string;classify:(owner:string,code:string)=>ResidentProvenance}>|
 Readonly<{ok:true;packet:ResidentProvenancePacket;classify:(owner:string,code:string)=>ResidentProvenance}>;
function reject(reason:string):Decoder{return {ok:false,reason,classify:()=>UNKNOWN};}
function readProtected(v:unknown,owner:string):ProtectedResident|null{
 if(!exact(v,["code","profile","movement","acceptedJourney","closure"],["advice"])||
  !memberCode(v.code,owner)||typeof v.profile!=="boolean"||!movement(v.movement)||
  typeof v.acceptedJourney!=="boolean"||!closure(v.closure))return null;
 if(Object.hasOwn(v,"advice")&&(!v.profile||!advice(v.advice)))return null;
 // Empty rows are prohibited: this list is sparse positive protection only.
 if(!v.profile&&v.movement==="none"&&!v.acceptedJourney&&v.closure==="none")return null;
 // Held closure cannot be represented without its actual carried/held/blocked
 // movement authority. Pending/affected can be positive owner-event evidence.
 if(v.closure==="held"&&v.movement!=="held"&&v.movement!=="blocked")return null;
 return Object.freeze({code:v.code,profile:v.profile,movement:v.movement,acceptedJourney:v.acceptedJourney,closure:v.closure,
  ...(advice(v.advice)?{advice:v.advice}:{})});
}
/** Decode exactly once per resident job. False => every lookup unknown and
 * ordinary authoritative fallback; no truncation of protected history.
 * Positive protection is usable even for an explicitly incomplete owner, but
 * absence only means known-untouched when ALL four sources are complete.
 */
export function decodeResidentProvenance(raw:unknown,expected:ResidentProvenanceContext):Decoder{
 if(!exact(expected,[...BINDING_KEYS,"owners"])||!Array.isArray(expected.owners)||expected.owners.length>RESIDENT_PROVENANCE_LIMITS.owners)return reject("invalid-expectation");
 const expectedBinding=Object.fromEntries(BINDING_KEYS.map(k=>[k,expected[k]]));
 if(!validBinding(expectedBinding)||!expected.owners.every(o=>ownerCode(o,expected.seed))||new Set(expected.owners).size!==expected.owners.length)return reject("invalid-expectation");
 if(!exact(raw,["version","binding","owners"])||raw.version!==RESIDENT_PROVENANCE_VERSION||!validBinding(raw.binding)||!Array.isArray(raw.owners))return reject("invalid-packet");
 const b=raw.binding;
 if(BINDING_KEYS.some(k=>k==="shard"?b.shard.index!==expected.shard.index||b.shard.count!==expected.shard.count:b[k]!==expected[k]))return reject("stale-binding");
 if(raw.owners.length!==expected.owners.length)return reject("owner-scope");
 const allowed=new Set(expected.owners),lookup=new Map<string,{complete:boolean;protected:Map<string,ProtectedResident>}>();
 const scopes:ResidentProvenanceOwner[]=[];let total=0;
 for(const row of raw.owners){
  if(!exact(row,["owner","complete","protected"])||!ownerCode(row.owner,expected.seed)||!allowed.has(row.owner)||lookup.has(row.owner)||
   !exact(row.complete,COMPLETE_KEYS)||!Array.isArray(row.protected))return reject("invalid-scope-row");
  const rawComplete=row.complete;
  if(!COMPLETE_KEYS.every(k=>typeof rawComplete[k]==="boolean"))return reject("invalid-scope-row");
  if(row.protected.length>RESIDENT_PROVENANCE_LIMITS.protectedRows-total)return reject("protected-budget");
  const complete=Object.freeze({profiles:rawComplete.profiles as boolean,movement:rawComplete.movement as boolean,journeys:rawComplete.journeys as boolean,closures:rawComplete.closures as boolean});
  const records:ProtectedResident[]=[],byCode=new Map<string,ProtectedResident>();
  for(const v of row.protected){
   const record=readProtected(v,row.owner);
   if(!record||byCode.has(record.code))return reject("invalid-protected-row");
   byCode.set(record.code,record);records.push(record);total++;
  }
  scopes.push(Object.freeze({owner:row.owner,complete,protected:Object.freeze(records)}));
  lookup.set(row.owner,{complete:COMPLETE_KEYS.every(k=>complete[k]),protected:byCode});
 }
 const binding=Object.freeze({...b,shard:Object.freeze({...b.shard})});
 const packet:ResidentProvenancePacket=Object.freeze({version:RESIDENT_PROVENANCE_VERSION,binding,owners:Object.freeze(scopes)});
 if(new TextEncoder().encode(JSON.stringify(packet)).byteLength>RESIDENT_PROVENANCE_LIMITS.bytes)return reject("byte-budget");
 function classify(owner:string,code:string):ResidentProvenance{
  const row=lookup.get(owner);
  if(!row||!memberCode(code,owner))return {kind:"unknown",reason:"scope"};
  const record=row.protected.get(code);
  if(record)return {kind:"protected",record};
  return row.complete?{kind:"known-untouched"}:{kind:"unknown",reason:"incomplete"};
 }
 return {ok:true,packet,classify};
}

/** Policy selection only. No caller currently installs this adapter. Actual
 * ground/anchor/route validation and main projection remain separate.
 * The intent must be the CURRENT authoritative schedule, not old route history.
 * A far walk result is a deferred geometry obligation, never a fake position.
 */
export type ResidentPolicyDecision="legacy-authority"|"preserve-protected-main"|"direct-stationary-anchor"|"validate-current-walk"|"defer-far-current-walk";
export function chooseResidentPolicy(provenance:ResidentProvenance,intent:"stationary"|"walking"|"unknown",
 reach?:Omit<ActiveLivingRoute,"active">):ResidentPolicyDecision{
 if(provenance.kind==="protected")return "preserve-protected-main";
 if(provenance.kind!=="known-untouched"||intent==="unknown")return "legacy-authority";
 if(intent==="stationary")return "direct-stationary-anchor";
 if(intent!=="walking")return "legacy-authority";
 return needsLivingRouteObstacleCheck({...reach,active:true})?"validate-current-walk":"defer-far-current-walk";
}
