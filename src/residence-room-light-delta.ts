/** Permanent manual room-light switches, separate from lazy geometry and
 * session state. An absent key is the procedural ON default. No persisted
 * render receipt, floor load, day/night transition or debug access.
 */
import {commitDefaultRelativeWorldDelta,readWorldDelta,type DeltaCodec,type MutableDeltaStorage} from "./world-entity-delta.ts";
type Scope=Readonly<{campaign:string;seed:string;owner:string}>;
const OFF:DeltaCodec<false>={kind:"room-light-off-v1",decode:value=>value===false?false:undefined};
// Compatible envelope: old explicit OFF records remain valid. A manually
// lit daytime room stores true; absent means the current house default.
const CHOICE:DeltaCodec<boolean>={kind:OFF.kind,decode:value=>typeof value==="boolean"?value:undefined};
export function createResidenceRoomLightDeltas(storage:MutableDeltaStorage|undefined,scope:Scope){
 let known:ReadonlySet<string>=new Set();
 return {
  /** Only current native circuit identities; reading never creates a save. */
  initialOff(keys:readonly string[]):ReadonlySet<string>{
   if(keys.length>15||new Set(keys).size!==keys.length||
      keys.some(key=>typeof key!=="string"||!key.startsWith(scope.owner+"/")||key.length>2048)){
    known=new Set();return new Set();
   }
   known=new Set(keys);
   return new Set(keys.filter(entity=>readWorldDelta(storage,{...scope,entity},OFF).state==="present"));
  },
  initialChoices(keys:readonly string[]):ReadonlyMap<string,boolean>{
   if(keys.length>15||new Set(keys).size!==keys.length||keys.some(key=>!key.startsWith(scope.owner+"/")||key.length>2048)){known=new Set();return new Map();}
   known=new Set(keys);const result=new Map<string,boolean>();
   for(const entity of keys){const value=readWorldDelta(storage,{...scope,entity},CHOICE);if(value.state==="present")result.set(entity,value.value);}
   return result;
  },
  setChoice(entity:string,enabled:boolean,accepted:boolean){
   if(!accepted||!known.has(entity)||typeof enabled!=="boolean")return "refused" as const;
   const before=readWorldDelta(storage,{...scope,entity},CHOICE);
   if(before.state==="invalid")return "refused" as const;
   return commitDefaultRelativeWorldDelta(storage,{...scope,entity},CHOICE,before.state==="present"?before.value:undefined,enabled,accepted);
  },
  /** Only after the trusted native switch accepted an actual change. */
  set(entity:string,wasEnabled:boolean,enabled:boolean,accepted:boolean){
   if(!accepted||!known.has(entity)||typeof wasEnabled!=="boolean"||typeof enabled!=="boolean")return "refused" as const;
   if(wasEnabled===enabled)return "unchanged" as const;
   return commitDefaultRelativeWorldDelta(storage,{...scope,entity},OFF,
    wasEnabled?undefined:false,enabled?undefined:false,accepted);
  },
 };
}
