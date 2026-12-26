import {selectThemedRenderProps,type ThemedRenderCandidate,type ThemedPropQuality} from "./themed-render-budget.ts";
import type {WestwatchEmitter} from "./westwatch-capital-metadata.ts";
type Body={buildWestwatchCapital:WestwatchEmitter};
export function createDeferredWestwatchCapital(ready:()=>void,fail:(e:unknown)=>void,load:()=>Promise<Body>=()=>import("./westwatch-capital-body.ts"),validate:(emitter:WestwatchEmitter)=>boolean=()=>true){
 let state:"idle"|"loading"|"ready"|"failed"|"disposed"="idle",emitter:WestwatchEmitter|undefined,pending:Promise<void>|undefined;
 return {ensure(){if(state!=="idle")return pending;state="loading";pending=Promise.resolve().then(load).then(b=>{if(state==="disposed")return;if(typeof b.buildWestwatchCapital!=="function"||!validate(b.buildWestwatchCapital))throw Error("Invalid art");emitter=b.buildWestwatchCapital;state="ready";ready();}).catch(e=>{if(state==="disposed")return;state="failed";emitter=undefined;fail(e);});return pending;},get state(){return state;},get emitter(){return emitter;},dispose(){state="disposed";emitter=undefined;}};
}
export function selectWestwatchCapital<T extends ThemedRenderCandidate&{westwatch?:number}>(rows:readonly T[],quality:ThemedPropQuality,active:ReadonlySet<string>,loader:ReturnType<typeof createDeferredWestwatchCapital>,alternate:(row:T)=>T,admit:(row:T)=>boolean){
 if(!rows.some(p=>p.westwatch&&p.distanceM<=12))return {rows,retry:false};
 const stock=selectThemedRenderProps(rows,quality,active).selected;
 const old=stock.find(p=>p.westwatch&&p.distanceM<=12&&rows.filter(q=>q.group===p.group).length===1);
 if(!old)return {rows,retry:false};
 if(!loader.emitter){if(loader.state==="idle")void loader.ensure();return {rows,retry:false};}
 const next=alternate(old),proposed=rows.map(p=>p===old?next:p),selected=selectThemedRenderProps(proposed,quality,active).selected,ids=new Set(stock.map(p=>p.id));
 if(selected.length!==ids.size||selected.some(p=>!ids.has(p.id))||!selected.includes(next)||!admit(next))return {rows,retry:true};
 return {rows:proposed,retry:false};
}
