import type {OrchardBuilder} from "./orchard-art-metadata.ts";
import type {ThemedWorldProp,ThemedWorldSource} from "./themed-world-scene.ts";
import {selectThemedRenderProps,type ThemedRenderCandidate,type ThemedPropQuality} from "./themed-render-budget.ts";
export const ROSEFEN_SOURCE="exterior/ADVISOR-0126-ALDERWICK/PLANET/v5/F4/L21/1298950/1272350/PATCH";
export const ROSEFEN_DISH_ID=JSON.stringify(["ADVISOR-0126-ALDERWICK/v4/CONT/1/COUNTRY/2/SITE/1","poi-themed-dressing-v1","support/landmark/10/exposed-top/2"]);
export const ROSEFEN_ART={family:"rosefen-shrine",kind:"glazed-bronze-collar-incense-dish",variant:0} as const;
export type RosefenArtKey=typeof ROSEFEN_ART;
export const ROSEFEN_GROUP="rosefen-shrine/glazed-bronze-collar-incense-dish/0";
export const ROSEFEN_SIZE=[.24,.13,.23] as const,ROSEFEN_TRIANGLES=144,ROSEFEN_RADIUS=12;
export type RosefenEmitter=(builder:OrchardBuilder)=>void;
export type RosefenSlot=Readonly<{serial:number}>;
export function rosefenStockSlot(source:Pick<ThemedWorldSource,"id"|"serial">,row:ThemedWorldProp):RosefenSlot|undefined{
 if(source.id===ROSEFEN_SOURCE&&Number.isSafeInteger(source.serial)&&source.serial>0&&row.id===ROSEFEN_DISH_ID&&
  row.art.family==="poi"&&row.art.kind==="votive-incense-dish"&&row.art.variant===1&&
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
