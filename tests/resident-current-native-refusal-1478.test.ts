import test from "node:test";
import assert from "node:assert/strict";

/** Actual public SG ID10 witness (2027-01-02 01:11 local). Coordinates are
 * observed query evidence, never a runtime allowlist. The original public
 * receipt omitted campaign creation epoch. The first diagnostic established
 * that reconstructing main's estimated fresh campaign epoch gives zero
 * commute candidates at this tick. Actual tile-worker has no localStorage
 * and uses the fixed REAL_EPOCH_MS clock; replay that worker realm, never
 * claim main-campaign parity. The result must reproduce two actual current
 * actors with no resolved door, or fail openly.
 * Run only as an explicit serial native source gate. */
test("actual ordinary local native refusal skips past history and reports missing doorway identity",async t=>{
  const seed="ADVISOR-0126-ALDERWICK",tick=3962,mainSentEpochMs=1798841473426.3;
  const epochEstimateMs=Math.floor(mainSentEpochMs-tick*1000/24);
  const oldSeed=Object.getOwnPropertyDescriptor(globalThis,"__ADVISOR_SEED__"),oldStorage=Object.getOwnPropertyDescriptor(globalThis,"localStorage");
  Object.defineProperty(globalThis,"__ADVISOR_SEED__",{configurable:true,value:seed});
  const {createCampaign,CAMPAIGN_STORAGE_KEY}=await import("../src/campaign.ts");
  const campaign=createCampaign(epochEstimateMs,seed);
  const storage={getItem:(key:string)=>key===CAMPAIGN_STORAGE_KEY?JSON.stringify(campaign):null};
  // Worker realm does not carry browser localStorage. The sparse fixture is
  // supplied explicitly below, NOT as clock storage.
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:undefined});
  t.after(()=>{
    if(oldSeed)Object.defineProperty(globalThis,"__ADVISOR_SEED__",oldSeed);else Reflect.deleteProperty(globalThis,"__ADVISOR_SEED__");
    if(oldStorage)Object.defineProperty(globalThis,"localStorage",oldStorage);else Reflect.deleteProperty(globalThis,"localStorage");
  });
  const {WORLD_SEED,WORLD_FOUNDATION_VERSION}=await import("../src/config.ts");
  const {localDayIndex,localWeekday,localSecondOfDay,ACTIVE_EPOCH_MS,REAL_EPOCH_MS}=await import("../src/clock.ts");
  const {villages}=await import("../src/geography.ts");
  const {dailyPlan,activityAt}=await import("../src/routines.ts");
  const {resolvedSettlementHomeDoorFor}=await import("../src/world.ts");
  const {readLocalResidentExceptionScope}=await import("../src/resident-local-exception-scope.ts");
  const {captureMainResidentProvenance,decodeResidentWorkerAuthority}=await import("../src/resident-main-provenance.ts");
  const {LazySimulation,populationOf,residentFoundationAt,evaluateVerifiedUntouchedResident}=await import("../src/simulation.ts");
  assert.equal(WORLD_SEED,seed);assert.equal(ACTIVE_EPOCH_MS,REAL_EPOCH_MS,"actual worker clock fallback");
  const place=villages[0];
  assert.equal(place.code,seed+"/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/0/VILLAGE/0","actual recorded village owner");
  const x=-48952.123292586046,z=11611.631580568628,radius=6.851425245507681,limit=8,
    viewport={x:-48952.123292586046,z:11611.23866096352,halfWidth:2.311111111111111,halfDepth:1.501110699893027,yaw:-.22};
  const localSecond=localSecondOfDay(tick,place.canonicalPosition.lon),
    day=localDayIndex(tick,place.canonicalPosition.lon),weekday=localWeekday(tick,place.canonicalPosition.lon);
  const missing:{code:string;index:number;activity:string}[]=[],possible:number[]=[];
  // Only this 80-person recorded local village; no unrelated city/world traversal.
  for(let index=0;index<populationOf(place);index++){
    const f=residentFoundationAt(place,index),
      plan=dailyPlan({code:f.code,role:f.role,ageGroup:f.ageGroup,guardShift:f.guardShift},f.traits,day,weekday),
      {index:step,activity}=activityAt(plan,localSecond);
    if(activity.kind!=="commute"||step===0||plan[step-1].anchor===activity.anchor)continue;
    const door=resolvedSettlementHomeDoorFor(place,index);
    if(!door)missing.push({code:f.code,index,activity:activity.task});
    else possible.push(index);
  }
  t.diagnostic(JSON.stringify({seed,owner:place.code,tick,mainEpochEstimateMs:epochEstimateMs,workerEpochMs:ACTIVE_EPOCH_MS,localSecond,missing,possible:possible.length}));
  assert.equal(missing.length,2,"live full local receipt had exactly two unexplained fallback actors; if clock estimate does not reproduce, do not claim cause");
  const phases=()=>({candidateLookupMs:0,foundationMs:0,doorMs:0,scheduleMs:0,overnightRiskMs:0,groundingMs:0,evaluated:0,historicalRouteChecks:0,currentRouteChecks:0,
    unavailableNativeDoor:0,unavailableNativeClosure:0,unavailableCurrentSamples:[] as {code:string;reason:import("../src/simulation.ts").CurrentNativeUnavailableReason}[]});
  const provenance={kind:"known-untouched"} as const;
  for(const m of missing){
    const p=phases();
    assert.deepEqual(evaluateVerifiedUntouchedResident(place,m.index,tick,provenance,viewport,p,
      ()=>assert.fail("missing native door must not perform closure/route lookup")),{kind:"unavailable",reason:"missing-native-door"});
    assert.equal(p.historicalRouteChecks,0);assert.equal(p.currentRouteChecks,0);
    assert.equal(p.unavailableNativeDoor,1);assert.deepEqual(p.unavailableCurrentSamples,[{code:m.code,reason:"missing-native-door"}]);
    assert.equal(evaluateVerifiedUntouchedResident(place,m.index,tick,{kind:"unknown",reason:"incomplete"},viewport).kind,"legacy-authority");
    assert.equal(evaluateVerifiedUntouchedResident(place,m.index,tick,{kind:"protected",record:{code:m.code,profile:true,movement:"held",closure:"held",acceptedJourney:false}},viewport).kind,"protected-main");
  }
  // A real nearby candidate with a known resolved doorway but missing native
  // closure cannot obtain a fake open route or analytic historical placement.
  let closureRefused=false;
  for(const index of possible){
    const p=phases(),result=evaluateVerifiedUntouchedResident(place,index,tick,provenance,viewport,p,()=>undefined);
    if(result.kind!=="unavailable"||result.reason!=="missing-native-closure")continue;
    assert.equal(p.historicalRouteChecks,0);assert.equal(p.currentRouteChecks,0);assert.equal(p.unavailableNativeClosure,1);
    closureRefused=true;break;
  }
  assert.ok(closureRefused,"at least one genuinely local reachable current route requires closure authority");
  const sim=new LazySimulation();sim.setFocus(place);sim.advance(tick);
  const owners=sim.residentProvenanceOwners(x,z,radius,sim.activeCountry);
  assert.ok(owners?.includes(place.code));
  const scope=readLocalResidentExceptionScope(storage,campaign,WORLD_FOUNDATION_VERSION,owners,false);
  assert.ok(scope?.every(row=>row.movement&&row.closures));
  const context={campaignId:campaign.id,seed,foundation:WORLD_FOUNDATION_VERSION,epoch:"native-qa",revision:10,jobId:10,viewKey:"recorded-public-view",tick,shard:{index:0,count:1},owners};
  const capture=captureMainResidentProvenance(context,{profiles:[],movement:[],journeys:[],journeysRestored:true,roadRevision:0,completeOwners:scope.map(row=>({...row,profiles:true}))});
  assert.ok(capture);
  const policy=decodeResidentWorkerAuthority({campaignId:context.campaignId,epoch:context.epoch,revision:context.revision,packet:capture.packet,closures:capture.closures},context);
  assert.ok(policy);
  const p=phases(),residents=sim.focusedResidents(x,z,radius,limit,context.shard,true,p,undefined,()=>{}, {evaluations:160,viewport},policy);
  assert.equal(p.historicalRouteChecks,0);assert.equal(p.legacyEvaluations??0,0);
  assert.ok((p.directStationary??0)>0&&p.currentRouteChecks>0);
  assert.deepEqual(p.unavailableCurrentSamples.filter(row=>row.reason==="missing-native-door").map(row=>row.code).sort(),missing.map(row=>row.code).sort());
  assert.equal(p.unavailableNativeDoor,2);
  assert.equal(new Set(residents.map(r=>r.code)).size,residents.length);
  assert.ok(residents.every(r=>!missing.some(m=>m.code===r.code)),"no uncertified actor object/position");
  sim.setLocalResidentAuthority({key:"recorded-public-view",tick,player:viewport,...policy});
  for(const m of missing)assert.equal(sim.projectedResidentByCode(m.code),undefined);
  sim.stepResidentFocus(tick,{x:viewport.x,z:viewport.z,halfHeight:viewport.halfDepth,aspect:1.5,yaw:viewport.yaw,entryBufferM:18,exitBufferM:24},missing.map(m=>m.code));
  assert.equal(sim.residentFocusAdmissionEvidence.physicalInspections,0);assert.equal(sim.residentFocusWalkCount,0);
  t.diagnostic(JSON.stringify({owners,tick,localSecond,counts:p,returned:residents.length,unique:new Set(residents.map(r=>r.code)).size}));
});
