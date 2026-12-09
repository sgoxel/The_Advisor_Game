import {WORLD_SEED} from "./config.ts";
import {cities,villages} from "./geography.ts";
import type {PigeonFlock} from "./settlement-pigeons.ts";
import {seededPigeonFlockForSettlement} from "./world-settlement-pigeons.ts";

export type PigeonLookup=Readonly<{code:string;seed:string}>;
export type PigeonLookupResult=Readonly<{code:string;seed:string;flock:PigeonFlock|null;failed:boolean}>;
const byCode=new Map([...villages,...cities].map(place=>[place.code,place] as const));
self.onmessage=(event:MessageEvent<PigeonLookup>)=>{
  const {code,seed}=event.data;
  const place=seed===WORLD_SEED?byCode.get(code):undefined;
  try{
    const result:PigeonLookupResult={code,seed:WORLD_SEED,
      flock:place?seededPigeonFlockForSettlement(place):null,failed:!place};
    self.postMessage(result);
  }catch{
    const result:PigeonLookupResult={code,seed:WORLD_SEED,flock:null,failed:true};
    self.postMessage(result);
  }
};
