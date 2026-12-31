/** Shared one-shot durable cache slot for immutable, generated SEED data.
 * It owns no live geometry, actors, permissions or simulation state. */
import {COARSE_GEOGRAPHY_VERSION,WORLD_FOUNDATION_VERSION,WORLD_SEED} from "./config.ts";
import {foundationCache,type FoundationCache,type FoundationKey} from "./foundation-cache.ts";
declare const __BUILD_FULL_SHA__:string|undefined;
const BUILD_COMPATIBILITY=typeof __BUILD_FULL_SHA__==="string"?__BUILD_FULL_SHA__:"local-test";
type Envelope={seed:string;fingerprint:string};
export function createImmutableSeedFoundation<T extends Envelope>(
 family:string,version:string,validate:(value:T,seed:string)=>boolean,
){
 let staged:T|undefined,hydration:Promise<void>|undefined;
 const key=(seed:string,geographyVersion=COARSE_GEOGRAPHY_VERSION,worldVersion=WORLD_FOUNDATION_VERSION,build=BUILD_COMPATIBILITY):FoundationKey=>
   ({seed:`${seed}/${geographyVersion}/${worldVersion}`,family,version:`${version}/${build}`});
 function hydrate(cache:FoundationCache=foundationCache(),seed=WORLD_SEED,deadlineMs=1500):Promise<void>{
  return hydration??=(async()=>{
   if(!cache.durable)return;
   let timer:ReturnType<typeof setTimeout>|undefined;
   try{
    const timeout=new Promise<undefined>(resolve=>{timer=setTimeout(()=>resolve(undefined),deadlineMs)});
    staged=await Promise.race([cache.load<T>(key(seed),v=>validate(v,seed)),timeout]);
   }catch{/* miss: existing generator remains authority */}
   finally{if(timer!==undefined)clearTimeout(timer)}
  })();
 }
 function take(seed:string,fingerprint:string):T|undefined{
  const value=staged;staged=undefined;
  return value?.seed===seed&&value.fingerprint===fingerprint?value:undefined;
 }
 async function persist(value:T,cache:FoundationCache=foundationCache()):Promise<boolean>{
  try{return cache.durable&&validate(value,value.seed)&&await cache.save(key(value.seed),value);}catch{return false;}
 }
 function queue(value:T):void{
  if(typeof document==="undefined")return;
  let snapshot:T;try{snapshot=structuredClone(value);}catch{return;}
  const write=()=>{void persist(snapshot).catch(()=>{});};
  const idle=(globalThis as {requestIdleCallback?:(fn:()=>void,options?:{timeout:number})=>unknown}).requestIdleCallback;
  if(typeof idle==="function")idle(write,{timeout:2000});else setTimeout(write,0);
 }
 return {key,hydrate,take,persist,queue};
}
export function immutableWorldFoundationRealm():string{
 return typeof document!=="undefined"?"page":typeof location!=="undefined"?location.pathname.split("/").at(-1)??"worker":"node";
}
