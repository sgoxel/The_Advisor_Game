/** Display-only elapsed estimate. A single monotonic timeline survives the
 * bootstrap/main handoff, phase/roster changes and delayed JS samples. Actual
 * readiness, history and timeout remain in StartupProgressTracker/main. */
import {DEFAULT_STARTUP_ESTIMATE_MS,defaultStartupTimeText,startupTimeText,type StartupProgress} from "./startup-progress.ts";
import {setText} from "./idle-write-guard.ts";
const CAP=.96,OVERRUN_CAP=.99,COMPLETION_MS=180;
type Segment=Readonly<{at:number;from:number;to:number;duration:number}>;
type Sample=Readonly<{fraction:number;percent:number;segment:Segment;retarget:boolean}>;
export class StartupDisplayTimeline {
 private segment:Segment|undefined;
 private elapsed=0;
 private estimate:number|undefined;
 private nominal=true;
 private tail=false;
 private complete=false;
 get displayEstimate(){return this.estimate??DEFAULT_STARTUP_ESTIMATE_MS;}
 get isNominal(){return this.nominal;}
 private fractionAt(elapsed:number){
  const s=this.segment;if(!s)return 0;
  return s.duration<=0?s.to:s.from+(s.to-s.from)*Math.min(1,Math.max(0,(elapsed-s.at)/s.duration));
 }
 update(p:StartupProgress):Sample{
  const elapsed=this.elapsed=Math.max(this.elapsed,Number.isFinite(p.elapsedMs)?Math.max(0,p.elapsedMs):0);
  const estimate=p.estimatedTotalMs!==null&&Number.isFinite(p.estimatedTotalMs)&&p.estimatedTotalMs>0?p.estimatedTotalMs:DEFAULT_STARTUP_ESTIMATE_MS;
  let retarget=false;
  if(p.percent===100&&!this.complete){
   const from=this.fractionAt(elapsed);this.complete=true;retarget=true;
   this.segment={at:elapsed,from,to:1,duration:COMPLETION_MS};
  }else if(!this.complete){
   if(!this.segment){
    const from=Math.min(CAP,elapsed/estimate);
    this.segment={at:elapsed,from,to:CAP,duration:Math.max(0,CAP*estimate-elapsed)};this.estimate=estimate;this.nominal=p.estimatedTotalMs===null;retarget=true;
   }
   // Freeze this load's presentation denominator: actual phase/ETA changes
   // cannot accelerate, reset, or stall the visual pace. Readiness remains
   // independent. If the estimate is exceeded, advance slowly to 99%.
   if(!this.tail&&elapsed>=CAP*this.displayEstimate){
    const at=CAP*this.displayEstimate, end=2*this.displayEstimate;
    const from=CAP+(OVERRUN_CAP-CAP)*Math.min(1,(elapsed-at)/(end-at));
    this.segment={at:elapsed,from,to:OVERRUN_CAP,duration:Math.max(0,end-elapsed)};this.tail=true;retarget=true;
   }
  }
  const fraction=this.fractionAt(elapsed);
  return {fraction,percent:this.complete?100:Math.min(99,Math.floor(fraction*100+1e-8)),segment:this.segment!,retarget};
 }
}
export function nominalStartupProgress(elapsedMs:number):StartupProgress{
 return {percent:null,elapsedMs:Math.max(0,elapsedMs),estimatedTotalMs:null,overrun:false,phase:"workers"};
}
/** Give a visible loading screen one real rendering opportunity before
 * evaluating synchronous world modules. Hydration may run concurrently.
 * No forced sleep: hidden/no-frame browsers skip or use the 120ms upper bound. */
export function yieldStartupPaint(doc:Document):Promise<void>{
 const host=doc.defaultView;
 if(doc.hidden||!host||typeof host.requestAnimationFrame!=="function")return Promise.resolve();
 return new Promise(resolve=>{
  let frame:number|undefined,after:number|undefined,deadline:number|undefined,done=false;
  const finish=()=>{if(done)return;done=true;if(frame!==undefined)host.cancelAnimationFrame(frame);if(after!==undefined)host.clearTimeout(after);if(deadline!==undefined)host.clearTimeout(deadline);resolve();};
  frame=host.requestAnimationFrame(()=>{
   // The first callback precedes its paint. Wait for the next frame so the
   // compositor owns the transform before synchronous world evaluation.
   frame=host.requestAnimationFrame(()=>{after=host.setTimeout(finish,0);});
  });
  deadline=host.setTimeout(finish,120);
 });
}
type Surface={timeline:StartupDisplayTimeline;animation?:Animation};
const surfaces=new WeakMap<Document,Surface>();
/** The browser may composite transform animation while its JS thread is busy.
 * If WAAPI/compositing is unavailable, normal samples still advance the bar;
 * text can only be painted when the main thread is available. No worker writes
 * DOM or completion, and no synthetic progress feeds the measurement history. */
export function paintStartupDisplay(doc:Document,p:StartupProgress){
 const bar=doc.getElementById("loading-bar"),fill=doc.getElementById("loading-fill"),label=doc.getElementById("loading-percent"),time=doc.getElementById("loading-time");
 if(!bar||!fill||!label||!time)return;
 let surface=surfaces.get(doc);
 if(!surface){surface={timeline:new StartupDisplayTimeline()};surfaces.set(doc,surface);}
 const value=surface.timeline.update(p),kind=p.percent===100||!surface.timeline.isNominal?"overall":"default";
 if(value.retarget){
  surface.animation?.cancel();surface.animation=undefined;
  const {from,to,duration}=value.segment;
  fill.style.transform="scaleX("+from+")";
  if(duration>0&&typeof fill.animate==="function")try{
   surface.animation=fill.animate([{transform:"scaleX("+from+")"},{transform:"scaleX("+to+")"}],{duration,easing:"linear",fill:"forwards"});
   // A pending WAAPI start can otherwise resolve only after a long JS task
   // and restart the visible bar at zero. Pin to the real document timeline.
   const now=doc.timeline?.currentTime;
   if(typeof now==="number"&&Number.isFinite(now))surface.animation.startTime=now;
  }catch{/* older embedded browsers use sampled transform below */}
 }
 if(!surface.animation)fill.style.transform="scaleX("+value.fraction+")";
 if(bar.dataset.progressKind!==kind)bar.dataset.progressKind=kind;
 const percent=String(value.percent);if(bar.getAttribute("aria-valuenow")!==percent)bar.setAttribute("aria-valuenow",percent);
 const aria=p.percent===100?"Startup complete":kind==="default"?"Estimated overall startup progress (nominal default)":"Estimated overall startup progress";
 if(bar.getAttribute("aria-label")!==aria)bar.setAttribute("aria-label",aria);
 setText(label,"Loading "+percent+"%");setText(time,p.percent===100?startupTimeText(p):surface.timeline.isNominal?defaultStartupTimeText(p.elapsedMs):`${Math.floor(p.elapsedMs/1000)}s / ~${Math.ceil(surface.timeline.displayEstimate/1000)}s total${p.elapsedMs>=surface.timeline.displayEstimate?" - taking longer":""}`);
}
