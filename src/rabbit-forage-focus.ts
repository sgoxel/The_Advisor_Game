import {TIME_SCALE,FANTASY_DAY_SECONDS,localSecondOfDay} from "./clock.ts";
import {digest} from "./world-core.ts";
import {nextLivingTargetBoundary} from "./living-focus-dwell.ts";
import {advanceFocusRoute,metricCursorAt,metricRoutePosition,prepareMetricRoute,
  type FocusFootprint,type MetricRoutePoint} from "./focus-locomotion.ts";
import {rabbitAtForagePortion,rabbitForageIntentAt,rabbitStateOnCertifiedRoute,type RabbitForageRoute} from "./rabbit-forage-state.ts";
import type {Rabbit} from "./rabbit-warren.ts";
import type {LonLat} from "./planet.ts";

export const OBSERVED_RABBIT_FORAGE_MPS=.45;
const EPS=1e-8;

/** Preserve a certified ground lane and its clock intentions while changing only
 * how far the existing rabbit physically advances during the current interval. */
export function trackRabbitForage(rabbit:Rabbit,route:RabbitForageRoute,initialTick:number,
  project:(p:LonLat)=>MetricRoutePoint){
 const from=project(route.knots[0]), end=project(route.knots.at(-1)!);
 const outward=prepareMetricRoute([from,end]),inward=prepareMetricRoute([end,from]);
 const ratio=outward.lengthM/Math.hypot(route.east,route.north);
 if(!Number.isFinite(ratio)||ratio<=0)throw new RangeError("Collapsed rabbit lane");
 const pace={nearMps:OBSERVED_RABBIT_FORAGE_MPS*ratio,farMps:outward.lengthM*TIME_SCALE/route.duration};
 // The native rabbitActionAt and rabbitForageIntentAt use the same
 // FNV identity offset and half-open 05–08 / 16–20 local windows.
 // A certified integer duration permits skipping ONLY a settled dwell;
 // leave every moving tick and its footprint hysteresis unchanged.
 const off=digest(rabbit.code)%601-300,d=route.duration;
 const boundaries=Number.isSafeInteger(d)&&d>0&&2*d<3*3600
   ?[5*3600-off,8*3600-off-d,16*3600-off,20*3600-off-d]:null;
 let tick=initialTick,intent=rabbitForageIntentAt(rabbit,route,tick),portion=intent.portion,inside=false;
 const matchesNative=()=>Math.abs(portion-intent.portion)<=EPS;
 const moving=()=>Math.abs(portion-intent.target)>EPS;
 function read(){
   if(moving()) return rabbitAtForagePortion(rabbit,route,portion,intent.target===1?"outbound":"inbound");
   return matchesNative()?rabbitStateOnCertifiedRoute(rabbit,tick,route):
     rabbitAtForagePortion(rabbit,route,portion,intent.target===1?"feeding":"home");
 }
 return {
   read,matchesNative,extentM:Math.max(Math.hypot(from.eastM,from.northM),Math.hypot(end.eastM,end.northM)),
   step(nextTick:number,area?:FocusFootprint){
     if(!Number.isSafeInteger(nextTick)||nextTick<tick)throw new RangeError("Rabbit forage cannot rewind");
     while(tick<nextTick&&(area||!matchesNative())){
       // In a settled native dwell no position or insideFocus flag
       // changes before the next target boundary. Consume that boundary
       // exactly as the reference ++tick would, never skip a moving tick.
       if(area&&boundaries&&!moving()&&matchesNative()&&(intent.phase==="home"||intent.phase==="feeding")){
         const delta=nextLivingTargetBoundary(localSecondOfDay(tick,rabbit.position.lon),boundaries,FANTASY_DAY_SECONDS);
         if(delta!==undefined&&delta>1){
           tick=Math.min(nextTick,tick+delta);
           intent=rabbitForageIntentAt(rabbit,route,tick);
           continue;
         }
       }
       if(moving()){
         const out=intent.target===1,path=out?outward:inward,progress=(out?portion:1-portion)*path.lengthM;
         const cursor=advanceFocusRoute(path,metricCursorAt(path,progress,inside),1/TIME_SCALE,pace,area);
         inside=cursor.insideFocus;
         const next=metricRoutePosition(path,cursor);
         portion=next.arrived?intent.target:out?next.distanceM/path.lengthM:1-next.distanceM/path.lengthM;
       }
       intent=rabbitForageIntentAt(rabbit,route,++tick);
     }
     if(!area&&tick<nextTick){intent=rabbitForageIntentAt(rabbit,route,tick=nextTick);portion=intent.portion;inside=false;}
     return read();
   },
 };
}
