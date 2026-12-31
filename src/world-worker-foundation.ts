import {hydrateTransportExtensionFoundation} from "./transport-extension-foundation.ts";
// Shared pre-import gate for all workers that consume deterministic geography.
// All cache reads have their own deadline. A miss never prevents generation.
import {hydrateWorkerSettlementFoundation} from "./worker-settlement-hydration.ts";
import {hydrateMacroRoadFoundation} from "./macro-road-foundation-cache.ts";
let preparation:Promise<void>|undefined;
export function prepareWorldWorkerFoundation():Promise<void>{
 return preparation??=Promise.allSettled([hydrateWorkerSettlementFoundation(),hydrateMacroRoadFoundation(),hydrateTransportExtensionFoundation()]).then(()=>{});
}
// Dedicated scene drivers send one outstanding request. Retain original
// MessageEvents, including their structured-cloned typed arrays, during the
// asynchronous first import; the pre-existing handler owns every response.
export function bootstrapHydratedWorldWorker(loadHandler:()=>Promise<unknown>):void{
 const queue:MessageEvent[]=[];
 const capture=(event:MessageEvent)=>{
   if(queue.length>=32)throw Error("World worker startup message bound exceeded");
   queue.push(event);
 };
 self.onmessage=capture;
 void prepareWorldWorkerFoundation().then(loadHandler).then(()=>{
   const handler=self.onmessage;
   if(!handler||handler===capture)throw Error("World worker handler missing after import");
   for(const event of queue)handler.call(self,event);
   queue.length=0;
 }).catch(error=>{queue.length=0;setTimeout(()=>{throw error},0)});
}
