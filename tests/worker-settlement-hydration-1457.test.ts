import assert from "node:assert/strict";
import test from "node:test";
import {createWorkerSettlementHydrator} from "../src/worker-settlement-hydration.ts";
import {type SettlementFoundationPayload,FoundationCache,createMemoryBackend,settlementFoundationKey,validateSettlementFoundation} from "../src/foundation-cache.ts";
const place={id:"fixture",code:"fixture",x:0,z:0,canonicalPosition:{lon:0,lat:0,elevation:1}};
const payload={cities:[place],villages:[{...place,id:"fixture-village"}],cityParents:[],summary:{}} as unknown as SettlementFoundationPayload;
test("worker hydration is shared across concurrent first jobs and accepts only exact validated cache record",async()=>{
 const cache=new FoundationCache(createMemoryBackend()),key=settlementFoundationKey("SEED-A","v5");assert.equal(await cache.save(key,payload),true);
 let calls=0,received:unknown;const run=createWorkerSettlementHydrator(async()=>{calls++;return cache.load(key,validateSettlementFoundation);},p=>received=p,100);
 const a=run(),b=run(),c=run();assert.equal(a,b);assert.equal(b,c);await a;
 assert.equal(calls,1);assert.deepEqual(received,payload);await run();assert.equal(calls,1);
 assert.equal(await cache.load(settlementFoundationKey("SEED-B","v5"),validateSettlementFoundation),undefined);
});
test("timeout, error, malformed and missing data never provide a late or invalid foundation",async()=>{
 let resolve:(v:SettlementFoundationPayload)=>void=()=>{}, calls=0;
 const slow=createWorkerSettlementHydrator(()=>new Promise(r=>resolve=r),()=>{calls++;},10);
 await slow();resolve(payload);await new Promise(r=>setTimeout(r,10));assert.equal(calls,0);await slow();
 for(const load of [async()=>undefined,async()=>{throw Error("offline");},async()=>({cities:[]} as unknown as SettlementFoundationPayload)]){
  await createWorkerSettlementHydrator(load,()=>{calls++;},20)();
 }
 assert.equal(calls,0);
});
