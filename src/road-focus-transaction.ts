/** A single bounded write-ahead record for one accepted local closure and
 * the exact carried-focus checkpoint under the existing campaign Web Lock.
 * The owner and focus keys stay independent in ordinary operation. No
 * enumeration, history reconstruction, mutation on observation or second
 * source of world authority. The caller must hold the exclusive lock for
 * begin/commit and recovery before opening the domain stores. */
import type {CampaignRecord} from "./campaign.ts";
import type {MutableDeltaStorage} from "./world-entity-delta.ts";
import {focusCheckpointStore,residentFocusStorageKey} from "./resident-focus-storage.ts";
import {roadClosureOwnerStorageKey,validRoadClosureOwnerStorageValue} from "./route-obstacle-delta.ts";
type Raw=string|null;
type Pair={owner:string;ownerBefore:Raw;ownerAfter:Raw;focusBefore:Raw;focusAfter:Raw};
type Stage=Pair&{ownerKey:string};
type Result="saved"|"pending"|"refused";
const MAX_FOCUS=256*1024,MAX_OWNER=8192,MAX_JOURNAL=2*(2*MAX_FOCUS+2*MAX_OWNER)+8192;
const rawBound=(r:unknown,max:number):r is Raw=>r===null||typeof r==="string"&&r.length<=max;
function checksum(s:string){let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return (h>>>0).toString(16).padStart(8,"0");}
export function roadFocusJournalKey(campaign:CampaignRecord,foundation:string){
 return residentFocusStorageKey(campaign,foundation)+"/local-road-journal-v1";
}
export function createRoadFocusTransaction(storage:MutableDeltaStorage,campaign:CampaignRecord,foundation:string){
 const focusKey=residentFocusStorageKey(campaign,foundation),journalKey=roadFocusJournalKey(campaign,foundation);
 const ownerKey=(owner:string)=>roadClosureOwnerStorageKey(campaign.id,campaign.seed,owner);
 let stage:Stage|undefined,blocked=false;
 function focusTick(raw:Raw){
   if(raw===null)return -1;
   const proof=focusCheckpointStore({getItem:k=>k===focusKey?raw:null,setItem(){throw Error("read only");}},campaign,foundation).load();
   return proof.kind==="found"?proof.receipt.tick:undefined;
 }
 function valid(p:unknown):p is Pair{
   if(!p||typeof p!=="object"||Array.isArray(p)||Object.keys(p).length!==5)return false;
   const r=p as Pair;
   if(typeof r.owner!=="string"||!ownerKey(r.owner)||
      !rawBound(r.ownerBefore,MAX_OWNER)||!rawBound(r.ownerAfter,MAX_OWNER)||r.ownerBefore===r.ownerAfter||
      !rawBound(r.focusBefore,MAX_FOCUS)||!rawBound(r.focusAfter,MAX_FOCUS)||
      !validRoadClosureOwnerStorageValue(campaign.id,campaign.seed,r.owner,r.ownerBefore)||
      !validRoadClosureOwnerStorageValue(campaign.id,campaign.seed,r.owner,r.ownerAfter))return false;
   const before=focusTick(r.focusBefore),after=focusTick(r.focusAfter);
   return before!==undefined&&after!==undefined&&after>=before;
 }
 function encode(p:Pair){const payload=JSON.stringify(p);return JSON.stringify({payload,sum:checksum(payload)});}
 function decode(raw:string):Pair|undefined{
   if(raw.length>MAX_JOURNAL)return;
   try{
     const outer=JSON.parse(raw);
     if(!outer||typeof outer.payload!=="string"||outer.sum!==checksum(outer.payload))return;
     const p=JSON.parse(outer.payload);return valid(p)&&encode(p)===raw?p:undefined;
   }catch{return;}
 }
 function put(key:string,raw:Raw){if(raw===null)storage.removeItem(key);else storage.setItem(key,raw);return storage.getItem(key)===raw;}
 /** Foreign divergence never gets overwritten, including after a crash. */
 function apply(p:Pair,raw:string):Result{
   const k=ownerKey(p.owner)!;
   try{
     const a=storage.getItem(k),b=storage.getItem(focusKey);
     if((a!==p.ownerBefore&&a!==p.ownerAfter)||(b!==p.focusBefore&&b!==p.focusAfter))return "refused";
     if(a!==p.ownerAfter&&!put(k,p.ownerAfter))return "pending";
     if(b!==p.focusAfter&&!put(focusKey,p.focusAfter))return "pending";
     if(storage.getItem(k)!==p.ownerAfter||storage.getItem(focusKey)!==p.focusAfter||storage.getItem(journalKey)!==raw)return "refused";
     return put(journalKey,null)?"saved":"pending";
   }catch{return "pending";}
 }
 const port:MutableDeltaStorage={
   getItem(key){if(stage){if(key===stage.ownerKey)return stage.ownerAfter;if(key===focusKey)return stage.focusAfter;}return storage.getItem(key);},
   setItem(key,value){
     if(blocked)throw Error("Road transaction needs recovery");
     if(!stage){storage.setItem(key,value);return;}
     if(key===stage.ownerKey&&rawBound(value,MAX_OWNER)){stage.ownerAfter=value;return;}
     if(key===focusKey&&rawBound(value,MAX_FOCUS)){stage.focusAfter=value;return;}
     throw Error("Unrelated write during road transaction");
   },
   removeItem(key){
     if(blocked)throw Error("Road transaction needs recovery");
     if(!stage){storage.removeItem(key);return;}
     if(key===stage.ownerKey){stage.ownerAfter=null;return;}
     throw Error("Unrelated removal during road transaction");
   }
 };
 return {
   port,
   recover(): "empty"|Result{
     if(stage)return "refused";
     try{
       const raw=storage.getItem(journalKey);if(raw===null){blocked=false;return "empty";}
       const p=decode(raw);if(!p){blocked=true;return "refused";}
       const result=apply(p,raw);blocked=result!=="saved";return result;
     }catch{blocked=true;return "pending";}
   },
   begin(owner:string):boolean{
     if(blocked||stage)return false;
     try{
       if(storage.getItem(journalKey)!==null)return false;
       const key=ownerKey(owner);if(!key)return false;
       const a=storage.getItem(key),b=storage.getItem(focusKey);
       if(!validRoadClosureOwnerStorageValue(campaign.id,campaign.seed,owner,a)||focusTick(b)===undefined)return false;
       stage={owner,ownerKey:key,ownerBefore:a,ownerAfter:a,focusBefore:b,focusAfter:b};return true;
     }catch{return false;}
   },
   /** Only the host calls abort before any accepted staged mutation. If a
    * commit is refused, its in-memory domain actor state must not be used
    * further; reopen the campaign under the lock from the durable receipts. */
   abort(){if(stage){stage=undefined;return true;}return false;},
   commit():Result{
     if(!stage||blocked)return "refused";
     const {ownerKey:k,...p}=stage;stage=undefined;
     try{
       if(!valid(p)||storage.getItem(journalKey)!==null||
          storage.getItem(k)!==p.ownerBefore||storage.getItem(focusKey)!==p.focusBefore){blocked=true;return "refused";}
       const raw=encode(p);if(raw.length>MAX_JOURNAL){blocked=true;return "refused";}
       if(!put(journalKey,raw)){blocked=true;return "refused";}
       // The durable record makes the accepted pair recoverable; finish the
       // independent existing keys, leaving it intact on a failed write.
       const result=apply(p,raw);blocked=result!=="saved";return result;
     }catch{blocked=true;return "pending";}
   }
 };
}
