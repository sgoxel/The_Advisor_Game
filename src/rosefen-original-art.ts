import type {PoiDressingStreamReceipt} from "./poi-dressing-native-adapter.ts";
import type {OrchardBuilder} from "./orchard-art-metadata.ts";
import type {ThemedWorldProp,ThemedWorldSource} from "./themed-world-scene.ts";
import {selectThemedRenderProps,type ThemedRenderCandidate,type ThemedPropQuality} from "./themed-render-budget.ts";
export const ROSEFEN_ART={family:"rosefen-shrine",kind:"glazed-bronze-collar-incense-dish",variant:0} as const;
export type RosefenArtKey=typeof ROSEFEN_ART;
export const ROSEFEN_GROUP="rosefen-shrine/glazed-bronze-collar-incense-dish/0";
export const ROSEFEN_SIZE=[.24,.13,.23] as const,ROSEFEN_TRIANGLES=144,ROSEFEN_RADIUS=12;
export type RosefenEmitter=(builder:OrchardBuilder)=>void;
export type RosefenSlot=Readonly<{serial:number}>;
export type NativeShrineOffering=Readonly<{id:string;owner:string;sourceId:string;serial:number;x:number;y:number;z:number;yaw:number}>;
function supportedOfferingID(id:string,owner:string){
 let identity:unknown;try{identity=JSON.parse(id);}catch{return false;}
 return Array.isArray(identity)&&identity.length===3&&identity[0]===owner&&identity[1]==="poi-themed-dressing-v1"&&
  typeof identity[2]==="string"&&/^support\/landmark\/\d+\/exposed-top\/[0-3]$/.test(identity[2])&&
  JSON.stringify(identity)===id;
}
/** The native adapter emits only an authored, collision-checked plinth support.
 * Its stream ID retains the canonical owner and support key. Preserve this
 * receipt when projecting the currently installed tile into presentation;
 * never infer a support from the camera, a named shrine or model art alone. */
export function nativePoiRenderProp(r:PoiDressingStreamReceipt,seed:string,tileKey:string,serial:number):ThemedWorldProp{
 const base={id:r.id,art:{family:"poi" as const,kind:r.model,variant:r.variant},x:r.x,y:r.y,z:r.z,yaw:r.yaw};
 if(r.theme!=="poi-shrine"||r.model!=="votive-incense-dish"||r.variant!==1||
  !/^[A-Za-z0-9-]{1,96}$/.test(seed)||!tileKey.startsWith(seed+"/PLANET/")||!r.owner.startsWith(seed+"/")||
  !Number.isSafeInteger(serial)||serial<=0||![r.x,r.y,r.z,r.yaw].every(Number.isFinite))return base;
 if(!supportedOfferingID(r.id,r.owner))return base;
 return {...base,shrineOffering:{id:r.id,owner:r.owner,sourceId:"exterior/"+tileKey,serial,x:r.x,y:r.y,z:r.z,yaw:r.yaw}};
}
export function rosefenStockSlot(source:Pick<ThemedWorldSource,"id"|"serial">,row:ThemedWorldProp):RosefenSlot|undefined{
 const native=row.shrineOffering;
 if(native&&source.id===native.sourceId&&Number.isSafeInteger(source.serial)&&source.serial>0&&native.serial===source.serial&&
  row.id===native.id&&supportedOfferingID(native.id,native.owner)&&source.id.startsWith("exterior/"+native.owner.split("/")[0]+"/PLANET/")&&
  row.x===native.x&&row.y===native.y&&row.z===native.z&&row.yaw===native.yaw&&row.art.family==="poi"&&row.art.kind==="votive-incense-dish"&&row.art.variant===1&&
  [row.x,row.y,row.z,row.yaw].every(Number.isFinite)&&!row.residenceLight&&!row.scale&&!row.heightScale)return {serial:source.serial};
}
type State="idle"|"loading"|"ready"|"failed"|"disposed";
type Body=Readonly<{buildRosefenOriginalArt:RosefenEmitter}>;
export function createDeferredRosefenArt(onReady:()=>void,onFailure:(error:unknown)=>void,
 load:()=>Promise<Body>=()=>import("./rosefen-original-art-body.ts"),validate:(emitter:RosefenEmitter)=>boolean=()=>true){
 let state:State="idle",emitter:RosefenEmitter|undefined,pending:Promise<void>|undefined;
 return {ensure(){if(state!=="idle")return pending;state="loading";pending=Promise.resolve().then(load).then(body=>{
  if(state==="disposed")return;
  if(typeof body.buildRosefenOriginalArt!=="function"||!validate(body.buildRosefenOriginalArt))throw Error("Invalid Rosefen art");
  emitter=body.buildRosefenOriginalArt;state="ready";onReady();
 }).catch(error=>{if(state==="disposed")return;state="failed";emitter=undefined;onFailure(error);});return pending;},
 get state(){return state;},get emitter(){return emitter;},dispose(){state="disposed";emitter=undefined;}};
}
type Loader=ReturnType<typeof createDeferredRosefenArt>;
/** An exact selected singleton group can trade one mesh without increasing
 * the selected group/ID budgets. No background prefetch; no new source ID. */
export function selectRosefenOriginal<T extends ThemedRenderCandidate&{rosefen?:RosefenSlot}>(rows:readonly T[],quality:ThemedPropQuality,active:ReadonlySet<string>,loader:Loader,
 alternate:(stock:T)=>T,admit:(row:T)=>boolean,alreadyRendered: (row:T)=>boolean=()=>false){
 const stock=selectThemedRenderProps(rows,quality,active),old=stock.selected.find(row=>row.rosefen&&rows.filter(q=>q.group===row.group).length===1);
 if(!old)return {rows,retry:false};
 const near=old.distanceM<=ROSEFEN_RADIUS;
 if(!loader.emitter){if(near&&loader.state==="idle")void loader.ensure();return {rows,retry:false};}
 const next=alternate(old);
 // When leaving the close interval, reserve the original upload before
 // withdrawing the exact already-rendered alternate. Never start it afar.
 if(!near&&(!alreadyRendered(next)||admit(old)))return {rows,retry:false};
 const proposed=rows.map(row=>row===old?next:row),picked=selectThemedRenderProps(proposed,quality,active);
 const ids=new Set(stock.selected.map(row=>row.id));
 if(next.id!==old.id||next.group!==ROSEFEN_GROUP||next.triangles!==ROSEFEN_TRIANGLES||
  picked.selected.length!==ids.size||picked.selected.some(row=>!ids.has(row.id))||!picked.selected.includes(next)||
  new Set(picked.selected.map(row=>row.group)).size>new Set(stock.selected.map(row=>row.group)).size)return {rows,retry:false};
 if(!near)return {rows:proposed,retry:true};
 if(!admit(next))return {rows,retry:true};
 return {rows:proposed,retry:false};
}
