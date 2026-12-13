import {TIME_SCALE} from "./clock.ts";
import {advanceFocusRoute,inFocusAdmissionArea,metricCursorAt,prepareMetricRoute,type FocusFootprint,type MetricRoutePoint} from "./focus-locomotion.ts";
import {eagleDistanceAtPhase,eagleNativePhaseAt,eaglePhaseAtDistance,EAGLE_FLIGHT_SECONDS,
  highlandEagleAt,highlandEagleOnSegment,type HighlandEagle} from "./highland-eagle.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT,enuToPosition,lonLatToSource,wrapSourceX} from "./planet.ts";

export type EagleObservation = Readonly<{x:number;z:number;shape:Omit<FocusFootprint,"origin">}>;
// Sustained slope soaring measured around 10.9 m/s in a field study of
// migrating golden eagles. Contact pace is game tuning, not that measurement.
// https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0035548 (Table 1)
export const OBSERVED_EAGLE_SOAR_MPS=11;
export const OBSERVED_EAGLE_CONTACT_MPS=5;
const EPS=1e-7;
const metres=CANONICAL_METRES_PER_SOURCE_UNIT;

/** The carrier never chooses a new path, edits its geometry, or advances the
 * fantasy schedule. Camera state is consumed only over forward elapsed time. */
export function trackEagleFlight(eagle:HighlandEagle,startTick:number){
  const origin=lonLatToSource(eagle.eyrie.contact.lon,eagle.eyrie.contact.lat);
  const project=(v:{x:number;z:number}):MetricRoutePoint=>({
    eastM:wrapSourceX(v.x-origin.x)*metres,northM:(origin.z-v.z)*metres,
  });
  const route=prepareMetricRoute(eagle.route.map(p=>{
    const {lon,lat}=enuToPosition(p,eagle.eyrie.contact);
    return p.east===0&&p.north===0 ? project(origin) : project(lonLatToSource(lon,lat));
  }));
  const count=route.segmentLengthsM.length, d=eagle.routeDistances;
  if(count!==d.length-1)throw new RangeError("Collapsed certified eagle leg");
  const extent=Math.max(...route.points.map(p=>Math.hypot(p.eastM,p.northM)));
  const span=route.segmentLengthsM.map((horizontal,i)=>({horizontal,physical:d[i+1]-d[i]}));
  const pace=span.map(({horizontal,physical},i)=>({
    nearMps:(i===0||i===count-1?OBSERVED_EAGLE_CONTACT_MPS:OBSERVED_EAGLE_SOAR_MPS)*horizontal/physical,
    farMps:horizontal, // Far movement uses the exact invertible native law below.
  }));
  const farTravel={
    secondsAt:(i:number,m:number)=>eaglePhaseAtDistance(eagle,m<=0?d[i]:m>=span[i].horizontal?d[i+1]
      :d[i]+span[i].physical*m/span[i].horizontal)/TIME_SCALE,
    distanceAt:(i:number,seconds:number)=>(eagleDistanceAtPhase(eagle,Math.min(EAGLE_FLIGHT_SECONDS,seconds*TIME_SCALE))
      -d[i])*span[i].horizontal/span[i].physical,
  };
  let tick=startTick,native=eagleNativePhaseAt(eagle,tick),airborne=false,cursor=metricCursorAt(route,0);
  function nativeCursor(phase:number|null){
    if(phase===null)return metricCursorAt(route,0);
    const distance=eagleDistanceAtPhase(eagle,phase);
    let i=0;
    while(i<count-1&&d[i+1]<=distance)i++;
    return metricCursorAt(route,route.prefixM[i]+span[i].horizontal*(distance-d[i])/span[i].physical);
  }
  function syncNative(){cursor=nativeCursor(native);airborne=native!==null;}
  syncNative();
  const along=()=>route.prefixM[cursor.segment]+cursor.segmentDistanceM;
  function matchesNative(){
    const at=nativeCursor(native);
    return airborne===(native!==null)&&Math.abs(along()-(route.prefixM[at.segment]+at.segmentDistanceM))<EPS;
  }
  function read(){
    if(!airborne)return highlandEagleOnSegment(eagle,0,0,false);
    if(matchesNative())return highlandEagleAt(eagle,tick);
    return highlandEagleOnSegment(eagle,cursor.segment,cursor.segmentDistanceM/span[cursor.segment].horizontal,true);
  }
  function footprint(camera:EagleObservation|undefined):FocusFootprint|undefined{
    if(!camera)return;
    const area={...camera.shape,origin:project(camera)};
    const margin=area.exitBufferM-area.entryBufferM+extent;
    return inFocusAdmissionArea({eastM:0,northM:0},area,margin)?area:undefined;
  }
  return {
    read,footprint,
    evidence:()=>({insideFocus:cursor.insideFocus,airborne,alongM:airborne?along():0,nativePhase:native}),
    step(nextTick:number,area?:FocusFootprint){
      if(!Number.isSafeInteger(nextTick)||nextTick<tick)throw new RangeError("Eagle flight cannot rewind");
      while(tick<nextTick&&(area||!matchesNative())){
        if(airborne){
          cursor=advanceFocusRoute(route,cursor,1/TIME_SCALE,i=>pace[i],area,farTravel);
          if(cursor.segment===count){airborne=false;cursor=metricCursorAt(route,0);}
        }
        const next=eagleNativePhaseAt(eagle,++tick);
        if(!airborne&&next===0&&native!==0){cursor=metricCursorAt(route,0);airborne=true;}
        native=next;
      }
      if(!area&&tick<nextTick){native=eagleNativePhaseAt(eagle,tick=nextTick);syncNative();}
    }
  };
}
