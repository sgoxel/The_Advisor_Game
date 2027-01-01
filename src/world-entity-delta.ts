/** Permanent sparse player changes (WP-S010-008-005).
 * Never a tile/cache entry. One independently validated sparse state per
 * campaign, seed, owner, entity and mutation kind. No write on observation.
 * Domain callers own authority; this store cannot authorize gameplay.
 */
import {isValidSeedCode} from "./config.ts";
export type DeltaStorage=Pick<Storage,"getItem"|"setItem">;
export type MutableDeltaStorage=DeltaStorage&Pick<Storage,"removeItem">;
export type WorldDeltaScope=Readonly<{campaign:string;seed:string;owner:string;entity:string}>;
export type DeltaCodec<T>=Readonly<{kind:string;decode(value:unknown):T|undefined}>;
export type DeltaRead<T>={state:"missing"}|{state:"invalid"}|{state:"present";value:T};
export type DeltaWrite="saved"|"unchanged"|"refused";
const PREFIX="advisor.world-entity-delta.v1",MAX_BYTES=8192;
const bounded=(v:unknown,max:number):v is string=>typeof v==="string"&&v.length>0&&v.length<=max;
function canonical(s:WorldDeltaScope):boolean{
 if(!bounded(s.campaign,96)||!/^[A-Za-z0-9-]+$/.test(s.campaign)||!isValidSeedCode(s.seed)||
    !bounded(s.owner,1024)||!s.owner.startsWith(s.seed+"/")||!bounded(s.entity,2048))return false;
 if(s.entity.startsWith(s.owner+"/"))return true;
 // Native authored prop IDs are serialized [seed, owner, recipe, slot].
 try{
  const p:unknown=JSON.parse(s.entity);
  return Array.isArray(p)&&p.length>=3&&p.length<=8&&p[0]===s.seed&&p[1]===s.owner&&
   p.every(e=>bounded(e,1024))&&JSON.stringify(p)===s.entity;
 }catch{return false;}
}
export function worldDeltaStorageKey<T>(scope:WorldDeltaScope,codec:DeltaCodec<T>):string|undefined{
 if(!canonical(scope)||!bounded(codec.kind,64)||!/^[-a-z0-9]+$/.test(codec.kind))return;
 try{return [PREFIX,scope.campaign,scope.seed,scope.owner,scope.entity,codec.kind].map(encodeURIComponent).join(":");}
 catch{return;}
}
function payload<T>(scope:WorldDeltaScope,codec:DeltaCodec<T>,value:T):string{
 const body={version:1,campaign:scope.campaign,seed:scope.seed,owner:scope.owner,entity:scope.entity,kind:codec.kind,value};
 let hash=2166136261;
 const encoded=JSON.stringify(body);
 for(let i=0;i<encoded.length;i++)hash=Math.imul(hash^encoded.charCodeAt(i),16777619);
 return JSON.stringify({...body,checksum:(hash>>>0).toString(16).padStart(8,"0")});
}
export function readWorldDelta<T>(storage:DeltaStorage|undefined,scope:WorldDeltaScope,codec:DeltaCodec<T>):DeltaRead<T>{
 const k=worldDeltaStorageKey(scope,codec);
 if(!storage||!k)return {state:"invalid"};
 try{
  const raw=storage.getItem(k);
  if(raw===null)return {state:"missing"};
  if(raw.length>MAX_BYTES)return {state:"invalid"};
  const parsed=JSON.parse(raw);
  const value=codec.decode(parsed?.value);
  // Exact normalized envelope, including all identities and no extra fields.
  if(value===undefined||payload(scope,codec,value)!==raw)return {state:"invalid"};
  return {state:"present",value};
 }catch{return {state:"invalid"};}
}
/** Irreversible transition only. A repeated accepted event or late callback
 * cannot replace a recorded terminal delta. Corrupt data is not overwritten.
 * No multi-tab atomicity is claimed for synchronous browser storage.
 */
export function commitTerminalWorldDelta<T>(storage:DeltaStorage|undefined,scope:WorldDeltaScope,
 codec:DeltaCodec<T>,candidate:unknown,accepted:boolean):DeltaWrite{
 if(!accepted||!storage)return "refused";
 const k=worldDeltaStorageKey(scope,codec);if(!k)return "refused";
 try{
  const value=codec.decode(candidate);if(value===undefined)return "refused";
  const raw=payload(scope,codec,value);
  if(raw.length>MAX_BYTES)return "refused";
  const before=readWorldDelta(storage,scope,codec);
  if(before.state==="invalid")return "refused";
  if(before.state==="present")return payload(scope,codec,before.value)===raw?"unchanged":"refused";
  storage.setItem(k,raw);
  return storage.getItem(k)===raw?"saved":"refused";
 }catch{return "refused";}
}

/** A reversible state relative to its procedural default (undefined).
 * Compare the actual current state before changing the one exact entity.
 * Restoring the default removes only the verified existing record, never an
 * owner's other changes. Synchronous storage is not a multi-tab transaction.
 */
export function commitDefaultRelativeWorldDelta<T>(storage:MutableDeltaStorage|undefined,scope:WorldDeltaScope,
 codec:DeltaCodec<T>,expected:T|undefined,next:T|undefined,accepted:boolean):DeltaWrite{
 if(!accepted||!storage)return "refused";
 const k=worldDeltaStorageKey(scope,codec);if(!k)return "refused";
 try{
  const before=expected===undefined?undefined:codec.decode(expected);
  const after=next===undefined?undefined:codec.decode(next);
  if(expected!==undefined&&before===undefined||next!==undefined&&after===undefined)return "refused";
  const oldRaw=before===undefined?null:payload(scope,codec,before),newRaw=after===undefined?null:payload(scope,codec,after);
  if((oldRaw?.length??0)>MAX_BYTES||(newRaw?.length??0)>MAX_BYTES)return "refused";
  if(oldRaw===newRaw)return "unchanged";
  const current=readWorldDelta(storage,scope,codec);
  if(current.state==="invalid")return "refused";
  const currentRaw=current.state==="missing"?null:payload(scope,codec,current.value);
  if(currentRaw===newRaw)return "unchanged";
  if(currentRaw!==oldRaw||storage.getItem(k)!==currentRaw)return "refused";
  if(newRaw===null)storage.removeItem(k);else storage.setItem(k,newRaw);
  return storage.getItem(k)===newRaw?"saved":"refused";
 }catch{return "refused";}
}
