import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {observeStartupVisibility,STARTUP_HIDDEN_MARK,StartupProgressTracker,StartupWorkRate,readStartupHistory,readComparableStartupHistory,writeStartupHistory,startupTimeText,defaultStartupTimeText,DEFAULT_STARTUP_ESTIMATE_MS,type StartupState,type StartupTiming} from "../src/startup-progress.ts";
import {StartupDisplayTimeline,nominalStartupProgress,paintStartupDisplay,yieldStartupPaint} from "../src/startup-display-motion.ts";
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
test("cold or incomparable history shows the 105s nominal default and actual phases without changing measured progress",()=>{
 const p=new StartupProgressTracker();
 const cold=p.update(25_000,waiting);
 assert.equal(cold.percent,null);assert.equal(cold.estimatedTotalMs,null);assert.equal(startupTimeText(cold),"25s / ~105s default estimate");
 assert.equal(p.update(80_000,{...all,residents:false}).phase,"residents");
 const overDefault=p.update(110_000,{...all,residents:false});
 assert.equal(overDefault.percent,null);assert.equal(overDefault.estimatedTotalMs,null);
 assert.equal(startupTimeText(overDefault),"110s / ~105s default estimate · taking longer");
 assert.equal(p.completedTiming(),undefined);
 assert.equal(p.update(115_000,all,true).percent,100);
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
test("actual overlay updates are gated on genuine readiness; timeout never runs progress completion",()=>{
 const main=readFileSync(new URL("../src/main.ts",import.meta.url),"utf8");
 assert.match(main,/startupProgress\.update\(performance\.now\(\)-startupWorkStartedAt,state,genuineInitialReady,liveRate\)/);
 assert.match(main,/if \(!initialWorldComplete && genuineInitialReady\) \{[\s\S]{0,650}startupProgress\.completedTiming/);
 assert.doesNotMatch(main,/setLoadingProgress\(99\)|setLoadingProgress\(100\)|fallback\.terrainPercent/);
 const timeout=main.slice(main.indexOf("} else if (!initialWorldComplete && readinessHeldSince"),main.indexOf("  const detailLabel = terrainDetailLabel"));
 assert.doesNotMatch(timeout,/startupProgress\.update|completedTiming|Loading 100%/);
 assert.match(timeout,/LOADING_READINESS_TIMEOUT_MS/);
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
test("unmeasured first-ever startup uses one nominal elapsed timeline, not resetting phase percentages",()=>{
 const p=new StartupProgressTracker(),visual=new StartupDisplayTimeline();
 let last=0;
 for(let t=0;t<=105_000;t+=1000){
  const state=t<10_000?waiting:t<35_000?{...waiting,workers:true}:t<55_000?{...all,detail:false,residents:false}:t<75_000?{...all,residents:false}:all;
  const raw=p.update(t,state,false);assert.equal(raw.estimatedTotalMs,null);assert.equal(raw.percent,null);
  const shown=visual.update(raw);assert(shown.percent>=last&&shown.percent-last<=1);assert(shown.percent<=96);
  assert.equal(shown.retarget,t===0||t===101_000,"same nominal compositor timeline across all actual phases until overrun tail");
  last=shown.percent;
 }
 assert.equal(last,96);assert.equal(p.completedTiming(),undefined);
 assert.equal(visual.update(p.update(110_000,{...all,residents:false},true)).percent,96);
 assert.equal(p.completedTiming(),undefined,"never fabricate readiness from nominal elapsed progress");
 assert.equal(visual.update(p.update(115_000,all,true)).percent,100);
 assert.equal(p.completedTiming()?.totalMs,115_000);
});
test("delayed samples and wildly changing estimates preserve stable elapsed progress, including overrun",()=>{
 const display=new StartupDisplayTimeline();
 const first=display.update(nominalStartupProgress(0));
 assert.deepEqual(first.segment,{at:0,from:0,to:.96,duration:100_800});
 const afterGap=display.update(nominalStartupProgress(25_000));
 assert.equal(afterGap.retarget,false);assert.equal(afterGap.segment,first.segment);
 assert.equal(afterGap.percent,23);assert(Math.abs(afterGap.fraction-25/105)<1e-9);
 for(let t=26_000;t<=100_000;t+=1000){
  const estimatedTotalMs=t%2000===0?40_000:180_000;
  const next=display.update({percent:96,elapsedMs:t,estimatedTotalMs,overrun:false,phase:"residents"});
  assert.equal(next.retarget,false);
  assert.equal(next.percent,Math.floor(t/1050));
 }
 assert.equal(display.update(nominalStartupProgress(105_000)).percent,96);
 assert.equal(display.update(nominalStartupProgress(150_000)).percent,97);
 assert.equal(display.update(nominalStartupProgress(210_000)).percent,99);
 assert.equal(display.update(nominalStartupProgress(250_000)).percent,99);
 assert.equal(display.update({percent:100,elapsedMs:251_000,estimatedTotalMs:251_000,overrun:false,phase:"finalizing"}).percent,100);
 const actual=new StartupDisplayTimeline().update(new StartupProgressTracker([observed]).update(25_000,waiting));
 assert.equal(actual.percent,25,"reliable overall estimate at first paint may set the stable denominator");
});
test("bootstrap and main share one compositor transform; no fake readiness and a no-animation fallback",()=>{
 type Element={textContent:string;dataset:Record<string,string>;style:Record<string,string>;attrs:Map<string,string>;getAttribute:(k:string)=>string|null;setAttribute:(k:string,v:string)=>void;animate?:Function};
 const newDoc=(waapi:boolean)=>{
  const calls:{frames:unknown;options:{duration:number};canceled:boolean;animation?:{startTime?:number;cancel:()=>void}}[]=[];
  const element=():Element=>{const attrs=new Map<string,string>();return{textContent:"",dataset:{},style:{},attrs,getAttribute:k=>attrs.get(k)??null,setAttribute:(k,v)=>{attrs.set(k,v);}};};
  const elements=new Map(["loading-bar","loading-fill","loading-percent","loading-time"].map(id=>[id,element()]));
  if(waapi)elements.get("loading-fill")!.animate=(frames:unknown,options:{duration:number})=>{const call:{frames:unknown;options:{duration:number};canceled:boolean;animation?:{startTime?:number;cancel:()=>void}}={frames,options,canceled:false};calls.push(call);return call.animation={cancel:()=>{call.canceled=true;}};};
  return {doc:{timeline:{currentTime:1234},getElementById:(id:string)=>elements.get(id)??null} as unknown as Document,elements,calls};
 };
 const {doc,elements,calls}=newDoc(true),bar=elements.get("loading-bar")!;
 paintStartupDisplay(doc,nominalStartupProgress(0));
 paintStartupDisplay(doc,nominalStartupProgress(18_000));assert.equal(calls.length,1);assert.equal(calls[0].options.duration,100_800);assert.equal(calls[0].animation?.startTime,1234);
 assert.equal(bar.attrs.get("aria-valuenow"),"17");assert.equal(bar.dataset.progressKind,"default");
 const p=new StartupProgressTracker([observed]).update(18_000,waiting);
 paintStartupDisplay(doc,p);assert.equal(calls.length,1);assert(!calls[0].canceled);assert.equal(bar.attrs.get("aria-valuenow"),"17");assert.equal(bar.dataset.progressKind,"default");
 assert.match(elements.get("loading-time")!.textContent,/18s \/ ~105s default estimate/);
 paintStartupDisplay(doc,{percent:100,elapsedMs:41_000,estimatedTotalMs:41_000,overrun:false,phase:"finalizing"});
 assert.equal(bar.attrs.get("aria-valuenow"),"100");assert.equal(calls.at(-1)?.options.duration,180);
 const fallback=newDoc(false);paintStartupDisplay(fallback.doc,nominalStartupProgress(0));paintStartupDisplay(fallback.doc,nominalStartupProgress(18_000));
 assert(Math.abs(Number(fallback.elements.get("loading-fill")!.style.transform.match(/scaleX\(([^)]+)\)/)![1])-18/105)<1e-9);
});
test("startup gives one actual visible render opportunity, bounded and never blocking hidden startup",async()=>{
 let frameCallback:FrameRequestCallback|undefined,seq=0;
 const timers=new Map<number,{run:()=>void;ms:number}>();
 const host={requestAnimationFrame:(fn:FrameRequestCallback)=>{frameCallback=fn;return 1;},cancelAnimationFrame:()=>{},setTimeout:(run:()=>void,ms:number)=>{timers.set(++seq,{run,ms});return seq;},clearTimeout:(id:number)=>timers.delete(id)};
 let completed=false;
 const pending=yieldStartupPaint({hidden:false,defaultView:host} as unknown as Document).then(()=>{completed=true;});
 assert.equal(completed,false);assert.deepEqual([...timers.values()].map(t=>t.ms),[120]);
 frameCallback!(0);assert.equal(completed,false);assert.equal(timers.size,1);
 frameCallback!(16);assert.equal(completed,false);
 [...timers.values()].find(t=>t.ms===0)!.run();await pending;assert.equal(completed,true);assert.equal(timers.size,0);
 await yieldStartupPaint({hidden:true,defaultView:host} as unknown as Document);assert.equal(timers.size,0);
});
test("first paint, bootstrap and early main all use the same nominal 105s display",()=>{
 const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
 const bootstrap=readFileSync(new URL("../src/bootstrap.ts",import.meta.url),"utf8");
 const main=readFileSync(new URL("../src/main.ts",import.meta.url),"utf8");
 assert.equal(DEFAULT_STARTUP_ESTIMATE_MS,105000);
 assert.equal(defaultStartupTimeText(0),"0s / ~105s default estimate");
 assert.equal(defaultStartupTimeText(104999),"104s / ~105s default estimate");
 assert.equal(defaultStartupTimeText(105000),"105s / ~105s default estimate · taking longer");
 assert(html.includes('>~105s default estimate</p>'));
 assert.match(html,/id="loading-percent">Preparing world/);
 assert.match(html,/data-progress-kind="preparing"[^>]*id="loading-bar"/);
 assert.match(html,/#loading #loading-bar\[data-progress-kind="preparing"\] \{ visibility: hidden; \}/);
 assert(!bootstrap.includes('paintStartupDisplay('),'initial synchronous preparation must not show fake numeric zero');
 assert(bootstrap.includes('performance.mark(STARTUP_TIMING_MARK)'),'preparation is included in actual startup elapsed time');
 const first=new StartupDisplayTimeline().update(nominalStartupProgress(7400));
 assert.equal(first.percent,7);assert(Math.abs(first.fraction-7400/105000)<1e-9);
 assert.match(bootstrap,/const hydration=hydrateSettlementFoundation\(\);\s*await yieldStartupPaint\(document\);\s*const restored = await hydration/);
 assert(main.includes('paintStartupDisplay(document,nominalStartupProgress(performance.now()-startupWorkStartedAt))'));
 assert(main.includes('paintStartupDisplay(document,p)'));
 assert.match(html,/transform-origin: left center; transform: scaleX\(0\)/);
 assert.doesNotMatch(html+bootstrap+main,/elapsed · estimate unavailable/);
});
