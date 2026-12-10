/** Pure draft schedule: receives an externally verified route, never elects habitat
 * or alters the result from viewport, rendering time or animation frame count. */
import {localDayIndex, localSecondOfDay} from "./clock.ts";
import {positionToEnu,enuToPosition,type CanonicalPosition} from "./planet.ts";
type P=Readonly<CanonicalPosition>;
export type CrowAirRoute=Readonly<{id:string;launch:P;landing:P;takeoffAir:P;landingAir:P}>;
export type CrowActivity=Readonly<{id:string;activity:"ground"|"takeoff"|"flight"|"landing";position:P;bearing:number;pose:"stand"|"up"|"down"|"glide"|"brake"}>;

const OPEN=7*3600,CLOSE=17*3600,PERIOD=336,ROUND=48;
const digest=(s:string)=>{let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return h>>>0;};
const safe=(p:P)=>[p.lon,p.lat,p.elevation].every(Number.isFinite)&&Math.abs(p.lat)<=Math.PI/2;
const bearingTo=(a:P,b:P)=>{const d=positionToEnu(b,a);return Math.atan2(d.east,d.north);};
function at(a:P,b:P,t:number):P {
 if(t<=0)return a;if(t>=1)return b;
 const d=positionToEnu({...b,elevation:a.elevation},a),
  q=enuToPosition({east:d.east*t,north:d.north*t,up:d.up*t},a);
 return {lon:q.lon,lat:q.lat,elevation:a.elevation+(b.elevation-a.elevation)*t};
}
const knots=[[0,.18],[1.8,1.4],[4,2.7],[8,2.7],[9.8,1.4],[12,.18]] as const;
function airAt(r:CrowAirRoute,travel:number):P{
 if(travel<=0)return r.takeoffAir;if(travel>=1)return r.landingAir;
 const metres=travel*12;
 const index=knots.findIndex(q=>q[0]>=metres);
 const [a,b]=[knots[index-1],knots[index]],x=(metres-a[0])/(b[0]-a[0]),v=at(r.takeoffAir,r.landingAir,travel);
 const knotHeight=(k:number)=>k===5?r.landingAir.elevation:r.launch.elevation+knots[k][1];
 return {...v,elevation:knotHeight(index-1)+(knotHeight(index)-knotHeight(index-1))*x};
}
/** First flight time after local daylight opens, from the canonical calendar. */
export function crowDaylightStart(route:CrowAirRoute,seed:string,tick:number){
 const day=localDayIndex(tick,route.launch.lon);
 return OPEN+digest(`${seed}/CROW/v1/${route.id}/${day}`)%PERIOD;
}
/** Forecast positions solely from physical game seconds. A bounded daytime
 * cycle remains on its verified pads at night; no tree perch is inferred. */
export function coniferCrowAt(route:CrowAirRoute,seed:string,gameSecond:number):CrowActivity|null{
 if(!seed||!route.id||!Number.isSafeInteger(gameSecond)||gameSecond<0
   ||![route.launch,route.landing,route.takeoffAir,route.landingAir].every(safe))return null;
 const second=localSecondOfDay(gameSecond,route.launch.lon);
 const start=crowDaylightStart(route,seed,gameSecond);
 const cycle=second>=start?Math.floor((second-start)/PERIOD):-1;
 const begin=start+cycle*PERIOD, p=second-begin;
 const home={id:route.id,activity:"ground",position:route.launch,bearing:bearingTo(route.launch,route.landing),pose:"stand"} as const;
 if(cycle<0||p>=ROUND||begin+ROUND>CLOSE)return home;
 const outbound=p<24, phase=p%24, t=outbound?phase:phase-4;
 const hold=outbound?route.landing:route.launch;
 const from=outbound?route.launch:route.landing, to=outbound?route.landing:route.launch,
   airFrom=outbound?route.takeoffAir:route.landingAir, airTo=outbound?route.landingAir:route.takeoffAir;
 const bearing=bearingTo(from,to);
 if(t<0||t>=13)return outbound?{id:route.id,activity:"ground",position:hold,bearing,pose:"stand"}:
  t<0?{id:route.id,activity:"ground",position:from,bearing,pose:"stand"}:home;
 if(t<2) return {id:route.id,activity:"takeoff",position:at(from,airFrom,t/2),bearing,pose:t===0?"stand":"up"};
 if(t<11)return {id:route.id,activity:"flight",position:airAt(route,outbound?(t-2)/9:1-(t-2)/9),
  bearing,pose:(["up","glide","down","glide"] as const)[t%4]};
 return {id:route.id,activity:"landing",position:at(airTo,to,(t-11)/2),bearing,pose:"brake"};
}
