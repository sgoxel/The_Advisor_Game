import test from 'node:test';
import assert from 'node:assert/strict';
import {localSecondOfDay,tickAtLocalTime} from '../src/clock.ts';
import {rabbitForageIntentAt,type RabbitForageRoute} from '../src/rabbit-forage-state.ts';
import {rabbitActionAt,type Rabbit} from '../src/rabbit-warren.ts';
import {gazelleForageIntentAt,type Gazelle} from '../src/gazelle-herd.ts';
function digest(value:string){let h=2166136261;for(let i=0;i<value.length;i++)h=Math.imul(h^value.charCodeAt(i),16777619);return h>>>0;}
function oldRabbit(rabbit:Rabbit,route:RabbitForageRoute,tick:number){
 if(rabbitActionAt(rabbit,tick)!=='forage')return {portion:0,target:0,phase:'home'};
 const second=localSecondOfDay(tick,rabbit.position.lon)+digest(rabbit.code)%601-300,from=second<8*3600?5*3600:16*3600,until=second<8*3600?8*3600:20*3600,out=second-from,remaining=until-second;
 const phase=out<route.duration?'outbound':remaining<=route.duration?'inbound':'feeding';return {portion:Math.min(out,remaining,route.duration)/route.duration,target:phase==='inbound'?0:1,phase};
}
function oldGazelle(member:Gazelle,tick:number){
 const second=localSecondOfDay(tick,member.position.lon),stagger=digest(`${member.code}/GRAZE`)%420,start=second<9*3600?5*3600:16*3600,end=start+4*3600,active=second>=start&&second<end;
 const atBase={portion:0,destination:0,onLane:false,yaw:member.yaw,action:active&&(second+stagger)%420<300?'graze':'rest'},route=member.forageWalk,elapsed=second-start-stagger;
 if(!route||!active||elapsed<0)return atBase;const phase=elapsed%420;if(second-phase+304>end||phase>=304)return atBase;
 const outbound=phase<4,inbound=phase>=300;return {portion:outbound?phase/4:inbound?(304-phase)/4:1,destination:inbound?0:1,onLane:true,yaw:inbound?(route.yaw+180)%360:route.yaw,action:outbound||inbound?'walk':'graze'};
}
test('rabbit and gazelle use a common phase rule without changing full local-day seeded intent, boundary or custom-duration behavior',()=>{
 for(const [seed,lon] of [['ADVISOR-0126-ALDERWICK',-.9],['ADVISOR-0126-KERRAN',.75]] as const){
 const position={lon,lat:.1,elevation:42},rabbit:Rabbit={code:`${seed}/RABBIT/TEST`,position},route:RabbitForageRoute={knots:Array.from({length:31},()=>position),east:7.5,north:0,yaw:30,duration:240},member:Gazelle={code:`${seed}/GAZELLE/TEST`,position,yaw:87,forageWalk:{east:1,north:0,yaw:30,heights:[42,42,42,42,42,42,42],maxGrade:0}};
 for(const day of [86,87])for(let second=0;second<86400;second++){const tick=tickAtLocalTime(day,second,lon);assert.deepEqual(rabbitForageIntentAt(rabbit,route,tick),oldRabbit(rabbit,route,tick));assert.deepEqual(gazelleForageIntentAt(member,tick),oldGazelle(member,tick));if(second%157===0){assert.deepEqual(rabbitForageIntentAt(rabbit,{...route,duration:6.125},tick),oldRabbit(rabbit,{...route,duration:6.125},tick));const noLane={...member,forageWalk:undefined};assert.deepEqual(gazelleForageIntentAt(noLane,tick),oldGazelle(noLane,tick));}}
 }
});
