import test from "node:test";
import assert from "node:assert/strict";
import {WORLD_SEED} from "../src/config.ts";
import {villages} from "../src/geography.ts";
import {tickAtLocalTime} from "../src/clock.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT} from "../src/planet.ts";
import {createMemoryCharacterStore,neutralState,saveCharacter,setCharacterStore,setEveningPlan} from "../src/character-state.ts";
import {LazySimulation,residentAt,scheduledResidentAt,isHomeIndoorArrivalReceipt,type ResidentEvaluationPhases} from "../src/simulation.ts";
const phases=():ResidentEvaluationPhases=>({candidateLookupMs:0,foundationMs:0,doorMs:0,scheduleMs:0,overnightRiskMs:0,groundingMs:0,evaluated:0,historicalRouteChecks:0});
test("1458 settled guard: four schedule anchors, repeat without historical checks, home proof on request only",{skip:WORLD_SEED!=="ADVISOR-0126-ALDERWICK"},()=>{
 const place=villages.find(p=>p.code===WORLD_SEED+"/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/0/VILLAGE/0");assert(place);
 const index=9,code=place.code+"/RESIDENT/9",local=(hour:number)=>tickAtLocalTime(86,hour*3600,place.canonicalPosition.lon);
 const sim=new LazySimulation();
 for(const [hour,activity,inHome] of [[3,"guard",false],[9,"sleep",true],[15,"sleep",true],[21,"guard",false]] as const){
  const tick=local(hour),p=phases(),a=scheduledResidentAt(place,index,tick,p);
  assert.equal(a.code,code);assert.equal(a.activity,activity);assert.equal(a.indoors,inHome);assert.equal(a.grounded,true);const repeat=phases(),again=scheduledResidentAt(place,index,tick,repeat);
  assert.deepEqual(again,a);assert.equal(repeat.historicalRouteChecks,0,"verified settled anchor reused");
  assert.equal(a.homeIndoorTiming?.arrivedTick,undefined,"scheduled anchor must not invent actual arrival");
  const b=residentAt(place,index,tick);
  assert.deepEqual([a.x,a.z,a.route,a.activity,a.indoors,a.grounded],[b.x,b.z,b.route,b.activity,b.indoors,b.grounded]);
  sim.tick=tick;const current=sim.projectedResidentByCode(code);assert.equal(current?.x,a.x);assert.equal(current?.z,a.z);assert.equal(current?.activity,a.activity);
 }
 sim.tick=local(9); const current=sim.projectedResidentByCode(code);assert.equal(current?.homeIndoorTiming?.arrivedTick,undefined);
 const proof=sim.homeIndoorArrivalByCode(code);assert(proof&&isHomeIndoorArrivalReceipt(proof));assert(Number.isFinite(proof.resident.homeIndoorTiming?.arrivedTick));
 assert.equal(proof.resident.code,code);assert.equal(proof.resident.indoors,true);assert.equal(proof.resident.x,current?.x);
 sim.tick=local(21);assert.equal(sim.homeIndoorArrivalByCode(code),undefined);
 const focus=new LazySimulation(),stationary=scheduledResidentAt(place,index,local(9));
 focus.stepResidentFocus(local(9),{x:stationary.x,z:stationary.z,yaw:0,halfHeight:0.0001,aspect:1.5,entryBufferM:18,exitBufferM:24},[code]);
 assert.equal(focus.residentFocusWalkCount,0,"a stationary anchor cannot create a historical walk");
 const first=focus.residentFocusAdmissionEvidence;
 assert.equal(first.physicalInspections,1,"first stationary check must be actual route inspection");
 for(let i=1;i<=16;i++)focus.stepResidentFocus(local(9)+i*24,{x:stationary.x,z:stationary.z,yaw:i*.1,halfHeight:0.0001,aspect:1.5,entryBufferM:18,exitBufferM:24},[code]);
 assert.equal(focus.residentFocusAdmissionEvidence.physicalInspections,1,"no historical obstacle checks on repeated unchanged stationary focus");
 assert.equal(focus.residentFocusAdmissionEvidence.settledReuseSkips,16);
 assert.equal(focus.residentFocusWalkCount,0);
 // Actual changed accepted advice invalidates this actor's proof even if the
 // current visible activity happens not to change. Other actors aren't touched.
 setCharacterStore(createMemoryCharacterStore());
 try{
  saveCharacter(setEveningPlan(neutralState(code,86),"market",86));
  const adviceTick=local(9)+17*24;
  focus.stepResidentFocus(adviceTick,{x:stationary.x,z:stationary.z,yaw:0,halfHeight:0.0001,aspect:1.5,entryBufferM:18,exitBufferM:24},[code]);
  assert.equal(focus.residentFocusAdmissionEvidence.physicalInspections,2);
  assert.equal(focus.residentFocusAdmissionEvidence.settledReuseSkips,16);
 }finally{setCharacterStore(undefined);}
 // A new schedule step expires the proof. A fresh independent simulation agrees.
 const later=local(21), fresh=new LazySimulation(), target=residentAt(place,index,later);
 const view={x:target.x,z:target.z,yaw:0,halfHeight:0.0001,aspect:1.5,entryBufferM:18,exitBufferM:24};
 focus.stepResidentFocus(later,view,[code]);fresh.stepResidentFocus(later,view,[code]);
 assert.equal(focus.residentFocusAdmissionEvidence.physicalInspections-2,fresh.residentFocusAdmissionEvidence.physicalInspections);
 assert.equal(focus.residentFocusWalkCount,fresh.residentFocusWalkCount);
 const p=phases(),walk=scheduledResidentAt(place,index,local(6+5/60),p),physical=residentAt(place,index,local(6+5/60));
 assert(p.historicalRouteChecks!>0,"current commute still uses existing physical route path until active-leg migration");
 assert.deepEqual([walk.x,walk.z,walk.task,walk.route,walk.indoors],[physical.x,physical.z,physical.task,physical.route,physical.indoors]);
 const camera=(x:number,z:number)=>({x,z,yaw:0,halfHeight:20/CANONICAL_METRES_PER_SOURCE_UNIT,aspect:1.5,entryBufferM:18,exitBufferM:24});
 const initial=new LazySimulation();initial.stepResidentFocus(local(3),camera(stationary.x,stationary.z),[code]);
 assert.deepEqual(initial.residentFocusAdmissionEvidence,{noDepartureSkips:1,outOfReachSkips:0,physicalInspections:0,settledReuseSkips:0});
 // The nominal 06:05 guard interval is not necessarily a physical walk: a short
 // route can already be finished. Use an actual independently returned leg.
 let active:{tick:number;resident:ReturnType<typeof residentAt>}|undefined;
 for(let seconds=0;seconds<=300;seconds+=15){const tick=local(6+seconds/3600);let hasLeg=false;const resident=residentAt(place,index,tick,undefined,()=>{hasLeg=true;});if(hasLeg&&resident.activity==="commute"){active={tick,resident};break;}}
 assert(active,"exact guard must have an actual walking leg near shift departure");
 const far=new LazySimulation();far.stepResidentFocus(active.tick,camera(active.resident.x,active.resident.z+100000/CANONICAL_METRES_PER_SOURCE_UNIT),[code]);
 assert.deepEqual(far.residentFocusAdmissionEvidence,{noDepartureSkips:0,outOfReachSkips:1,physicalInspections:0,settledReuseSkips:0});assert.equal(far.residentFocusWalkCount,0);
 const near=new LazySimulation();near.stepResidentFocus(active.tick,camera(active.resident.x,active.resident.z),[code]);
 assert.deepEqual(near.residentFocusAdmissionEvidence,{noDepartureSkips:0,outOfReachSkips:0,physicalInspections:1,settledReuseSkips:0});assert.equal(near.residentFocusWalkCount,1);
});

test("1458 nominal stroll cannot displace an actual overdue local commute before focus admission",{skip:WORLD_SEED!=="ADVISOR-0126-ALDERWICK"},()=>{
 const place=villages[0],index=25,code=place.code+"/RESIDENT/25",tick=tickAtLocalTime(86,15*3600,place.canonicalPosition.lon);
 const physical=residentAt(place,index,tick),p=phases(),view=scheduledResidentAt(place,index,tick,p);
 assert.equal(physical.activity,"commute");assert.ok(physical.travelProgress!==undefined&&physical.travelProgress<1);
 assert.deepEqual([view.x,view.z,view.route,view.activity,view.travelProgress],[physical.x,physical.z,physical.route,physical.activity,physical.travelProgress]);
 assert.ok(p.historicalRouteChecks!>0,"actual active walk must be inspected, not cached as a nominal destination");
 const sim=new LazySimulation();sim.tick=tick;const projected=sim.projectedResidentByCode(code);
 assert.deepEqual([projected?.x,projected?.z,projected?.activity],[physical.x,physical.z,physical.activity]);
 const settledTick=tick+96,settled=scheduledResidentAt(place,index,settledTick),again=phases(),repeat=scheduledResidentAt(place,index,settledTick,again);
 assert.equal(settled.activity,"stroll");assert.deepEqual(repeat,settled);assert.equal(again.historicalRouteChecks,0);
 const rewound=scheduledResidentAt(place,index,tick);assert.equal(rewound.activity,"commute");assert.equal(rewound.x,physical.x);
});
