import {selectThemedRenderProps,type ThemedRenderCandidate,type ThemedPropQuality} from "./themed-render-budget.ts";
import type {AldArtEmitter,AldSlot} from "./ald-original-art-metadata.ts";
type State="idle"|"loading"|"ready"|"failed"|"disposed";
type Body=Readonly<{buildAldOriginalArt:AldArtEmitter}>;
export function createDeferredAldOriginalArt(onReady:()=>void,onFailure:(error:unknown)=>void,load:()=>Promise<Body>=()=>import("./ald-original-art-body.ts"),validate:(emitter:AldArtEmitter)=>boolean=()=>true){
 let state:State="idle",emitter:AldArtEmitter|undefined,pending:Promise<void>|undefined;
 return {ensure(){if(state!=="idle")return pending;state="loading";pending=Promise.resolve().then(load).then(body=>{if(state==="disposed")return;if(typeof body.buildAldOriginalArt!=="function"||!validate(body.buildAldOriginalArt))throw Error("Invalid deferred Ald original art");emitter=body.buildAldOriginalArt;state="ready";onReady();}).catch(e=>{if(state==="disposed")return;emitter=undefined;state="failed";onFailure(e);});return pending;},get state(){return state;},get emitter(){return emitter;},dispose(){state="disposed";emitter=undefined;}};
}
type Loader=ReturnType<typeof createDeferredAldOriginalArt>;
/** Only replace a dedicated singleton stock batch after the new singleton is
 * selected and its complete upload reserved. A rejected alternate preserves
 * all normal IDs and their previous stock materials, including shared peers. */
export function selectAldOriginalCandidates<T extends ThemedRenderCandidate & {ald?:AldSlot}>(rows:readonly T[],quality:ThemedPropQuality,active:ReadonlySet<string>,loader:Loader,
 makeAlternate:(stock:T)=>T,alreadyRendered:(row:T)=>boolean,admitAlternate:(row:T)=>boolean){
 const stock=selectThemedRenderProps(rows,quality,active).selected;
 const eligible=stock.filter(r=>r.ald&&(r.ald.nearRoom&&r.distanceM<=12||alreadyRendered(r))&&rows.filter(q=>q.group===r.group).length===1);
 if(!loader.emitter){if(loader.state==="idle"&&eligible.some(r=>r.ald?.nearRoom&&r.distanceM<=12))void loader.ensure();return {rows,retry:false};}
 const selectedIds=new Set(stock.map(q=>q.id));let result=rows,retry=false;
 for(const old of eligible){const next=makeAlternate(old),proposed=result.map(q=>q===old?next:q),admitted=selectThemedRenderProps(proposed,quality,active).selected;
  if(admitted.length!==selectedIds.size||admitted.some(p=>!selectedIds.has(p.id))||!admitted.some(p=>p===next)||!admitAlternate(next)){retry=true;continue;}
  result=proposed;
 }
 return {rows:result,retry};
}
