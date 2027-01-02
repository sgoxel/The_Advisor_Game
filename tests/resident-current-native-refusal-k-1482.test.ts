import test from "node:test";
import assert from "node:assert/strict";

/** Replacement genuine missing-native-door negative after Alderwick's old
 * positive repair. Run serial in a separate process: SEED and campaign epoch
 * are immutable world imports. Kerran /4 is an actually source-rejected home
 * from the exact current #1482 receipt (no fabricated absence or route). */
test("actual Kerran unresolved home refuses a real current commute before closure/route evaluation",async t=>{
  const seed="ADVISOR-0126-KERRAN",epochMs=Date.parse("2026-10-07T08:48:29Z"),index=4;
  const oldSeed=Object.getOwnPropertyDescriptor(globalThis,"__ADVISOR_SEED__"),oldStorage=Object.getOwnPropertyDescriptor(globalThis,"localStorage");
  Object.defineProperty(globalThis,"__ADVISOR_SEED__",{configurable:true,value:seed});
  t.after(()=>{
    if(oldSeed)Object.defineProperty(globalThis,"__ADVISOR_SEED__",oldSeed);else Reflect.deleteProperty(globalThis,"__ADVISOR_SEED__");
    if(oldStorage)Object.defineProperty(globalThis,"localStorage",oldStorage);else Reflect.deleteProperty(globalThis,"localStorage");
  });
  const {createCampaign,CAMPAIGN_STORAGE_KEY}=await import("../src/campaign.ts");
  const campaign=createCampaign(epochMs,seed),storage={getItem:(key:string)=>key===CAMPAIGN_STORAGE_KEY?JSON.stringify(campaign):null};
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:storage});
  const {WORLD_SEED,WORLD_FOUNDATION_VERSION,workerIdentityFromName}=await import("../src/config.ts");
  const {ACTIVE_EPOCH_MS,workerNameForActiveCampaign,tickAtLocalTime,localDayIndex,localWeekday,localSecondOfDay}=await import("../src/clock.ts");
  const {villages}=await import("../src/geography.ts");
  const {dailyPlan,activityAt}=await import("../src/routines.ts");
  const {resolvedSettlementHomeDoorFor}=await import("../src/world.ts");
  const {readLocalResidentExceptionScope}=await import("../src/resident-local-exception-scope.ts");
  const {captureMainResidentProvenance,decodeResidentWorkerAuthority}=await import("../src/resident-main-provenance.ts");
  const {LazySimulation,residentFoundationAt,evaluateVerifiedUntouchedResident}=await import("../src/simulation.ts");
  assert.equal(WORLD_SEED,seed);assert.equal(ACTIVE_EPOCH_MS,epochMs);assert.deepEqual(workerIdentityFromName(workerNameForActiveCampaign()),{seed,epochMs});
  const place=villages[0],lon=place.canonicalPosition.lon;
  assert.equal(place.code,seed+"/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/0/VILLAGE/0");
  const f=residentFoundationAt(place,index);assert.equal(f.code,`${place.code}/RESIDENT/${index}`);
  assert.equal(resolvedSettlementHomeDoorFor(place,index),undefined,"actual source rejected home must still have no native door");
  // Derive one real local day's actual plan under explicit accepted epoch;
  // choose an existing homeward commute with nonempty interval, not a
  // synthetic activity, route or guessed timestamp.
  const noon=tickAtLocalTime(1,12*3600,lon),day=localDayIndex(noon,lon),weekday=localWeekday(noon,lon),plan=dailyPlan({code:f.code,role:f.role,ageGroup:f.ageGroup,guardShift:f.guardShift},f.traits,day,weekday);
  const step=plan.findIndex((a,i)=>i>0&&a.kind==="commute"&&a.anchor==="home"&&plan[i-1].anchor!==a.anchor&&(plan[i+1]?.start??86400)>a.start);
  assert.ok(step>0,"real seeded owner has a current home commute");
  const tick=tickAtLocalTime(1,plan[step].start,lon),second=localSecondOfDay(tick,lon);
  assert.equal(localDayIndex(tick,lon),day);assert.equal(localWeekday(tick,lon),weekday);assert.equal(second,plan[step].start);assert.equal(activityAt(plan,second).index,step);
  const owners=[place.code],scope=readLocalResidentExceptionScope(storage,campaign,WORLD_FOUNDATION_VERSION,owners,false);assert.ok(scope?.every(row=>row.movement&&row.closures));
  const context={campaignId:campaign.id,seed,foundation:WORLD_FOUNDATION_VERSION,epoch:"native-qa-k",revision:1,jobId:1,viewKey:"local-unresolved-owner",tick,shard:{index:0,count:1},owners};
  const capture=captureMainResidentProvenance(context,{profiles:[],movement:[],journeys:[],journeysRestored:true,roadRevision:0,completeOwners:scope.map(row=>({...row,profiles:true}))});assert.ok(capture);
  const policy=decodeResidentWorkerAuthority({campaignId:context.campaignId,epoch:context.epoch,revision:context.revision,packet:capture.packet,closures:capture.closures},context);assert.ok(policy);
  const player={x:place.x,z:place.z},p={candidateLookupMs:0,foundationMs:0,doorMs:0,scheduleMs:0,overnightRiskMs:0,groundingMs:0,evaluated:0,historicalRouteChecks:0,currentRouteChecks:0,
    unavailableNativeDoor:0,unavailableNativeClosure:0,unavailableCurrentSamples:[] as {code:string;reason:import("../src/simulation.ts").CurrentNativeUnavailableReason}[]};
  const provenance=policy.classify(place.code,f.code);assert.equal(provenance.kind,"known-untouched");
  assert.deepEqual(evaluateVerifiedUntouchedResident(place,index,tick,provenance,player,p,()=>assert.fail("actual absent door must not perform closure or route lookup")),{kind:"unavailable",reason:"missing-native-door"});
  assert.equal(p.historicalRouteChecks,0);assert.equal(p.currentRouteChecks,0);assert.equal(p.unavailableNativeDoor,1);assert.equal(p.unavailableNativeClosure,0);assert.deepEqual(p.unavailableCurrentSamples,[{code:f.code,reason:"missing-native-door"}]);
  assert.equal(evaluateVerifiedUntouchedResident(place,index,tick,{kind:"unknown",reason:"incomplete"},player).kind,"legacy-authority");
  assert.equal(evaluateVerifiedUntouchedResident(place,index,tick,{kind:"protected",record:{code:f.code,profile:true,movement:"held",closure:"held",acceptedJourney:false}},player).kind,"protected-main");
  const sim=new LazySimulation();sim.setFocus(place);sim.advance(tick);sim.setLocalResidentAuthority({key:"local-unresolved-owner",tick,player,...policy});
  assert.equal(sim.projectedResidentByCode(f.code),undefined,"no uncertified actor/position");
  sim.stepResidentFocus(tick,{...player,halfHeight:2,aspect:1.5,yaw:0,entryBufferM:18,exitBufferM:24},[f.code]);
  assert.equal(sim.residentFocusAdmissionEvidence.physicalInspections,0);assert.equal(sim.residentFocusWalkCount,0);
  t.diagnostic(JSON.stringify({seed,epochMs,owner:f.code,tick,day,weekday,second,activity:plan[step].task,counts:p,projected:false,physicalInspections:0}));
});
