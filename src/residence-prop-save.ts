import {commitTerminalWorldDelta,readWorldDelta,type DeltaCodec,type DeltaWrite} from "./world-entity-delta.ts";
import type {ResidencePhysicsProp} from "./prop-physics-pilot.ts";
import {PROP_PHYSICS_PROFILES as profiles,type PropVec3} from "./prop-physics-profile.ts";

export type PilotFracture=Readonly<{centreM:PropVec3;pieces:number}>;
export type PilotSaveScope=Readonly<{
 campaign:string;seed:string;interior:string;
 specs:readonly ResidencePhysicsProp[];halfWidthM:number;nearM:number;farM:number;
}>;
type PilotStorage=Pick<Storage,"getItem"|"setItem">;
const VERSION=1,MAX_BYTES=4096,MAX_BROKEN=4;
const storeKey=(s:PilotSaveScope)=>["advisor.residence-physics.v1",s.campaign,s.interior].map(encodeURIComponent).join(":");
function record(x:unknown):x is Record<string,unknown>{
 return !!x&&typeof x==="object"&&!Array.isArray(x);
}
function boundedCentre(p:unknown,s:PilotSaveScope):p is PropVec3{
 if(!Array.isArray(p)||p.length!==3||!p.every(i=>typeof i==="number"&&Number.isFinite(i)))return false;
 const [x,y,z]=p;
 return Math.abs(x)<=s.halfWidthM&&y>=0&&y<=2.55&&z>=s.nearM&&z<=s.farM;
}
function decode(raw:string,scope:PilotSaveScope):Map<string,PilotFracture>|undefined{
 if(!scope.campaign||!scope.seed||!scope.interior||raw.length>MAX_BYTES)return;
 let data:unknown;
 try{data=JSON.parse(raw);}catch{return;}
 if(!record(data)||data.version!==VERSION||data.campaign!==scope.campaign||
    data.seed!==scope.seed||data.interior!==scope.interior||!Array.isArray(data.broken)||
    data.broken.length>MAX_BROKEN)return;
 const allowed=new Map(scope.specs.map(s=>[s.id,profiles[s.profile].durability]));
 const map=new Map<string,PilotFracture>();
 let pieces=0;
 for(const item of data.broken){
  if(!record(item)||typeof item.id!=="string"||map.has(item.id)||!boundedCentre(item.centreM,scope))return;
  const expected=allowed.get(item.id)?.pieces;
  if(expected===undefined||item.pieces!==expected||(pieces+=expected)>4)return;
  map.set(item.id,{centreM:item.centreM,pieces:expected});
 }
 return map;
}
export function readPilotFractures(storage:PilotStorage|undefined,scope:PilotSaveScope){
 try {
  const raw=storage?.getItem(storeKey(scope));
  return raw?decode(raw,scope)??new Map<string,PilotFracture>():new Map<string,PilotFracture>();
 }catch{return new Map<string,PilotFracture>();}
}
export function writePilotFractures(storage:PilotStorage|undefined,scope:PilotSaveScope,values:ReadonlyMap<string,PilotFracture>){
 if(!storage||values.size>MAX_BROKEN)return false;
 try{
  const {campaign,seed,interior}=scope;
  const broken=[...values].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([id,v])=>({id,centreM:v.centreM,pieces:v.pieces}));
  const raw=JSON.stringify({version:VERSION,campaign,seed,interior,broken});
  if(!decode(raw,scope))return false;
  const key=storeKey(scope);
  // A single tiny snapshot; no crumb trail, scene state or fragment objects.
  storage.setItem(key,raw);
  return storage.getItem(key)===raw;
 }catch{return false;}
}

// Legacy snapshot is read only on the live path; existing saved breaks stay
// intact without migration, copying, deleting or writing a second record.
const deltaScope=(scope:PilotSaveScope,id:string)=>({campaign:scope.campaign,seed:scope.seed,owner:scope.interior,entity:id});
function fractureCodec(scope:PilotSaveScope,id:string):DeltaCodec<PilotFracture>{
 const spec=scope.specs.find(s=>s.id===id);
 const expected=spec&&profiles[spec.profile].durability?.pieces;
 return {kind:"prop-fracture-v1",decode(value){
  if(expected===undefined||!record(value)||Object.keys(value).length!==2||
     !boundedCentre(value.centreM,scope)||value.pieces!==expected)return;
  return {centreM:[...value.centreM] as PropVec3,pieces:expected};
 }};
}
export function readSavedPilotBreaks(storage:PilotStorage|undefined,scope:PilotSaveScope){
 const values=readPilotFractures(storage,scope);
 for(const spec of scope.specs){
  // Existing historical break wins. It is never copied into the new store.
  if(values.has(spec.id)||!profiles[spec.profile]?.durability)continue;
  const read=readWorldDelta(storage,deltaScope(scope,spec.id),fractureCodec(scope,spec.id));
  if(read.state==="present")values.set(spec.id,read.value);
 }
 return values;
}
export function saveAcceptedPilotBreak(storage:PilotStorage|undefined,scope:PilotSaveScope,id:string,
 value:PilotFracture,accepted:boolean):DeltaWrite{
 const codec=fractureCodec(scope,id);
 if(!accepted||!storage||codec.decode(value)===undefined)return "refused";
 // Never replace or duplicate an existing legacy mutation.
 const legacy=readPilotFractures(storage,scope).get(id);
 if(legacy)return JSON.stringify(legacy)===JSON.stringify({centreM:value.centreM,pieces:value.pieces})?"unchanged":"refused";
 const values=readSavedPilotBreaks(storage,scope);
 let pieces=0;
 for(const [key,v] of values)if(key!==id)pieces+=v.pieces;
 if(values.size>=MAX_BROKEN&&!values.has(id)||pieces+value.pieces>4)return "refused";
 return commitTerminalWorldDelta(storage,deltaScope(scope,id),codec,value,accepted);
}
