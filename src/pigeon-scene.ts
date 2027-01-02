import {workerNameForActiveCampaign} from "./clock.ts";
import type * as pc from "playcanvas";
import {WORLD_SEED} from "./config.ts";
import {pigeonFlockInView,pigeonSettlementNear} from "./pigeon-focus.ts";
import {createPigeonPreview,type PigeonGazeResolver} from "./pigeon-preview.ts";
import type {PigeonLookup,PigeonLookupResult} from "./pigeon-worker.ts";
import type {LocalRenderFrame} from "./render-frame.ts";
import type {PigeonFlock} from "./settlement-pigeons.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT, greatCircleDistance, lonLatToSource, sourceToLonLat, wrapSourceX} from "./planet.ts";
import {inFocusAdmissionArea,type FocusFootprint} from "./focus-locomotion.ts";
import {trackPigeonFlight} from "./pigeon-flight-focus.ts";

type Observation=Readonly<{x:number;z:number;shape:Omit<FocusFootprint,"origin">}>;
type Carry=Readonly<{origin:{x:number;z:number};flight:ReturnType<typeof trackPigeonFlight>}>;
const metre=CANONICAL_METRES_PER_SOURCE_UNIT;
const project=(p:{x:number;z:number},o:{x:number;z:number})=>({eastM:wrapSourceX(p.x-o.x)*metre,northM:(o.z-p.z)*metre});
function areaFor(camera:Observation|undefined,carried:Carry){
  if(!camera)return;
  const area={...camera.shape,origin:project(camera,carried.origin)};
  const margin=area.exitBufferM-area.entryBufferM+carried.flight.extentM;
  return inFocusAdmissionArea({eastM:0,northM:0},area,margin)?area:undefined;
}

const CACHE_LIMIT=24;
/** One async registry request at a time. Changing a camera never changes
 * the authority's result, and a late response cannot replace a new view. */
export function createPigeonScene(app:pc.AppBase,parent:pc.Entity,frame:LocalRenderFrame){
  const preview=createPigeonPreview(app,parent,frame),cache=new Map<string,PigeonFlock|null>();
  let worker:Worker|undefined,unavailable=false,disposed=false,pending:string|null=null,
    settlement:string|null=null,x0=NaN,z0=NaN,zoom=NaN,time=NaN,visible=false,active=false,dirty=true,seed:string|null=null,
    current:PigeonFlock|null=null,tier:"hero"|"close"="hero";
  let previousCamera:Observation|undefined,movementTick=0;
  const movement=new Map<string,Carry>();
  function advance(tick:number,focus?:Observation){
    movementTick=Math.max(movementTick,tick);
    for(const [code,carried] of movement){
      carried.flight.step(movementTick,areaFor(previousCamera,carried));
      if(!areaFor(focus,carried)&&carried.flight.matchesNative())movement.delete(code);
    }
    previousCamera=focus;
  }
  function stop(){
    unavailable=true;pending=null;worker?.terminate();worker=undefined;
  }
  function query(code:string){
    if(unavailable||pending!==null||cache.has(code))return;
    if(!worker){
      try{
        worker=new Worker(new URL("./pigeon-worker-bootstrap.ts",import.meta.url),{type:"module",name:workerNameForActiveCampaign()});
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
    clearFocus(tick:number){advance(tick);},
    update(detail:boolean,x:number,z:number,halfHeightM:number,tick:number,focus?:Observation,gaze?:PigeonGazeResolver){
      if(disposed)return;
      advance(tick,focus);
      if(!detail&&!focus){
        if(visible)preview.update(null,false,tick,tier);
        visible=false;active=false;settlement=null;current=null;return;
      }
      const moved=!active||x!==x0||z!==z0,zoomed=halfHeightM!==zoom,reveal=detail&&!visible;
      if(moved)settlement=pigeonSettlementNear(x,z);
      active=true;x0=x;z0=z;zoom=halfHeightM;
      if(settlement)query(settlement);
      if(focus){
        const center=sourceToLonLat(focus.x,focus.z),
          radius=Math.hypot(focus.shape.halfWidthM+focus.shape.exitBufferM,focus.shape.halfDepthM+focus.shape.exitBufferM);
        for(const flock of cache.values()){
          if(!flock||movement.has(flock.code)||greatCircleDistance(center,flock.roost.origin)>radius+8)continue;
          const origin=lonLatToSource(flock.roost.origin.lon,flock.roost.origin.lat);
          const flight=trackPigeonFlight(flock,movementTick,p=>project(lonLatToSource(p.lon,p.lat),origin));
          const carried={origin,flight};
          if(areaFor(focus,carried))movement.set(flock.code,carried);
        }
      }
      if(!detail){
        if(visible)preview.update(null,false,tick,tier);
        visible=false;return;
      }
      visible=true;
      if(moved||zoomed||dirty||reveal){
        current=pigeonFlockInView(settlement?cache.get(settlement)??null:null,x,z,halfHeightM);
        tier=halfHeightM<=10?"hero":"close";
      }
      if(moved||zoomed||dirty||time!==tick||reveal){
        const actual=current?movement.get(current.code)?.flight.read():undefined;
        preview.update(current,current!==null,tick,tier,actual,sourceToLonLat(x,z),gaze);
      }
      dirty=false;time=tick;
    },
    evidence:()=>({tier,seed,village:settlement,pending,registryKnown:settlement!==null&&cache.has(settlement),
      animals:preview.evidence().map(({code,action,position,bearing,pose,visualPose})=>({code,action,position,bearing,pose,visualPose}))}),
  };
}
