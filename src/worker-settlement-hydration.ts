/** One bounded attempt before this worker imports geography. World generation
 * remains the fallback on every missing, stale, corrupt or slow cache. No
 * resident/geometry authority is stored here. */
import {WORLD_SEED,COARSE_GEOGRAPHY_VERSION} from "./config.ts";
import {foundationCache,provideHydratedSettlements,settlementFoundationKey,validateSettlementFoundation,type SettlementFoundationPayload} from "./foundation-cache.ts";

export function createWorkerSettlementHydrator(
  load:()=>Promise<SettlementFoundationPayload|undefined>,
  provide:(payload:SettlementFoundationPayload)=>void,
  deadlineMs=1500,
){
  let done:Promise<void>|undefined;
  return ()=>done??=(async()=>{
    let timer:ReturnType<typeof setTimeout>|undefined;
    try{
      // Only the winner can supply the foundation: a late read cannot change
      // the worker after the deterministic generator has started.
      const deadline=new Promise<undefined>(resolve=>{timer=setTimeout(()=>resolve(undefined),deadlineMs);});
      const result=await Promise.race([Promise.resolve().then(load),deadline]);
      if(result&&validateSettlementFoundation(result))provide(result);
    }catch{/* generation remains the existing fallback */}
    finally{if(timer!==undefined)clearTimeout(timer);}
  })();
}
export const hydrateWorkerSettlementFoundation=createWorkerSettlementHydrator(async()=>{
  const cache=foundationCache();
  if(!cache.durable)return undefined;
  return cache.load<SettlementFoundationPayload>(settlementFoundationKey(WORLD_SEED,COARSE_GEOGRAPHY_VERSION),validateSettlementFoundation);
},provideHydratedSettlements);
