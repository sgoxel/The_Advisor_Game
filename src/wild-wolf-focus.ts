import {TIME_SCALE,localDayIndex,localSecondOfDay} from "./clock.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE,sourceToLonLat,wrapSourceX} from "./planet.ts";
import {advanceFocusRoute,inFocusAdmissionArea,metricCursorAt,prepareMetricRoute,type FocusFootprint} from "./focus-locomotion.ts";
import {WOLF_WALK_MPS,WOLF_WATCH_TICKS,wildWolfPackAt,wolfLanePointAt,wolfPatrolLegSeconds,wolfPatrolStart,type WildWolfPack} from "./wild-wolf-pack.ts";

type SourcePoint=Readonly<{x:number;z:number}>;
export type WolfFocusCamera=SourcePoint & Readonly<{shape:Omit<FocusFootprint,"origin">}>;
type NativeState=ReturnType<typeof wildWolfPackAt>[number];
export type WolfPresentation=NativeState & Readonly<{walkDistanceM?:number}>;
const project=(p:SourcePoint,o:SourcePoint)=>({eastM:wrapSourceX(p.x-o.x)*SCALE,northM:(o.z-p.z)*SCALE});

export function wolfFocusArea(pack:WildWolfPack,camera:WolfFocusCamera|undefined){
  if(!camera)return undefined;
  const origin=pack.members[0].lane[0], area={...camera.shape,origin:project(camera,origin)};
  // The certified wolf lanes are straight in source space. Their endpoint
  // radius conservatively covers the interior, including all flank lanes.
  let extent=0;
  for(const wolf of pack.members)for(const p of [wolf.lane[0],wolf.lane[wolf.lane.length-1]]){
    const q=project(p,origin);extent=Math.max(extent,Math.hypot(q.eastM,q.northM));
  }
  return inFocusAdmissionArea({eastM:0,northM:0},area,extent+area.exitBufferM-area.entryBufferM)?area:undefined;
}

const local=(pack:WildWolfPack,tick:number)=>({second:localSecondOfDay(tick,pack.lon),day:localDayIndex(tick,pack.lon)});
function nextDeparture(pack:WildWolfPack,delay:number,tick:number){
  const {second,day}=local(pack,tick);
  const dawn=wolfPatrolStart(pack,day,"dawn")+delay,dusk=wolfPatrolStart(pack,day,"dusk")+delay;
  return tick+(second<dawn?dawn:second<dusk?dusk:86400+wolfPatrolStart(pack,day+1,"dawn")+delay)-second;
}
function nativeProgress(pack:WildWolfPack,delay:number,tick:number){
  const {second,day}=local(pack,tick),leg=wolfPatrolLegSeconds(pack);
  const t=second-wolfPatrolStart(pack,day,second<17*3600+1800?"dawn":"dusk")-delay;
  if(t>=0&&t<leg)return {action:"roam" as const,f:t/leg,watchUntil:0};
  if(t>=leg&&t<leg+WOLF_WATCH_TICKS)return {action:"watch" as const,f:1,watchUntil:tick+leg+WOLF_WATCH_TICKS-t};
  if(t>=leg+WOLF_WATCH_TICKS&&t<2*leg+WOLF_WATCH_TICKS)
    return {action:"return" as const,f:(2*leg+WOLF_WATCH_TICKS-t)/leg,watchUntil:0};
  return {action:"rest" as const,f:0,watchUntil:0};
}

/** Move only a registered pack, over its exact already-certified polylines.
 * Camera geometry changes pace, never admission, route choice, or clock. */
export function createWolfFocusPatrol(pack:WildWolfPack,start:number){
  const origin=pack.members[0].lane[0],leg=wolfPatrolLegSeconds(pack);
  const tracks=pack.members.map(wolf=>{
    const points=wolf.lane.map(p=>project(p,origin)), n=points.length-1;
    const routes=[prepareMetricRoute(points),prepareMetricRoute(points.slice().reverse())] as const;
    if(routes.some(r=>r.segmentLengthsM.length!==n)) throw new RangeError("Degenerate certified wolf lane");
    const rates=routes.map(route=>route.segmentLengthsM.map(m=>{
      const ratio=m*n/pack.distanceM;
      return {nearMps:WOLF_WALK_MPS*ratio,farMps:pack.distanceM/leg*TIME_SCALE*ratio};
    }));
    let tick=start, state=nativeProgress(pack,wolf.delay,start), inside=false;
    let leaveAt=nextDeparture(pack,wolf.delay,tick);
    function matchesNative(){
      const native=nativeProgress(pack,wolf.delay,tick);
      return state.action===native.action&&Math.abs(state.f-native.f)<1e-8&&
        (state.action!=="watch"||state.watchUntil===native.watchUntil);
    }
    return {
      matchesNative,
      read():WolfPresentation{
        const {action,f}=state,p=wolfLanePointAt(wolf.lane,f),a=pack.bearing+(action==="return"?Math.PI:0);
        return {code:wolf.code,territoryId:pack.territoryId,action,
          position:{...sourceToLonLat(p.x,p.z),elevation:p.elevation},bearing:Math.atan2(Math.sin(a),Math.cos(a)),
          walkDistanceM:(action==="return"?1-f:f)*pack.distanceM};
      },
      step(next:number,area?:FocusFootprint){
        if(next<tick)throw new RangeError("Wolf patrol cannot rewind");
        while(tick<next){
          if(!area&&matchesNative()){
            tick=next;state=nativeProgress(pack,wolf.delay,tick);leaveAt=nextDeparture(pack,wolf.delay,tick);inside=false;
            break;
          }
          if(state.action==="rest"){
            // Completed patrols are back at their same native start long before
            // the next window. Old idle days cannot affect this patrol.
            if(next-tick>86400*2){tick=next-86400;state={action:"rest",f:0,watchUntil:0};leaveAt=nextDeparture(pack,wolf.delay,tick);continue;}
            tick=Math.min(next,leaveAt);
            if(tick===leaveAt){state={action:"roam",f:0,watchUntil:0};inside=false;}
            continue;
          }
          tick++;
          if(state.action==="watch"){
            if(tick===state.watchUntil)state={action:"return",f:1,watchUntil:0};
            continue;
          }
          const dir=state.action==="return"?1:0, route=routes[dir], index=n*(dir?1-state.f:state.f);
          const i=Math.min(n-1,Math.floor(index));
          const at=metricCursorAt(route,route.prefixM[i]+(index-i)*route.segmentLengthsM[i],inside);
          const moved=advanceFocusRoute(route,at,1/TIME_SCALE,seg=>rates[dir][seg],area);
          inside=moved.insideFocus;
          if(moved.segment===n){
            if(dir){state={action:"rest",f:0,watchUntil:0};leaveAt=nextDeparture(pack,wolf.delay,tick);}
            else state={action:"watch",f:1,watchUntil:tick+WOLF_WATCH_TICKS};
          }else{
            const f=(moved.segment+moved.segmentDistanceM/route.segmentLengthsM[moved.segment])/n;
            state={...state,f:dir?1-f:f};
          }
        }
      },
    };
  });
  return {
    read:()=>tracks.map(t=>t.read()),
    matchesNative:()=>tracks.every(t=>t.matchesNative()),
    step(tick:number,area?:FocusFootprint){for(const track of tracks)track.step(tick,area);},
  };
}
