import type {OrchardArtEmitter} from "./orchard-art-metadata.ts";
import {selectThemedRenderProps,type ThemedRenderCandidate,type ThemedPropQuality} from "./themed-render-budget.ts";
type Body=Readonly<{buildOrchardArt:OrchardArtEmitter}>;
type State="idle"|"loading"|"ready"|"failed"|"disposed";
/** The only body import. The owning scene requests it after a valid near
 * candidate passes the normal shared envelope. No GPU work in the callback. */
export function createDeferredOrchardArt(
 onReady:()=>void,
 onFailure:(error:unknown)=>void,
 load:()=>Promise<Body>=()=>import("./orchard-work-art.ts"),
){
 let state:State="idle",emitter:OrchardArtEmitter|undefined,pending:Promise<void>|undefined;
 function ensure(){
  if(state!=="idle")return pending;
  state="loading";
  pending=Promise.resolve().then(()=>load()).then(body=>{
   if(state==="disposed")return;
   if(typeof body.buildOrchardArt!=="function")throw Error("Invalid deferred orchard geometry");
   emitter=body.buildOrchardArt;
   state="ready";
   onReady();
  }).catch(error=>{
   if(state==="disposed")return;
   emitter=undefined;state="failed";onFailure(error);
  });
  return pending;
 }
 return {ensure,get emitter(){return emitter;},get state(){return state;},dispose(){state="disposed";emitter=undefined;}};
}
type Loader=ReturnType<typeof createDeferredOrchardArt>;
/** Before the body is ready, probe the normal proximity/group/triangle
 * selection without consuming an upload slot. Pending/dead assets are then
 * excluded from the actual selection so they cannot displace existing art.
 * A now-cold or withdrawn owner never reaches a mesh builder. */
export function orchardReadyCandidates<T extends ThemedRenderCandidate>(
 rows:readonly T[],quality:ThemedPropQuality,active:ReadonlySet<string>,loader:Loader,isOrchard:(row:T)=>boolean,
):readonly T[]{
 if(loader.emitter||!rows.some(isOrchard))return rows;
 if(loader.state==="idle"&&selectThemedRenderProps(rows,quality,active).selected.some(isOrchard))void loader.ensure();
 return rows.filter(row=>!isOrchard(row));
}
