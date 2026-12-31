/** Startup presentation only. All readiness remains owned by the existing game
 * predicates. Timings are local, successful, comparable observations, never a
 * multiplier for SEED generation, worker admission, Simulation or timeout. */
export const STARTUP_TIMING_MARK="advisor-startup-work";
export const STARTUP_HIDDEN_MARK="advisor-startup-hidden";
export const STARTUP_HISTORY_KEY="advisor.startupTiming.v1";
/** Nominal display-only estimate requested by the owner when no reliable
 * measured overall estimate is available. Never calibrate from this value. */
export const DEFAULT_STARTUP_ESTIMATE_MS=105_000;
/** A startup measurement subscriber only. It can mark an interrupted sample;
 * there is no network, recovery, reload or readiness action on visibility. */
export function observeStartupVisibility(
 target: {readonly hidden:boolean;addEventListener(type:"visibilitychange",callback:()=>void):void;
  removeEventListener(type:"visibilitychange",callback:()=>void):void},
 timing: {mark(name:string):unknown;getEntriesByName(name:string,type:"mark"):readonly unknown[]},
):()=>void{
 const markHidden=()=>{if(target.hidden&&!timing.getEntriesByName(STARTUP_HIDDEN_MARK,"mark").length)timing.mark(STARTUP_HIDDEN_MARK);};
 markHidden();target.addEventListener("visibilitychange",markHidden);
 return ()=>target.removeEventListener("visibilitychange",markHidden);
}
export type StartupPhase="workers"|"terrain"|"detail"|"residents"|"inspection"|"finalizing";
const gates=["workers","terrain","detail","residents","inspection"] as const;
type Gate=typeof gates[number];
export type StartupState=Readonly<Record<Gate,boolean>>;
export type StartupTiming=Readonly<{totalMs:number;ends:Readonly<Record<Gate,number>>}>;
type HistoryRow=Readonly<{profile:string;samples:readonly StartupTiming[]}>;
const valid=(x:unknown):x is StartupTiming=>{
 if(!x||typeof x!=="object")return false;
 const s=x as StartupTiming;
 return Number.isFinite(s.totalMs)&&s.totalMs>0&&s.totalMs<=600_000&&!!s.ends&&
 gates.every(k=>Number.isFinite(s.ends[k])&&s.ends[k]>=0&&s.ends[k]<=s.totalMs);
};
function parse(raw:string|null):HistoryRow[]{
 try{
  if(!raw||raw.length>16000)return [];
  const rows=JSON.parse(raw);
  if(!Array.isArray(rows))return [];
  return rows.filter((r):r is HistoryRow=>!!r&&typeof r.profile==="string"&&r.profile.length<=256&&Array.isArray(r.samples))
    .slice(-4).map(r=>({profile:r.profile,samples:r.samples.filter(valid).slice(-3)}));
 }catch{return [];}
}
export function readStartupHistory(raw:string|null,profile:string){
 return parse(raw).find(r=>r.profile===profile)?.samples??[];
}
/** The only permitted near-profile measurement is the opposite foundation
 * hydration flag. The other ten profile fields must still match exactly.
 * Exact history wins; no cross-SEED, renderer, graphics or device inference. */
export type StartupHistoryBasis="same-profile"|"alternate-cache";
export function readComparableStartupHistory(raw:string|null,profile:string):Readonly<{samples:readonly StartupTiming[];basis:StartupHistoryBasis}>{
 const rows=parse(raw),exact=rows.find(r=>r.profile===profile)?.samples;
 if(exact?.length)return {samples:exact,basis:"same-profile"};
 try{
  const p=JSON.parse(profile);
  if(!Array.isArray(p)||p.length!==11||typeof p[0]!=="string"||!p[0]||typeof p[1]!=="string"||typeof p[2]!=="string"||
    !Number.isFinite(p[3])||!Number.isSafeInteger(p[4])||typeof p[5]!=="boolean"||typeof p[6]!=="boolean"||
    ![p[7],p[8],p[9]].every(Number.isSafeInteger)||typeof p[10]!=="boolean")return {samples:[],basis:"same-profile"};
  const alternate=JSON.stringify([...p.slice(0,10),!p[10]]);
  const samples=rows.find(r=>r.profile===alternate)?.samples??[];
  if(samples.length)return {samples,basis:"alternate-cache"};
 }catch{/* old/malformed profile must not widen comparison */}
 return {samples:[],basis:"same-profile"};
}
export function writeStartupHistory(raw:string|null,profile:string,sample:StartupTiming){
 if(!profile||profile.length>256||!valid(sample))return raw??"[]";
 const rows=parse(raw),prior=rows.find(r=>r.profile===profile)?.samples??[];
 return JSON.stringify([...rows.filter(r=>r.profile!==profile),{profile,samples:[...prior,sample].slice(-3)}].slice(-4));
}
const median=(values:readonly number[])=>{
 const a=[...values].sort((a,b)=>a-b);return a[Math.floor(a.length/2)];
};
export function startupPhase(state:StartupState):StartupPhase{
 return gates.find(k=>!state[k])??"finalizing";
}
export type StartupProgress=Readonly<{percent:number|null;elapsedMs:number;estimatedTotalMs:number|null;overrun:boolean;phase:StartupPhase;phaseRemainingMs?:number;estimateBasis?:StartupHistoryBasis}>;
export type StartupWorkCount=Readonly<{phase:"terrain"|"detail";key:string;done:number;total:number;unit:string}>;
export type LiveStartupRate=Readonly<{phase:"terrain"|"detail";remainingMs:number}>;
/** Current-run phase rate only. The stable real target roster must advance
 * in at least three observed completion steps, with measurable local elapsed.
 * No ETA from an unstarted, replaced, fully cached or stalled roster. */
export class StartupWorkRate{
 private key="";private first=0;private firstAt=0;private last=0;private lastAt=0;private advances=0;
 update(now:number,work:StartupWorkCount|undefined):LiveStartupRate|undefined{
  if(!work||!Number.isFinite(now)||!work.key||!Number.isSafeInteger(work.done)||!Number.isSafeInteger(work.total)||
    work.done<0||work.done>=work.total||work.total<=0){this.key="";return;}
  const key=work.phase+"/"+work.key;
  if(key!==this.key||work.done<this.last||now<this.lastAt){
   this.key=key;this.first=this.last=work.done;this.firstAt=this.lastAt=now;this.advances=0;return;
  }
  if(work.done>this.last){
   // Time before the first completed unit is not a measured completion rate.
   if(this.first===0){this.first=work.done;this.firstAt=now;this.advances=0;}
   else this.advances++;
   this.last=work.done;this.lastAt=now;
  }
  if(this.advances<2||this.lastAt-this.firstAt<100||this.last===this.first)return;
  const rate=(this.lastAt-this.firstAt)/(this.last-this.first);
  if(!Number.isFinite(rate)||rate<=0||now-this.lastAt>rate*2)return;
  const remainingMs=(work.total-work.done)*rate;
  if(Number.isFinite(remainingMs)&&remainingMs>0&&remainingMs<=600_000)return {phase:work.phase,remainingMs};
 }
}
export class StartupProgressTracker {
 private calibration:{total:number;ends:Record<Gate,number>;basis:StartupHistoryBasis}|undefined;
 private ends:Partial<Record<Gate,number>>={};
 private highWater:number|null=null;
 private lastElapsed=0;
 private completeSample:StartupTiming|undefined;
 constructor(history:readonly StartupTiming[]=[]){this.setHistory(history);}
 setHistory(history:readonly StartupTiming[],basis:StartupHistoryBasis="same-profile"){
  const validHistory=history.filter(valid).slice(-3);
  // Highly divergent same-profile observations are not a reliable estimate.
  const totals=validHistory.map(s=>s.totalMs);
  this.calibration=totals.length&&Math.max(...totals)<=2*Math.min(...totals)?
   {total:median(totals),ends:Object.fromEntries(gates.map(k=>[k,median(validHistory.map(s=>s.ends[k]))])) as Record<Gate,number>,basis}:undefined;
 }
 update(elapsedMs:number,state:StartupState,playable=false,liveRate?:LiveStartupRate):StartupProgress{
  const elapsed=this.lastElapsed=Math.max(this.lastElapsed,Number.isFinite(elapsedMs)?Math.max(0,elapsedMs):0);
  for(const k of gates){if(state[k])this.ends[k]??=elapsed;else delete this.ends[k];}
  const phase=startupPhase(state);
  if(playable&&gates.every(k=>state[k])){
   this.highWater=100;
   this.completeSample={totalMs:elapsed,ends:{...this.ends} as Record<Gate,number>};
   return {percent:100,elapsedMs:elapsed,estimatedTotalMs:elapsed,overrun:false,phase};
  }
  const liveFallback=(overrun:boolean):StartupProgress=>{
   const rate=liveRate?.phase===phase&&Number.isFinite(liveRate.remainingMs)&&liveRate.remainingMs>0?liveRate:undefined;
   // Only measurable remaining work can stand in for a global total; never
   // add an invented resident, inspection or finalization duration.
   if(rate&&gates.every(k=>k===phase||state[k])){
    const total=elapsed+rate.remainingMs;
    this.highWater=Math.max(this.highWater??0,Math.min(96,Math.floor(100*elapsed/total)));
    return {percent:this.highWater,elapsedMs:elapsed,estimatedTotalMs:total,overrun:false,phase};
   }
   return {percent:this.highWater,elapsedMs:elapsed,estimatedTotalMs:null,overrun,phase,...(rate?{phaseRemainingMs:rate.remainingMs}:{})};
  };
  if(!this.calibration)return liveFallback(false);
  const {total:priorTotal,ends:priorEnds}=this.calibration;
  // The elapsed history includes this run's actual earlier milestone delays.
  // Never assume a completed phase cost zero or fabricate a resident ETA.
  const delay=Math.max(0,...gates.map(k=>this.ends[k]===undefined?0:this.ends[k]!-priorEnds[k]));
  const predictedTotal=priorTotal+delay;
  const predictedPhaseEnd=(phase==="finalizing"?priorTotal:priorEnds[phase])+delay;
  // A real outstanding phase that has passed its comparable historical time
  // is now uncalibrated. Stop extrapolating until genuine work resolves it.
  const overrun=elapsed>=predictedPhaseEnd||elapsed>=predictedTotal;
  if(overrun)return liveFallback(true);
  const estimate=Math.max(0,Math.min(96,Math.floor(100*elapsed/predictedTotal)));
  this.highWater=Math.max(this.highWater??0,estimate);
  return {percent:this.highWater,elapsedMs:elapsed,estimatedTotalMs:predictedTotal,overrun:false,phase,estimateBasis:this.calibration.basis};
 }
 completedTiming(){return this.completeSample;}
}
/** Explicit phase work is not a prediction of the whole startup. The
 * phase bar can reset on a changed real roster; a completed phase does not
 * claim overall 100 before the actual playable gate. */
export type StartupObservedWork=Readonly<{phase:StartupPhase;done:number;total:number;unit:string}>;
export function startupDisplay(progress:StartupProgress,state:StartupState,work?:StartupObservedWork){
 if(progress.percent!==null)return {kind:"overall" as const,percent:progress.percent,label:`Loading ${progress.percent}%`,ariaLabel:progress.percent===100?"Startup complete":"Estimated overall startup progress"};
 const checks=gates.filter(k=>state[k]).length;
 const phaseLabel=progress.phase==="terrain"?"Terrain":progress.phase==="detail"?"Detail":progress.phase==="residents"?"Resident facts":"Startup";
 if(work&&work.phase===progress.phase&&Number.isSafeInteger(work.done)&&Number.isSafeInteger(work.total)&&work.done>0&&work.done<work.total){
  const percent=Math.min(99,Math.floor(100*work.done/work.total));
  return {kind:"phase" as const,percent,label:`${phaseLabel} work ${percent}% - ${checks}/5 readiness checks`,ariaLabel:`${phaseLabel} phase progress only`};
 }
 return {kind:"checks" as const,percent:null,label:`${checks}/5 readiness checks`,ariaLabel:"Startup preparation; overall percent unavailable"};
}
/** Preserve an honest distinction between a nominal ETA and measured work. */
export function defaultStartupTimeText(elapsedMs:number){
 const elapsed=Math.floor(Math.max(0,elapsedMs)/1000);
 return `${elapsed}s / ~${DEFAULT_STARTUP_ESTIMATE_MS/1000}s default estimate${elapsedMs>=DEFAULT_STARTUP_ESTIMATE_MS?" · taking longer":""}`;
}
export function startupTimeText(p:StartupProgress){
 const elapsed=Math.floor(p.elapsedMs/1000);
 if(p.estimatedTotalMs!==null)return p.percent===100?`${elapsed}s elapsed`:`${elapsed}s / ~${Math.ceil(p.estimatedTotalMs/1000)}s total${p.estimateBasis==="alternate-cache"?" - other cache, rough estimate":""}`;
 const fallback=p.overrun?`${elapsed}s elapsed · taking longer than estimate`:defaultStartupTimeText(p.elapsedMs);
 if(p.phaseRemainingMs!==undefined)return `${fallback} · ${p.phase==="terrain"?"terrain":"detail"} ~${Math.ceil(p.phaseRemainingMs/1000)}s remaining`;
 return fallback;
}
