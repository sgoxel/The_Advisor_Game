import test from "node:test";
import assert from "node:assert/strict";
import {localDayIndex,localSecondOfDay,tickAtLocalTime} from "../src/clock.ts";
import {duckOffset,wildDucksAt,type WildDuckRaft} from "../src/wild-duck-raft.ts";
import {wildFrogIntentAt,type WildFrogChorus} from "../src/wild-frog-chorus.ts";
import {pigeonFlightIntents,type PigeonFlock} from "../src/settlement-pigeons.ts";
import {livingWindowContains,livingWindowPhase} from "../src/living-schedule-window.ts";
const digest=(s:string)=>{let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return h>>>0;};

test("1464 water/ground/air windows preserve full-day identity, jitter and established movement",()=>{
 for(const seed of ["ADVISOR-0126-ALDERWICK","ADVISOR-0126-KERRAN"]){
  const origin={lon:seed.endsWith("KERRAN")?-.6:.33,lat:.42,elevation:13.25},code=seed+"/WITNESS";
  const duck:WildDuckRaft={code,shore:origin,inwardBearing:.73,waterElevation:13.25,firstWetOffsetM:1.6,members:[{code:code+"/DUCK",bankward:origin}]};
  const frog:WildFrogChorus={code,shore:origin,towardWater:.73,members:[{code:code+"/FROG",bank:origin,heights:[0,0,0,0,0,0,0]}]};
  const pigeon:PigeonFlock={code,roost:{placeCode:code,featureCode:code+"/ROOF",origin,widthM:3,depthM:3,yawRad:.4},members:[{code:code+"/PIGEON",across:1,along:-1,rangeM:5,liftM:3}]};
  for(const d of [2,3])for(let s=0;s<86400;s++){
   const tick=tickAtLocalTime(d,s,origin.lon),second=localSecondOfDay(tick,origin.lon),day=localDayIndex(tick,origin.lon);
   const phase=(second+digest(duck.members[0].code+"/"+day+"/SWIM")%25)%120;
   const [fraction,action]=phase<25?[0,"preen"]:phase<49?[(phase-25)/24,"swim"]:phase<76?[1,"dabble"]:phase<100?[1-(phase-76)/24,"swim"]:[0,"preen"];
   const point=duckOffset(duck.members[0].bankward,duck.inwardBearing,duck.firstWetOffsetM+(fraction as number)*6);
   assert.deepEqual(wildDucksAt(duck,tick)[0],{code:duck.members[0].code,action,bearing:duck.inwardBearing+(phase>=76&&phase<100?Math.PI:0),position:{...point,elevation:duck.waterElevation}});
   const f=(second+digest(frog.members[0].code+"/"+day+"/HOP")%17)%90,away=f>=23&&f<56;
   const [fa,ff]=f>=23&&f<29?["hop",(f-23)/6]:f>=29&&f<56?["croak",1]:f>=56&&f<62?["hop",1-(f-56)/6]:["bask",0];
   assert.deepEqual(wildFrogIntentAt(frog,tick)[0],{action:fa,fraction:ff,away,target:away?1:0});
   const elapsed=second%150-(15+digest(pigeon.members[0].code+"/"+day+"/DEPART")%91),airborne=second>=25200&&second<64800&&elapsed>=0&&elapsed<12;
   assert.deepEqual(pigeonFlightIntents(pigeon,tick)[0],{airborne,progress:airborne?elapsed/12:0});
  }
 }
 for(const [t,p] of [[-1,"idle"],[0,"outbound"],[5,"outbound"],[6,"dwell"],[32,"dwell"],[33,"returning"],[38,"returning"],[39,"idle"]] as const)assert.equal(livingWindowPhase(t,6,27),p);
 assert.equal(livingWindowContains(0,0,12),true);assert.equal(livingWindowContains(12,0,12),false);
});
