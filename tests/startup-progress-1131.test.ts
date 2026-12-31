import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {observeStartupVisibility,STARTUP_HIDDEN_MARK,StartupProgressTracker,StartupWorkRate,readStartupHistory,readComparableStartupHistory,writeStartupHistory,startupTimeText,defaultStartupTimeText,DEFAULT_STARTUP_ESTIMATE_MS,startupDisplay,type StartupState,type StartupTiming} from "../src/startup-progress.ts";
const observed:StartupTiming={totalMs:100_000,ends:{workers:30_000,terrain:70_000,detail:80_000,residents:95_000,inspection:100_000}};
const all={workers:true,terrain:true,detail:true,residents:true,inspection:true} satisfies StartupState;
const waiting={workers:false,terrain:false,detail:false,residents:false,inspection:false} satisfies StartupState;
test("measured 25 seconds of comparable 100 seconds is ~25% and residents reserve real readiness",()=>{
 const p=new StartupProgressTracker([observed]);
 const quarter=p.update(25_000,waiting);
 assert.equal(quarter.percent,25);assert.equal(quarter.estimatedTotalMs,100_000);assert.equal(startupTimeText(quarter),"25s / ~100s total");
 assert.equal(p.update(30_000,{...waiting,workers:true}).percent,30);
 const terrain=p.update(70_000,{...all,detail:false,residents:false,inspection:false});
 assert.equal(terrain.percent,70);assert.equal(terrain.phase,"detail");
 p.update(80_000,{...all,residents:false,inspection:false});
 const gathering=p.update(85_000,{...all,residents:false,inspection:false});
 assert.equal(gathering.phase,"residents");assert.equal(gathering.percent,85);
 assert.equal(p.completedTiming(),undefined);
 const wait=p.update(94_000,{...all,residents:false,inspection:false});
 assert.equal(wait.percent,94);assert(wait.percent!<99);
 const late=p.update(130_000,{...all,residents:false,inspection:false});
 assert.equal(late.percent,94);assert.equal(late.estimatedTotalMs,null);assert(late.overrun);
 assert.match(startupTimeText(late),/130s elapsed · taking longer/);
 // A timeout or other incomplete signal may not claim first100.
 assert.notEqual(p.update(190_000,{...all,residents:false},true).percent,100);
 assert.equal(p.completedTiming(),undefined);
 const finished=p.update(195_000,all,true);
 assert.equal(finished.percent,100);assert.equal(p.completedTiming()?.totalMs,195_000);
});
test("cold or incomparable history shows the 105s nominal default and actual phases without invented percentage",()=>{
 const p=new StartupProgressTracker();
 const cold=p.update(25_000,waiting);
 assert.equal(cold.percent,null);assert.equal(cold.estimatedTotalMs,null);assert.equal(startupTimeText(cold),"25s / ~105s default estimate");
 assert.equal(p.update(120_000,{...all,residents:false}).phase,"residents");
 const overDefault=p.update(120_000,{...all,residents:false});
 assert.equal(overDefault.percent,null);assert.equal(overDefault.estimatedTotalMs,null);
 assert.equal(startupTimeText(overDefault),"120s / ~105s default estimate · taking longer");
 assert.equal(p.completedTiming(),undefined);
 assert.equal(p.update(125_000,all,true).percent,100);
 const unstable=new StartupProgressTracker([observed,{totalMs:300_000,ends:{workers:60_000,terrain:200_000,detail:220_000,residents:280_000,inspection:300_000}}]);
 const invalid=unstable.update(25_000,waiting);
 assert.equal(invalid.estimatedTotalMs,null);assert.equal(startupTimeText(invalid),"25s / ~105s default estimate");
});
test("actual earlier phase delay updates estimate, regressed readiness cannot lower displayed progress",()=>{
 const p=new StartupProgressTracker([observed]);
 assert.equal(p.update(25_000,waiting).percent,25);
 const slower=p.update(40_000,{...waiting,workers:true});
 assert.equal(slower.estimatedTotalMs,110_000);assert.equal(slower.percent,36);
 const partial=p.update(70_000,{...all,residents:false,inspection:false});
 assert.equal(partial.percent,63);
 const invalidated=p.update(60_000,{...waiting,workers:true});
 assert.equal(invalidated.elapsedMs,70_000);assert(invalidated.percent!>=partial.percent!);
});
test("bounded same-profile history retains only valid measured completions",()=>{
 let raw=writeStartupHistory(null,"actual-phone",observed);
 for(let k=0;k<6;k++)raw=writeStartupHistory(raw,"actual-phone",{...observed,totalMs:100_000+k});
 assert.equal(readStartupHistory(raw,"actual-phone").length,3);
 assert.deepEqual(readStartupHistory(raw,"different-profile"),[]);
 assert.deepEqual(readStartupHistory("bad json","actual-phone"),[]);
 assert.equal(writeStartupHistory(raw,"actual-phone",{...observed,totalMs:30_000}),raw);
 for(let k=0;k<8;k++)raw=writeStartupHistory(raw,"profile"+k,observed);
 assert.equal(JSON.parse(raw).length,4);assert.deepEqual(readStartupHistory(raw,"actual-phone"),[]);
});
test("actual overlay updates are gated on genuine readiness with no elapsed-time dismissal",()=>{
 const main=readFileSync(new URL("../src/main.ts",import.meta.url),"utf8");
 assert.match(main,/startupProgress\.update\(performance\.now\(\)-startupWorkStartedAt,state,genuineInitialReady,liveRate\)/);
 assert.match(main,/if \(!initialWorldComplete && genuineInitialReady\) \{[\s\S]{0,650}startupProgress\.completedTiming/);
 assert.doesNotMatch(main,/setLoadingProgress\(99\)|setLoadingProgress\(100\)|fallback\.terrainPercent/);
 assert.doesNotMatch(main,/LOADING_READINESS_TIMEOUT_MS|readinessHeldSince|initialLoadingTimeoutStatus/);
 assert.equal([...main.matchAll(/loading"\)\.classList\.add\("done"\)/g)].length,1);
 const pending=new StartupProgressTracker();
 assert.notEqual(pending.update(300_000,{...all,residents:false},false).percent,100);
 assert.equal(pending.completedTiming(),undefined);
 assert.match(main,/batch\.completed\.size.*batch\.count/);
});
test("cold run uses actual stable measured tile rate only for phase ETA unless all other gates ready",()=>{
 const rate=new StartupWorkRate(),w=(done:number,key="actual-roster")=>({phase:"detail" as const,key,done,total:10,unit:"tiles"});
 assert.equal(rate.update(1000,w(1)),undefined);assert.equal(rate.update(2000,w(2)),undefined);
 const measured=rate.update(3000,w(3))!;assert.equal(measured.remainingMs,7000);
 const p=new StartupProgressTracker();
 const incomplete=p.update(25_000,{...all,detail:false,residents:false},false,measured);
 assert.equal(incomplete.percent,null);assert.equal(incomplete.estimatedTotalMs,null);assert.equal(incomplete.phaseRemainingMs,7000);
 assert.equal(startupTimeText(incomplete),"25s / ~105s default estimate · detail ~7s remaining");
 const last=p.update(25_000,{...all,detail:false},false,measured);
 assert.equal(last.estimatedTotalMs,32_000);assert.equal(last.percent,78);
 assert.equal(rate.update(5500,w(3)),undefined,"stalled roster");
 assert.equal(rate.update(5600,w(3,"new-native-roster")),undefined,"changed roster");
});

test("startup visibility telemetry marks hidden once and unsubscribes, without recovery or readiness actions",()=>{
 class Visibility extends EventTarget{hidden=false;}
 const target=new Visibility(),marks:string[]=[];
 const timing={mark:(name:string)=>marks.push(name),getEntriesByName:(name:string)=>marks.filter(value=>value===name)};
 const stop=observeStartupVisibility(target,timing);
 target.dispatchEvent(new Event("visibilitychange"));assert.deepEqual(marks,[]);
 target.hidden=true;target.dispatchEvent(new Event("visibilitychange"));
 target.hidden=false;target.dispatchEvent(new Event("visibilitychange"));target.hidden=true;target.dispatchEvent(new Event("visibilitychange"));
 assert.deepEqual(marks,[STARTUP_HIDDEN_MARK]);stop();marks.length=0;
 target.dispatchEvent(new Event("visibilitychange"));assert.deepEqual(marks,[]);
 const stopInitiallyHidden=observeStartupVisibility(target,timing);assert.deepEqual(marks,[STARTUP_HIDDEN_MARK]);stopInitiallyHidden();
});
// Measured EVPC portrait startup receipt, e68 actual successful cold/warm
// runs. Only this test uses their observed numbers; production has no baked
// measured timing or cross-device calibration.
const coldMeasured:StartupTiming={totalMs:45961.5,ends:{workers:8467.1,terrain:22117.5,detail:22475.1,residents:45961.5,inspection:20126.9}};
const warmMeasured:StartupTiming={totalMs:44135.1,ends:{workers:4573.2,terrain:19223.6,detail:19491.1,residents:44135.1,inspection:17412.1}};
const profile=["ADVISOR-0126-ALDERWICK","webgpu","auto",1000,11,true,true,4,9,26,false];
const coldProfile=JSON.stringify(profile),warmProfile=JSON.stringify([...profile.slice(0,10),true]);
test("first reload may use measured alternate cache only with exact other profile fields; exact wins",()=>{
 const raw=writeStartupHistory(null,coldProfile,coldMeasured);
 const fallback=readComparableStartupHistory(raw,warmProfile);
 assert.equal(fallback.basis,"alternate-cache");assert.deepEqual(fallback.samples,[coldMeasured]);
 for(const [field,value] of [[0,"ADVISOR-0126-KERRAN"],[1,"webgl2"],[2,"low"],[3,1500],[4,10],[5,false],[6,false],[7,5],[8,8],[9,20]] as const){
  const other=JSON.stringify(profile.map((v,i)=>i===field?value:i===10?true:v));
  assert.deepEqual(readComparableStartupHistory(raw,other).samples,[]);
 }
 assert.deepEqual(readComparableStartupHistory(raw,"old arbitrary profile").samples,[]);
 assert.deepEqual(readComparableStartupHistory(raw,JSON.stringify([...profile.slice(0,10),"true"])).samples,[]);
 const both=writeStartupHistory(raw,warmProfile,warmMeasured);
 assert.deepEqual(readComparableStartupHistory(both,warmProfile),{basis:"same-profile",samples:[warmMeasured]});
 assert.deepEqual(readStartupHistory(raw,warmProfile),[],"historical exact lookup remains exact");
});
test("actual cold measured timing gives smooth monotone approximate first-reload progress through genuine warm gates",()=>{
 const prior=readComparableStartupHistory(writeStartupHistory(null,coldProfile,coldMeasured),warmProfile),p=new StartupProgressTracker();
 p.setHistory(prior.samples,prior.basis);
 let prev=0,nonzero=0;
 // Replay observed real milestone times, not a browser or claimed new measurement.
 for(let t=0;t<warmMeasured.totalMs;t+=200){
  const state=Object.fromEntries(Object.entries(warmMeasured.ends).map(([k,end])=>[k,t>=end])) as StartupState;
  const r=p.update(t,state,false);assert(r.percent!==null&&r.percent<100);
  assert(r.percent>=prev&&r.percent-prev<=1,"only measured time drives intermediate progress");
  if(r.percent>0)nonzero++;
  assert.equal(r.estimateBasis,"alternate-cache");assert.match(startupTimeText(r),/other cache, rough estimate/);
  prev=r.percent;
 }
 assert(nonzero>100);assert(prev>=90);assert.equal(p.completedTiming(),undefined);
 assert.equal(p.update(warmMeasured.totalMs,all,true).percent,100);
 assert.equal(p.completedTiming()?.totalMs,warmMeasured.totalMs);
});
test("unmeasured first-ever startup labels actual phase work independently of nominal ETA",()=>{
 const p=new StartupProgressTracker(),terrain={...waiting,workers:true};
 const r=p.update(18_000,terrain);
 assert.equal(r.estimatedTotalMs,null);assert.equal(r.percent,null);
 assert.equal(startupTimeText(r),"18s / ~105s default estimate");
 assert.deepEqual(startupDisplay(r,terrain,{phase:"terrain",done:10,total:12,unit:"patches"}),{kind:"phase",percent:83,label:"Terrain work 83% - 1/5 readiness checks",ariaLabel:"Terrain phase progress only"});
 assert.equal(startupDisplay(r,terrain,{phase:"terrain",done:12,total:12,unit:"patches"}).percent,null);
 assert.equal(startupDisplay(r,terrain,{phase:"detail",done:2,total:12,unit:"tiles"}).percent,null);
 const resident={...all,residents:false},pending=p.update(25_000,resident);
 assert.deepEqual(startupDisplay(pending,resident,{phase:"residents",done:0,total:1,unit:"batches"}),
  {kind:"checks",percent:null,label:"4/5 readiness checks",ariaLabel:"Startup preparation; overall percent unavailable"});
 assert.equal(startupDisplay(pending,resident,{phase:"residents",done:1,total:1,unit:"batches"}).percent,null);
 assert.equal(startupDisplay(p.update(44_000,all,false),all).percent,null,"all checks alone do not create playable completion");
 assert.equal(startupDisplay(p.update(45_000,all,true),all).percent,100);
});

test("first paint, bootstrap and early main all use the same nominal 105s display",()=>{
 const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
 const bootstrap=readFileSync(new URL("../src/bootstrap.ts",import.meta.url),"utf8");
 const main=readFileSync(new URL("../src/main.ts",import.meta.url),"utf8");
 assert.equal(DEFAULT_STARTUP_ESTIMATE_MS,105000);
 assert.equal(defaultStartupTimeText(0),"0s / ~105s default estimate");
 assert.equal(defaultStartupTimeText(104999),"104s / ~105s default estimate");
 assert.equal(defaultStartupTimeText(105000),"105s / ~105s default estimate · taking longer");
 assert(html.includes('>'+defaultStartupTimeText(0)+'</p>'));
 assert(bootstrap.includes('time.textContent=defaultStartupTimeText(performance.now()-startupAt)'));
 assert(main.includes('setText($("loading-time"),defaultStartupTimeText(performance.now()-startupWorkStartedAt))'));
 assert.doesNotMatch(html+bootstrap+main,/elapsed · estimate unavailable/);
});
