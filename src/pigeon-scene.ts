import type * as pc from "playcanvas";
import {WORLD_SEED,workerNameForSeed} from "./config.ts";
import {pigeonFlockInView,pigeonSettlementNear} from "./pigeon-focus.ts";
import {createPigeonPreview} from "./pigeon-preview.ts";
import type {PigeonLookup,PigeonLookupResult} from "./pigeon-worker.ts";
import type {LocalRenderFrame} from "./render-frame.ts";
import type {PigeonFlock} from "./settlement-pigeons.ts";

const CACHE_LIMIT=24;
/** One async registry request at a time. Changing a camera never changes
 * the authority's result, and a late response cannot replace a new view. */
export function createPigeonScene(app:pc.AppBase,parent:pc.Entity,frame:LocalRenderFrame){
  const preview=createPigeonPreview(app,parent,frame),cache=new Map<string,PigeonFlock|null>();
  let worker:Worker|undefined,unavailable=false,disposed=false,pending:string|null=null,
    settlement:string|null=null,x0=NaN,z0=NaN,zoom=NaN,time=NaN,visible=false,dirty=true,seed:string|null=null,
    current:PigeonFlock|null=null,tier:"hero"|"close"="hero";
  function stop(){
    unavailable=true;pending=null;worker?.terminate();worker=undefined;
  }
  function query(code:string){
    if(unavailable||pending!==null||cache.has(code))return;
    if(!worker){
      try{
        worker=new Worker(new URL("./pigeon-worker.ts",import.meta.url),{type:"module",name:workerNameForSeed(WORLD_SEED)});
        worker.onmessage=(event:MessageEvent<PigeonLookupResult>)=>{
          const message=event.data;
          if(message.code!==pending)return;
          if(message.seed!==WORLD_SEED){stop();return;}
          pending=null;seed=message.seed;dirty=true;
          cache.set(message.code,message.failed?null:message.flock);
          while(cache.size>CACHE_LIMIT)cache.delete(cache.keys().next().value!);
        };
        worker.onerror=()=>{stop();};
      }catch{stop();return;}
    }
    pending=code;
    const message:PigeonLookup={code,seed:WORLD_SEED};
    worker.postMessage(message);
  }
  app.once("destroy",()=>{disposed=true;stop();cache.clear();});
  return {
    update(detail:boolean,x:number,z:number,halfHeightM:number,tick:number){
      if(disposed)return;
      if(!detail){
        if(visible)preview.update(null,false,tick,tier);
        visible=false;settlement=null;current=null;return;
      }
      const moved=!visible||x!==x0||z!==z0,zoomed=halfHeightM!==zoom;
      if(moved)settlement=pigeonSettlementNear(x,z);
      visible=true;x0=x;z0=z;zoom=halfHeightM;
      if(settlement)query(settlement);
      if(moved||zoomed||dirty){
        current=pigeonFlockInView(settlement?cache.get(settlement)??null:null,x,z,halfHeightM);
        tier=halfHeightM<=10?"hero":"close";
      }
      if(moved||zoomed||dirty||time!==tick)preview.update(current,current!==null,tick,tier);
      dirty=false;time=tick;
    },
    evidence:()=>({tier,seed,village:settlement,pending,registryKnown:settlement!==null&&cache.has(settlement),
      animals:preview.evidence().map(({code,action,position,bearing,pose})=>({code,action,position,bearing,pose}))}),
  };
}
