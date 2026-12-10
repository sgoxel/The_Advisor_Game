import {TIME_SCALE} from "./clock.ts";
import {advanceFocusRoute,metricCursorAt,prepareMetricRoute,type FocusFootprint,type MetricRoutePoint} from "./focus-locomotion.ts";
import {greatCircleDistance,type LonLat} from "./planet.ts";
import {pigeonAtFlightProgress,pigeonFlightAction,pigeonFlightIntents,
  PIGEON_FLIGHT_SEGMENTS,PIGEON_NATIVE_FLIGHT_SECONDS,type PigeonFlock} from "./settlement-pigeons.ts";

export const OBSERVED_PIGEON_FLIGHT_MPS=4;
const N=PIGEON_FLIGHT_SEGMENTS,EPS=1e-8;

/** Reparameterize time along the existing certified curve. The focus footprint
 * is horizontal, but observed pace uses actual three-dimensional arc length. */
export function trackPigeonFlight(flock:PigeonFlock,startTick:number,project:(p:LonLat)=>MetricRoutePoint){
  let tick=startTick,intents=pigeonFlightIntents(flock,tick);
  const lanes=flock.members.map((bird,i)=>{
    const samples=Array.from({length:N+1},(_,j)=>pigeonAtFlightProgress(flock,bird,j/N,"fly").position);
    const path=prepareMetricRoute(samples.map(project));
    if(path.segmentLengthsM.length!==N)throw new RangeError("Collapsed certified pigeon arc");
    const pace=path.segmentLengthsM.map((horizontal,j)=>{
      const a=samples[j],b=samples[j+1];
      const physical=Math.hypot(greatCircleDistance(a,b),b.elevation-a.elevation);
      return {nearMps:OBSERVED_PIGEON_FLIGHT_MPS*horizontal/physical,
        farMps:horizontal*N/PIGEON_NATIVE_FLIGHT_SECONDS*TIME_SCALE};
    });
    return {bird,path,pace,airborne:intents[i].airborne,cursor:metricCursorAt(path,0),progress:intents[i].progress};
  });
  function nativePositions(){
    for(const [i,lane] of lanes.entries()){
      const intent=intents[i], split=intent.progress*N, seg=Math.floor(split);
      const distance=lane.path.prefixM[seg]+lane.path.segmentLengthsM[seg]*(split-seg);
      lane.cursor=metricCursorAt(lane.path,distance);
      lane.airborne=intent.airborne;lane.progress=intent.progress;
    }
  }
  nativePositions();
  function read(){
    return lanes.map(l=>pigeonAtFlightProgress(flock,l.bird,l.progress,l.airborne?pigeonFlightAction(l.progress):"perch"));
  }
  const matchesNative=()=>lanes.every((l,i)=> l.airborne===intents[i].airborne && Math.abs(l.progress-intents[i].progress)<=EPS);
  return {
    read,matchesNative,
    extentM:Math.max(0,...lanes.flatMap(l=>l.path.points.map(p=>Math.hypot(p.eastM,p.northM)))),
    step(nextTick:number,area?:FocusFootprint){
      if(!Number.isSafeInteger(nextTick)||nextTick<tick)throw new RangeError("Pigeon flight cannot rewind");
      while(tick<nextTick&&(area||!matchesNative())){
        for(const lane of lanes) if(lane.airborne){
          const cursor=lane.cursor=advanceFocusRoute(lane.path,lane.cursor,1/TIME_SCALE,i=>lane.pace[i],area);
          if(cursor.segment>=N){lane.airborne=false;lane.progress=0;}
          else lane.progress=(cursor.segment+cursor.segmentDistanceM/lane.path.segmentLengthsM[cursor.segment])/N;
        }
        const next=pigeonFlightIntents(flock,++tick);
        for(const [i,lane] of lanes.entries()) {
          if(!lane.airborne&&next[i].airborne&&!intents[i].airborne){
            lane.cursor=metricCursorAt(lane.path,0);lane.progress=0;lane.airborne=true;
          }
        }
        intents=next;
      }
      if(!area&&tick<nextTick){intents=pigeonFlightIntents(flock,tick=nextTick);nativePositions();}
      return read();
    }
  };
}
