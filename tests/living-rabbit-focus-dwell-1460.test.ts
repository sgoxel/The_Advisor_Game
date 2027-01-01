import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import {trackRabbitForage} from "../src/rabbit-forage-focus.ts";
import {nextLivingTargetBoundary} from "../src/living-focus-dwell.ts";
import {tickAtLocalTime} from "../src/clock.ts";
import {digest} from "../src/world-core.ts";
import {enuToPosition,normalizeLongitude,CANONICAL_PLANET_RADIUS} from "../src/planet.ts";
import {TIME_SCALE} from "../src/clock.ts";
import {advanceFocusRoute,metricCursorAt,metricRoutePosition,prepareMetricRoute,
  type FocusFootprint,type MetricRoutePoint} from "../src/focus-locomotion.ts";
import {rabbitAtForagePortion,rabbitForageIntentAt,rabbitStateOnCertifiedRoute,type RabbitForageRoute} from "../src/rabbit-forage-state.ts";
import type {Rabbit} from "../src/rabbit-warren.ts";
import type {LonLat} from "../src/planet.ts";

const OBSERVED_RABBIT_FORAGE_MPS=.45;
const EPS=1e-8;

/** Preserve a certified ground lane and its clock intentions while changing only
 * how far the existing rabbit physically advances during the current interval. */
function oldTrackRabbitForage(rabbit:Rabbit,route:RabbitForageRoute,initialTick:number,
  project:(p:LonLat)=>MetricRoutePoint){
 const from=project(route.knots[0]), end=project(route.knots.at(-1)!);
 const outward=prepareMetricRoute([from,end]),inward=prepareMetricRoute([end,from]);
 const ratio=outward.lengthM/Math.hypot(route.east,route.north);
 if(!Number.isFinite(ratio)||ratio<=0)throw new RangeError("Collapsed rabbit lane");
 const pace={nearMps:OBSERVED_RABBIT_FORAGE_MPS*ratio,farMps:outward.lengthM*TIME_SCALE/route.duration};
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

test("periodic strict target boundary, wrap, and invalid candidates",()=>{
 assert.equal(nextLivingTargetBoundary(0,[100,200],86400),100);
 assert.equal(nextLivingTargetBoundary(100,[100,200],86400),100);
 assert.equal(nextLivingTargetBoundary(201,[100,200],86400),86299);
 assert.equal(nextLivingTargetBoundary(86399,[100,200],86400),101);
 assert.equal(nextLivingTargetBoundary(0,[200,100],86400),undefined);
 assert.equal(nextLivingTargetBoundary(0,[100,100],86400),undefined);
 assert.equal(nextLivingTargetBoundary(0,[100,86400],86400),undefined);
});
type Fixture={rabbit:Rabbit;route:RabbitForageRoute};
function parity(f:Fixture){
 const {rabbit,route}=f;
 const project=(p:LonLat)=>({eastM:normalizeLongitude(p.lon-rabbit.position.lon)*Math.cos(rabbit.position.lat)*CANONICAL_PLANET_RADIUS,
 northM:(p.lat-rabbit.position.lat)*CANONICAL_PLANET_RADIUS});
 const off=digest(rabbit.code)%601-300,day=3;
 const t=(s:number)=>tickAtLocalTime(day,s,rabbit.position.lon);
 const area:FocusFootprint={origin:{eastM:0,northM:0},angleRad:0,halfWidthM:20,halfDepthM:20,entryBufferM:2,exitBufferM:3};
 // All target boundaries with +/-1, native transitions, same-time
 // reentry, and a two-day gap. Old tick-by-tick behavior is the oracle.
 const a=t(0),old=oldTrackRabbitForage(rabbit,route,a,project),now=trackRabbitForage(rabbit,route,a,project);
 const base=[5*3600-off,8*3600-off-route.duration,8*3600-off,16*3600-off,20*3600-off-route.duration,20*3600-off];
 const checkpoints=[...new Set([a,...base.flatMap(s=>[-1,0,1,24,240,400].map(d=>t(s+d))),t(86400),t(2*86400)])].sort((a,b)=>a-b);
 for(const tick of checkpoints){
  assert.deepEqual(now.step(tick,area),old.step(tick,area),rabbit.code+" "+tick);
  assert.equal(now.matchesNative(),old.matchesNative());
  assert.deepEqual(now.step(tick),old.step(tick),"same time");
 }
 const begin=t(5*3600-off),o=oldTrackRabbitForage(rabbit,route,begin,project),n=trackRabbitForage(rabbit,route,begin,project);
 for(const [delta,focus] of [[24,area],[24,undefined],[25,undefined],[48,undefined],[400,area],[500,area],[10800,area],[10801,undefined]] as const){
  assert.deepEqual(n.step(begin+delta,focus),o.step(begin+delta,focus),"near/far "+delta);
  assert.equal(n.matchesNative(),o.matchesNative());
 }
}
for(const [seed,lon] of [["ALDERWICK",-.9],["KERRAN",.75]] as const)test("dwell skip exact old tick parity: "+seed,()=>{
 const position={lon,lat:.1,elevation:42},rabbit={code:`ADVISOR-0126-${seed}/TEST/0`,position};
 const route={knots:Array.from({length:31},(_,i)=>enuToPosition({east:7.5*i/30,north:0,up:0},position)),east:7.5,north:0,yaw:90,duration:10};
 parity({rabbit,route});
});
// Local actual native receipts are optional and never committed/generated by
// this test. Public CI uses the independent deterministic synthetic cases.
for(const path of (process.env.ADVISOR_RABBIT_ACTUAL_FIXTURES??"").split(":").filter(Boolean)){
 const f=JSON.parse(fs.readFileSync(path,"utf8"));
 for(const r of f.results) test("real native owner dwell parity: "+r.rabbit.code,()=>parity(r));
}
