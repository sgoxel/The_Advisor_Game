import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {canPrefetchStreamingJob,streamingBudgetForPool} from "../src/streaming.ts";
import {wolfSpareViewAllowed} from "../src/wolf-spare-admission.ts";
const text=(name:string)=>readFileSync(new URL("../"+name,import.meta.url),"utf8");
const main=text("src/main.ts");

test("native wolf admission never outranks an outstanding mandatory terrain or resident request",()=>{
  const budget=streamingBudgetForPool(915,412,3);
  assert.equal(canPrefetchStreamingJob(0,0,1,budget),false);
  assert.equal(canPrefetchStreamingJob(budget.generationReady-1,0,3,budget),false);
  const loop=main.slice(main.indexOf("while(!captureStreamingQuiesced && idleWorkers.length"),main.indexOf("if(inFlight===before)break;"));
  assert.match(loop,/if\(job\)request\(job\.tile,job\.kind\)/);
  assert.match(loop,/else \{\s*if \(ready && !lodTransition &&/);
  assert.match(loop,/canPrefetchStreamingJob\(/);
  assert.match(loop,/!residentQueries\.busy&&residentBatches\.size===0&&tryWolfNative\(\)/);
  // A settled normal FPS camera may use that same slot only after the actual
  // current scene and mandatory resident request are ready. Map behavior stays.
  for(const settled of [false,true])for(const ready of [false,true]){
    assert.equal(wolfSpareViewAllowed(false,settled,ready),true);
    assert.equal(wolfSpareViewAllowed(true,settled,ready),settled&&ready);
  }
  assert.match(loop,/const settledFps=Boolean\(pendingWolf&&inspection\?\.pose\.grounded&&!document\.hidden&&!deepSurfacePaused&&!panelOpen&&/);
  assert.match(loop,/coverageComplete&&!selectionDirty&&pending\.size===0&&uploads\.length===0&&inFlight===0&&/);
  assert.match(loop,/activeKeys\.length===wanted\.length&&wanted\.every\(t=>enabledFine\.has\(t\.key\)\)/);
  assert.match(loop,/inspectionFocusKeys\.every\(k=>\{const t=tileCache\.get\(k\);return t\?\.entity\.enabled&&inspectionDetail\?\.get\(k,t\.serial\)/);
  assert.match(loop,/residentQueries\.readyFor\(residentRequest\.key,residentRequest\.tick\)/);
  assert.match(loop,/const settledHeroMap=Boolean\(pendingWolf&&mode\.actors&&!inspection&&!inspectionPending&&!inspectionArmed&&/);
  assert.match(loop,/!startupInspectionPending&&!touchInspectionRequested&&!vrPreparationRequested&&!vrInspection\?\.busy/);
  assert.match(loop,/!document\.hidden&&!deepSurfacePaused&&!panelOpen&&projectionTransition<=\.001&&/);
  assert.match(loop,/const residentRequest=\(settledFps\|\|settledHeroMap\)&&mode\.inspect\?/);
  assert.match(loop,/wolfSpareViewAllowed\(mode\.inspect,settledFps\|\|settledHeroMap,residentReady\)/);
  assert.match(loop,/!wolfTaken&&!mode\.inspect&&measuredStreamingFps>=30\)prefetchNext\(root\)/);
  assert.match(main,/combinedResourcePressureBytes\(\)\+NATURAL_WORKER_SCRATCH_RESERVE_BYTES\+game\.copyLimit\+WOLF_READY_NATIVE_LIMIT>\s*streamingBudget\.cacheTrimStartBytes\*\.85/);
  assert.match(main,/if\(now-wolfIdleSince<900\)return false/);
  assert.match(main,/!game\|\|wolfWork\|\|wolfAuthorityWorker\|\|\(!game\.authorityPending\(\)&&!game\.controller\.diagnostic\(\)\.transport\.queued\)/);
});
test("offscreen native results are CPU-only, then promoted once, sharing common epoch/trim",()=>{
  assert.match(main,/if\(accepted==="partial"\|\|accepted==="complete"\)\s*retainWolfPrepared/);
  assert.match(main,/pending\.delete\(currentWolfWork\.lease\.job\.tile\.key\);\s*return;/);
  assert.match(main,/wolfPrepared\.delete\(key\);wolfPreparedBytes-=/);
  assert.match(main,/pending\.add\(key\);uploads\.push\(prepared\);wolfForegroundReused\+\+;return;/);
  assert.match(main,/wolfPreparedBytes\+bytes>WOLF_READY_NATIVE_LIMIT/);
  assert.match(main,/wolfPreparedEpoch!==campaignIdentity\?\.id\)clearWolfPrepared\(\)/);
  assert.match(main,/wolfPrepared\.size&&overCacheBudget\(\)\)clearWolfPrepared\(\)/);
  assert.match(main,/transientCpuBytes: continuityTransientBytes\(\).*wolfRetainedBytes\(\)/);
});
test("test ownership composition is not shipped by the ordinary entry",()=>{
  const boot=text("src/wolf-game-boot.ts");
  assert.match(boot,/phase:"nominate"/);
  assert.match(boot,/winner|const \{status,region,landmark,cell,required\}/);
  assert.match(text("src/wolf-region-owner.ts"),/wildernessCell\(\.\.\.cell\)/);
  assert.match(text("src/wolf-region-owner.ts"),/assetIndependentWolfHalo\(winner\.route\.required\)/);
  assert.match(text("src/tile-worker.ts"),/event\.data\.kind==="wolf-authority"/);
  assert.match(main,/wolfAuthorityWorker=worker;inFlight\+\+/);
  assert.match(main,/wolfAuthorityWorker=undefined;inFlight--;idleWorkers\.push\(worker\)/);
  assert.doesNotMatch(boot,/-6112|fixture|ADVISOR-0126/i);
  assert.doesNotMatch(text("vite.config.ts"),/wolf-normal-entry|staged-boot/);
  assert.doesNotMatch(main,/staged-boot|wolf-controlled-chase/);
});
