import test from "node:test";
import assert from "node:assert/strict";
import {Worker} from "node:worker_threads";
import {readFileSync} from "node:fs";
import {workerIdentityFromName,workerNameForSeed,resolveWorldSeed,DEFAULT_WORLD_SEED} from "../src/config.ts";
import {createCampaign} from "../src/campaign.ts";

const seed="ADVISOR-0126-KERRAN";
const epoch=Date.parse("2027-01-02T04:14:30Z");
const clockUrl=new URL("../src/clock.ts",import.meta.url).href;
const workerUrl=new URL("../src/tile-worker.ts",import.meta.url).href;
const campaignUrl=new URL("../src/campaign.ts",import.meta.url).href;
const ticks=[0,1,2274,3793,86_399,86_400,172_800];
const lon=[-Math.PI,0,Math.PI-0.001];

function fixture(name:string|undefined,record:unknown,now=epoch+60_000){
 return new Promise<any>((resolve,reject)=>{
  const worker=new Worker(`
    const {workerData,parentPort}=require("node:worker_threads");
    const {name,record,clockUrl,workerUrl,campaignUrl,ticks,lon,now}=workerData;
    async function clockFacts(){
      const clock=await import(clockUrl);
      return {epoch:clock.ACTIVE_EPOCH_MS,workerName:clock.workerNameForActiveCampaign(),
        facts:ticks.flatMap(t=>lon.map(x=>[clock.fantasyDayIndex(t),clock.fantasySecondOfDay(t),
          clock.localDayIndex(t,x),clock.localSecondOfDay(t,x),clock.localWeekday(t,x),
          new clock.FantasyClock().labelForLocalTick(t,x)]))};
    }
    if(name===undefined){
      // Run the actual campaign bootstrap transaction before clock import.
      // Fresh no-choice default or resumed chosen SEED, no demo reset.
      const storage=new Map();
      if(record)storage.set("advisor.campaign.v1",JSON.stringify(record));
      globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,val)=>storage.set(key,val)};
      import(campaignUrl).then(async campaign=>{
        const load=campaign.resolveCampaign(now);
        parentPort.postMessage({...await clockFacts(),campaign:load});
      });
    }else{
      globalThis.self=globalThis;
      globalThis.name=name;
      globalThis.WorkerGlobalScope=class {static [Symbol.hasInstance](){return true}};
      const receipts=[];
      globalThis.postMessage=msg=>{
        receipts.push(msg);
        if(msg.ready)clockFacts().then(r=>parentPort.postMessage({...r,receipts}));
      };
      import(workerUrl).catch(e=>{throw e});
    }
  `,{eval:true,workerData:{name,record,clockUrl,workerUrl,campaignUrl,ticks,lon,now}});
  const timeout=setTimeout(()=>{void worker.terminate();reject(Error("clock fixture timeout"));},8000);
  worker.once("message",data=>{clearTimeout(timeout);void worker.terminate();resolve(data)});
  worker.once("error",error=>{clearTimeout(timeout);reject(error)});
  worker.once("exit",code=>{clearTimeout(timeout);if(code!==0)reject(Error("fixture exit "+code))});
 });
}
test("strict named worker identity preserves exact seed and epoch, legacy names remain reference-only",()=>{
 const name=workerNameForSeed(seed,epoch);
 assert.deepEqual(workerIdentityFromName(name),{seed,epochMs:epoch});
 assert.equal(resolveWorldSeed("OTHER",null,name),seed);
 assert.deepEqual(workerIdentityFromName(workerNameForSeed(seed)),{seed});
 for(const raw of [""," ","0x11","+1","01","1.0","-1","NaN","Infinity","1:2","8640000000000001"])
  assert.equal(workerIdentityFromName("advisor-seed:"+seed+":"+raw),undefined,raw);
 assert.throws(()=>workerNameForSeed("bad seed",epoch));
 assert.throws(()=>workerNameForSeed(seed,NaN));
});
test("actual tile-worker bootstrap reads campaign clock before readiness; main and worker share day, local time and weekday",async()=>{
 const main=await fixture(undefined,createCampaign(epoch,seed));
 assert.equal(main.epoch,epoch);
 const worker=await fixture(main.workerName,null);
 assert.deepEqual(worker.receipts,[{kind:"worker-seed",seed,epochMs:epoch,explicitEpoch:true},{ready:true}]);
 assert.equal(worker.epoch,epoch);
 assert.deepEqual(worker.facts,main.facts);
 assert.equal(main.campaign.state,"resumed");
 assert.equal(main.campaign.record.createdAtMs,epoch);
 // A new page and its worker on ordinary resume retain identity and epoch
 // even if the current wall-clock instant is a different day.
 const resumed=await fixture(undefined,main.campaign.record,epoch+86_400_000);
 assert.deepEqual(resumed.campaign.record,main.campaign.record);
 assert.equal(resumed.workerName,main.workerName);
 assert.deepEqual(resumed.facts,main.facts);
 const newWorker=await fixture(resumed.workerName,null);
 assert.deepEqual(newWorker.receipts,worker.receipts);
 assert.deepEqual(newWorker.facts,main.facts);
 // Fresh default campaign follows the actual resolveCampaign transaction,
 // not a guessed epoch or imported demo clock.
 const freshEpoch=Date.parse("2027-01-01T23:24:16Z"),fresh=await fixture(undefined,null,freshEpoch);
 assert.equal(fresh.campaign.state,"created");
 assert.equal(fresh.campaign.record.seed,DEFAULT_WORLD_SEED);
 assert.equal(fresh.campaign.record.createdAtMs,freshEpoch);
 const freshWorker=await fixture(fresh.workerName,null);
 assert.deepEqual(freshWorker.receipts,[{kind:"worker-seed",seed:DEFAULT_WORLD_SEED,epochMs:freshEpoch,explicitEpoch:true},{ready:true}]);
 assert.deepEqual(freshWorker.facts,fresh.facts);
 const legacy=await fixture(workerNameForSeed(seed),null);
 assert.equal(legacy.receipts[0].explicitEpoch,false);
 assert.notDeepEqual(legacy.facts,main.facts);
});
test("production worker callers all propagate immutable page clock; pool rejects mismatched or missing proof before admission",()=>{
 const source=(name:string)=>readFileSync(new URL("../src/"+name+".ts",import.meta.url),"utf8");
 for(const file of ["main","gazelle-scene","pigeon-scene","grass-preview-driver","ground-billboard-driver"]){
  const text=source(file);
  assert.equal((text.match(/new Worker\(/g)??[]).length,(text.match(/name:\s*workerNameForActiveCampaign\(\)/g)??[]).length,file);
 }
 const main=source("main"),worker=source("tile-worker"),bootstrap=source("bootstrap");
 assert.ok(bootstrap.indexOf("resolveCampaign();")>=0&&bootstrap.indexOf("resolveCampaign();")<bootstrap.indexOf('await import("./main.ts")'));
 assert.match(main,/workerClockOrigins: \(\) => \(\{pageEpochMs:ACTIVE_EPOCH_MS,workers:Object\.fromEntries\(workerClockOrigins\)\}\)/);
 assert.match(main,/event\.data\.epochMs !== ACTIVE_EPOCH_MS \|\| event\.data\.explicitEpoch !== true/);
 assert.ok(main.indexOf("if(!verifiedClockWorkers.has(worker))")<main.indexOf("idleWorkers.push(worker)",main.indexOf("if(!verifiedClockWorkers.has(worker))")));
 assert.ok(worker.indexOf('kind:"worker-seed"')<worker.indexOf("self.postMessage({ready:true})"));
});
