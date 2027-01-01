/** Existing durable sparse focus/closure exception stores. No writes, native
 * geometry, population scan or historic route reconstruction. Local absence
 * is normal untouched after valid read; corrupt or unrestored rows are local
 * exceptions, not a mandate to simulate all other residents. */
import type {CampaignRecord} from "./campaign.ts";
import {focusCheckpointStore} from "./resident-focus-storage.ts";
import {roadFocusJournalKey} from "./road-focus-transaction.ts";
import {roadClosureOwnerStorageKey,validRoadClosureOwnerStorageValue} from "./route-obstacle-delta.ts";
export function readLocalResidentExceptionScope(storage:Pick<Storage,"getItem">|undefined,campaign:CampaignRecord,foundation:string,
 owners:readonly string[],focusRestored:boolean){
 if(!storage||owners.length>64||new Set(owners).size!==owners.length)return null;
 try{
  // Do not claim absence while an accepted road/focus pair awaits recovery.
  if(storage.getItem(roadFocusJournalKey(campaign,foundation))!==null)return null;
  const saved=focusCheckpointStore({getItem:key=>storage.getItem(key),setItem(){throw Error("read only");}},campaign,foundation).load();
  if(saved.kind==="invalid")return null;
  const unrestored=new Set<string>();
  if(saved.kind==="found"){
   if(saved.receipt.walks.length>1024)return null;
   const seen=new Set<string>();
   for(const raw of saved.receipt.walks){
    if(!raw||typeof raw!=="object")return null;
    const code=(raw as {code?:unknown}).code;
    if(typeof code!=="string"||!code.startsWith(campaign.seed+"/")||
      !/^v\d+\/CONT\/\d+\/COUNTRY\/\d+\/SETTLEMENT\/v\d+\/CITY\/\d+(?:\/VILLAGE\/\d+)?\/RESIDENT\/(0|[1-9]\d*)$/.test(code.slice(campaign.seed.length+1))||seen.has(code))return null;
    seen.add(code);if(!focusRestored)unrestored.add(code.slice(0,code.lastIndexOf("/RESIDENT/")));
   }
  }
  const rows:{owner:string;movement:boolean;closures:boolean;closureWitness:string;closureEntities?:readonly string[]}[]=[];
  for(const owner of owners){
   const key=roadClosureOwnerStorageKey(campaign.id,campaign.seed,owner);
   if(!key)return null;
   const raw=storage.getItem(key),valid=validRoadClosureOwnerStorageValue(campaign.id,campaign.seed,owner,raw);
   // Exact validated envelope checksum (not route geometry) distinguishes a
   // changed owner delta in the main-only acceptance witness.
   const decoded=raw!==null&&valid?JSON.parse(raw):undefined,witness=raw===null?"open":valid?decoded.checksum:"invalid";
   rows.push({owner,movement:!unrestored.has(owner),closures:valid&&!unrestored.has(owner),closureWitness:witness,
     ...(valid&&!unrestored.has(owner)?{closureEntities:decoded?decoded.value.edges.map((suffix:string)=>owner+suffix):[]}: {})});
  }
  return rows;
 }catch{return null;}
}
