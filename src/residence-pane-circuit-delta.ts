/** Sparse derived aperture identity for an explicitly switched residence.
 * Room choices remain authoritative in the existing room-light delta.
 * No writes from opening a house or streaming arbitrary buildings. */
import type {NightGlowBuilding} from "./geometry-core.ts";
import {createResidenceRoomLightDeltas} from "./residence-room-light-delta.ts";
import {commitDefaultRelativeWorldDelta,readWorldDelta,type MutableDeltaStorage,type DeltaCodec} from "./world-entity-delta.ts";
type Scope=Readonly<{campaign:string;seed:string;owner:string}>;
type Saved=Readonly<{signature:string;rows:readonly (readonly [string,string])[]}>;
type PaneCircuitRecord=Readonly<{signature:string;mapping:ReadonlyMap<string,string|undefined>;manual:ReadonlyMap<string,boolean>}>;
const paneId=(v:unknown):v is string=>typeof v==="string"&&/^window\/[0-3]\/\d{1,3}$/.test(v);
const suffix=(v:unknown):v is string=>typeof v==="string"&&(v===""||(/^\/FLOOR\/[0-2]\/[A-Z0-9/-]+$/.test(v)&&v.length<=128));
const CODEC:DeltaCodec<Saved>={kind:"residence-pane-circuits-v1",decode(value){
 if(!value||typeof value!=="object")return;
 const v=value as Partial<Saved>;
 if(typeof v.signature!=="string"||!v.signature||v.signature.length>4096||!Array.isArray(v.rows)||!v.rows.length||v.rows.length>64||
  v.rows.some(r=>!Array.isArray(r)||r.length!==2||!paneId(r[0])||!suffix(r[1]))||new Set(v.rows.map(r=>r[0])).size!==v.rows.length)return;
 return {signature:v.signature,rows:v.rows.map(r=>[r[0],r[1]])};
}};
const identity=(scope:Scope)=>({...scope,entity:scope.owner+"/PANE-CIRCUIT"});
const exactPanes=(building:NightGlowBuilding,rows:readonly (readonly [string,string])[])=>building.panes?.length===rows.length&&
 building.panes.every((p,i)=>p.id===rows[i]?.[0]);
export function retainSwitchedPaneCircuits(storage:MutableDeltaStorage|undefined,scope:Scope,building:NightGlowBuilding,record:PaneCircuitRecord,accepted:boolean){
 if(!accepted||building.code!==scope.owner||!building.panes)return "refused";
 const rows=building.panes.map(p=>{
  const key=record.mapping.get(p.id);
  return [p.id,key===undefined?"":key.startsWith(scope.owner+"/")?key.slice(scope.owner.length):"!"] as const;
 });
 if(record.mapping.size!==rows.length||rows.some(([p])=>!record.mapping.has(p)))return "refused";
 const next=CODEC.decode({signature:record.signature,rows});if(!next)return "refused";
 const id=identity(scope),old=readWorldDelta(storage,id,CODEC);
 if(old.state==="invalid")return "refused";
 return commitDefaultRelativeWorldDelta(storage,id,CODEC,old.state==="present"?old.value:undefined,next,true);
}
export function readSwitchedPaneCircuits(storage:MutableDeltaStorage|undefined,scope:Scope,building:NightGlowBuilding,signature:string):PaneCircuitRecord|undefined{
 if(scope.owner!==building.code||!building.panes)return;
 const result=readWorldDelta(storage,identity(scope),CODEC);
 if(result.state!=="present"||result.value.signature!==signature||!exactPanes(building,result.value.rows))return;
 const mapping=new Map(result.value.rows.map(([id,key])=>[id,key?scope.owner+key:undefined]));
 const keys=[...new Set([...mapping.values()].filter((k):k is string=>!!k))];
 const manual=createResidenceRoomLightDeltas(storage,scope).initialChoices(keys);
 return {signature,mapping,manual};
}
