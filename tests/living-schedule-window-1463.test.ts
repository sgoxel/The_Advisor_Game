import test from 'node:test';
import assert from 'node:assert/strict';
import {livingWindowPhase} from '../src/living-schedule-window.ts';
import {dogNativeWalkAt,dogWalkStart,DOG_WALK_MPS,DOG_SNIFF_TICKS,type DomesticDog} from '../src/domestic-dog.ts';
import {wildWolfPackAt,wolfLanePointAt,wolfPatrolStart,WOLF_WALK_MPS,WOLF_WATCH_TICKS,type WildWolfPack} from '../src/wild-wolf-pack.ts';
import {localDayIndex,localSecondOfDay,tickAtLocalTime} from '../src/clock.ts';
import {sourceToLonLat} from '../src/planet.ts';
// Independent unmodified legacy arithmetic oracle. Fixtures exercise the
// schedule/position sampler only; actual native lanes have separate tests.
function digest(s:string){let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return h>>>0;}
function oldDog(dog:DomesticDog,tick:number,fraction=0){
 const second=localSecondOfDay(tick,dog.lon),day=localDayIndex(tick,dog.lon),period=second<15*3600?'morning':'afternoon',end=dog.lane.at(-1)!,travel=Math.ceil(end.distance/1.25),t=second-((period==='morning'?7:15)*3600+digest(`${dog.code}/WALK/${day}/${period}`)%300)+fraction;
 let distance=0,action='home';if(t>=0&&t<travel){action='outbound';distance=end.distance*t/travel;}else if(t>=travel&&t<travel+18){action='sniff';distance=end.distance;}else if(t>=travel+18&&t<2*travel+18){action='returning';distance=end.distance*(2*travel+18-t)/travel;}
 return {distance,action,second,day,period,t};
}
function oldWolf(pack:WildWolfPack,tick:number){const second=localSecondOfDay(tick,pack.lon),day=localDayIndex(tick,pack.lon),window=second<17*3600+1800?'dawn':'dusk',start=(window==='dawn'?5*3600+1800:17*3600+1800)+digest(`${pack.code}/PATROL/${day}/${window}`)%180,leg=Math.ceil(pack.distanceM/1.65);
 return pack.members.map(wolf=>{const t=second-start-wolf.delay;let f=0,action='rest';if(t>=0&&t<leg){action='roam';f=t/leg;}else if(t>=leg&&t<leg+12){action='watch';f=1;}else if(t>=leg+12&&t<2*leg+12){action='return';f=(2*leg+12-t)/leg;}
 const p=wolfLanePointAt(wolf.lane,f),angle=pack.bearing+(action==='return'?Math.PI:0);return {code:wolf.code,territoryId:pack.territoryId,action,position:{...sourceToLonLat(p.x,p.z),elevation:p.elevation},bearing:Math.atan2(Math.sin(angle),Math.cos(angle))};});}
test('common phase window preserves half-open boundaries including fractional dwell edge',()=>{const L=7,D=18;for(const [t,phase] of [[-1,'idle'],[0,'outbound'],[L-.01,'outbound'],[L,'dwell'],[L+D-.5,'dwell'],[L+D,'returning'],[2*L+D-.01,'returning'],[2*L+D,'idle']] as const)assert.equal(livingWindowPhase(t,L,D),phase);});
test('two seeded identities two local days: exact dog distance and wolf member schedule/position parity',()=>{
 assert.equal(DOG_WALK_MPS,1.25);assert.equal(DOG_SNIFF_TICKS,18);assert.equal(WOLF_WALK_MPS,1.65);assert.equal(WOLF_WATCH_TICKS,12);
 for(const [seed,lon] of [['ADVISOR-0126-ALDERWICK',-.9],['ADVISOR-0126-KERRAN',.75]] as const){
 const start={x:11,z:8,elevation:42},end={x:11.012,z:8.006,elevation:42.1},dog:DomesticDog={code:`${seed}/HOME/TEST/DOG`,homeId:'TEST-HOME',ownerId:'TEST-OWNER',lon,facingRad:.7,lane:[{...start,distance:0},{...end,distance:9.7}]},pack:WildWolfPack={code:`${seed}/WILD/TEST/PACK`,territoryId:'TEST-TERRITORY',lon,bearing:.35,distanceM:15.3,members:[0,4,13].map((delay,n)=>({code:`${seed}/WOLF/${n}`,delay,lane:[start,end]}))};
 for(const day of [86,87]){const at=(sec:number)=>tickAtLocalTime(day,sec,lon),actualDay=localDayIndex(at(43200),lon);
 for(const period of ['morning','afternoon'] as const)assert.equal(dogWalkStart(dog,actualDay,period),(period==='morning'?7:15)*3600+digest(`${dog.code}/WALK/${actualDay}/${period}`)%300);
 for(const window of ['dawn','dusk'] as const)assert.equal(wolfPatrolStart(pack,actualDay,window),(window==='dawn'?5:17)*3600+1800+digest(`${pack.code}/PATROL/${actualDay}/${window}`)%180);
 for(let sec=0;sec<86400;sec++){const t=at(sec);assert.deepEqual(dogNativeWalkAt(dog,t),oldDog(dog,t));assert.deepEqual(wildWolfPackAt(pack,t),oldWolf(pack,t));}
 for(const period of ['morning','afternoon'] as const){const begin=dogWalkStart(dog,actualDay,period);for(let sec=begin-1;sec<=begin+40;sec++)for(const f of [.25,.5,.75])assert.deepEqual(dogNativeWalkAt(dog,at(sec),f),oldDog(dog,at(sec),f));}
 }
 }
});
