import {selectThemedRenderProps,type ThemedRenderCandidate,type ThemedPropQuality} from "./themed-render-budget.ts";
import type {HarborArtEmitter} from "./harbor-art-metadata.ts";
type State="idle"|"loading"|"ready"|"failed"|"disposed";
export function createDeferredHarborArt(onReady:()=>void,onFailure:(e:unknown)=>void,validate:(e:HarborArtEmitter)=>boolean,load:()=>Promise<{buildHarborArt:HarborArtEmitter}>=()=>import("./harbor-art-body.ts")){
 let state:State="idle",emitter:HarborArtEmitter|undefined,pending:Promise<void>|undefined;
 return {ensure(){if(state!=="idle")return pending;state="loading";pending=Promise.resolve().then(load).then(m=>{if(state==="disposed")return;if(typeof m.buildHarborArt!=="function"||!validate(m.buildHarborArt))throw Error("Invalid Harbor geometry");emitter=m.buildHarborArt;state="ready";onReady();}).catch(e=>{if(state==="disposed")return;emitter=undefined;state="failed";onFailure(e);});return pending;},get state(){return state;},get emitter(){return emitter;},dispose(){state="disposed";emitter=undefined;}};
}
export function selectHarborCandidates<T extends ThemedRenderCandidate&{harbor?:number}>(rows:readonly T[],quality:ThemedPropQuality,active:ReadonlySet<string>,loader:ReturnType<typeof createDeferredHarborArt>,alternate:(p:T)=>T,admit:(p:T)=>boolean,owned:(p:T)=>boolean=p=>p.harbor!==undefined){
 const stock=selectThemedRenderProps(rows,quality,active).selected;
 const eligible=stock.filter(r=>owned(r)&&r.distanceM<=12&&rows.filter(q=>q.group===r.group).length===1);
 if(eligible.length!==1)return {rows,retry:false};
 if(!loader.emitter){if(loader.state==="idle")void loader.ensure();return {rows,retry:false};}
 const old=eligible[0],next=alternate(old),proposed=rows.map(q=>q===old?next:q),selected=selectThemedRenderProps(proposed,quality,active).selected,ids=new Set(stock.map(q=>q.id));
 return selected.length===ids.size&&selected.every(p=>ids.has(p.id))&&selected.includes(next)&&admit(next)?{rows:proposed,retry:false}:{rows,retry:true};
}
