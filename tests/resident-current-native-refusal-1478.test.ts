import test from "node:test";
import assert from "node:assert/strict";

/** Historical recorded A view at tick3962 had two missing ordinary home
 * doors. #1482 repaired those exact owners; native gate separately verified
 * their emitted paths and door collision. Use an EXPLICIT accepted fixture
 * epoch equal to the old observed worker reference, not a runtime fallback
 * or a claim of original main-campaign parity. Serial native source gate. */
test("actual repaired ordinary local home access preserves current-only policy and closure authority",async t=>{
  const seed="ADVISOR-0126-ALDERWICK",tick=3962,epochMs=Date.parse("2026-10-07T08:48:29Z");
  const oldSeed=Object.getOwnPropertyDescriptor(globalThis,"__ADVISOR_SEED__"),oldStorage=Object.getOwnPropertyDescriptor(globalThis,"localStorage");
  Object.defineProperty(globalThis,"__ADVISOR_SEED__",{configurable:true,value:seed});
  t.after(()=>{
    if(oldSeed)Object.defineProperty(globalThis,"__ADVISOR_SEED__",oldSeed);else Reflect.deleteProperty(globalThis,"__ADVISOR_SEED__");
    if(oldStorage)Object.defineProperty(globalThis,"localStorage",oldStorage);else Reflect.deleteProperty(globalThis,"localStorage");
  });
  const {createCampaign,CAMPAIGN_STORAGE_KEY}=await import("../src/campaign.ts");
  const campaign=createCampaign(epochMs,seed),storage={getItem:(key:string)=>key===CAMPAIGN_STORAGE_KEY?JSON.stringify(campaign):null};
  // Same explicit accepted map/worker epoch; no legacy clock inference.
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:storage});
  const {WORLD_SEED,WORLD_FOUNDATION_VERSION,workerIdentityFromName}=await import("../src/config.ts");
  const {localDayIndex,localWeekday,localSecondOfDay,ACTIVE_EPOCH_MS,workerNameForActiveCampaign}=await import("../src/clock.ts");
  const {villages}=await import("../src/geography.ts");
  const {dailyPlan,activityAt}=await import("../src/routines.ts");
  const {resolvedSettlementHomeDoorFor,effectiveSettlementHomeAnchorFor,featuresFor,tileForPosition,GENERATOR_VERSION}=await import("../src/world.ts");
  const {residenceInteriorSource}=await import("../src/residence-interior-source.ts");
  const {settlementExteriorFor}=await import("../src/settlement-exterior.ts");
  const {historicalOwnerClosures}=await import("../src/route-obstacle-delta.ts");
  const {readLocalResidentExceptionScope}=await import("../src/resident-local-exception-scope.ts");
  const {captureMainResidentProvenance,decodeResidentWorkerAuthority}=await import("../src/resident-main-provenance.ts");
  const {LazySimulation,residentFoundationAt,evaluateVerifiedUntouchedResident}=await import("../src/simulation.ts");
  assert.equal(WORLD_SEED,seed);assert.equal(ACTIVE_EPOCH_MS,epochMs);
  assert.deepEqual(workerIdentityFromName(workerNameForActiveCampaign()),{seed,epochMs});
  const place=villages[0];
  assert.equal(place.code,seed+"/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/0/VILLAGE/0","actual recorded village owner");
  const x=-48952.123292586046,z=11611.631580568628,radius=6.851425245507681,limit=8,
    viewport={x:-48952.123292586046,z:11611.23866096352,halfWidth:2.311111111111111,halfDepth:1.501110699893027,yaw:-.22};
  const localSecond=localSecondOfDay(tick,place.canonicalPosition.lon),day=localDayIndex(tick,place.canonicalPosition.lon),weekday=localWeekday(tick,place.canonicalPosition.lon);
  assert.equal(localSecond,64471,"explicit fixture keeps recorded local time");
  const phases=()=>({candidateLookupMs:0,foundationMs:0,doorMs:0,scheduleMs:0,overnightRiskMs:0,groundingMs:0,evaluated:0,historicalRouteChecks:0,currentRouteChecks:0,
    unavailableNativeDoor:0,unavailableNativeClosure:0,unavailableCurrentSamples:[] as {code:string;reason:import("../src/simulation.ts").CurrentNativeUnavailableReason}[]});
  const sim=new LazySimulation();sim.setFocus(place);sim.advance(tick);
  const owners=sim.residentProvenanceOwners(x,z,radius,sim.activeCountry);assert.ok(owners?.includes(place.code));
  const scope=readLocalResidentExceptionScope(storage,campaign,WORLD_FOUNDATION_VERSION,owners,false);assert.ok(scope?.every(row=>row.movement&&row.closures));
  const context={campaignId:campaign.id,seed,foundation:WORLD_FOUNDATION_VERSION,epoch:"native-qa",revision:10,jobId:10,viewKey:"recorded-reference-view",tick,shard:{index:0,count:1},owners};
  const capture=captureMainResidentProvenance(context,{profiles:[],movement:[],journeys:[],journeysRestored:true,roadRevision:0,completeOwners:scope.map(row=>({...row,profiles:true}))});assert.ok(capture);
  const policy=decodeResidentWorkerAuthority({campaignId:context.campaignId,epoch:context.epoch,revision:context.revision,packet:capture.packet,closures:capture.closures},context);assert.ok(policy);
  const closure=()=>{
    const ids=policy.closureIds(place.code);if(ids===undefined)return;
    const state=historicalOwnerClosures(seed,place.code,ids,owner=>owner===place.code?{owner,streets:settlementExteriorFor(place).streets}:undefined);
    return state?{owner:place.code,state}:undefined;
  };
  assert.equal(closure()?.state.state,"open","complete existing empty owner store establishes open; not a guessed road");
  const repaired=[33,75],positive:{code:string;door:{x:number;z:number};outcome:string}[]=[];let realClosureNegative=0;
  for(const index of repaired){
    const f=residentFoundationAt(place,index),plan=dailyPlan({code:f.code,role:f.role,ageGroup:f.ageGroup,guardShift:f.guardShift},f.traits,day,weekday),{index:step,activity}=activityAt(plan,localSecond);
    assert.ok(step>0&&activity.kind==="commute"&&activity.anchor==="home"&&plan[step-1].anchor!==activity.anchor,"same actual prior missing owner homeward commute");
    const door=resolvedSettlementHomeDoorFor(place,index);assert.ok(door,"formerly missing owner now has actual native door");
    const centre=effectiveSettlementHomeAnchorFor(place,index),tile=tileForPosition(centre.x,centre.z),features=featuresFor(tile).filter(v=>v.kind==="residence"&&v.ownerId===f.code);
    assert.equal(features.length,1);const emitted=features[0];assert.equal(emitted.code,`${seed}/${GENERATOR_VERSION}/F/${place.id}/${f.homeBuilding}`);
    assert.deepEqual({x:emitted.entranceX,z:emitted.entranceZ},door);
    const native= residenceInteriorSource(emitted,tile.size);assert.ok(native);assert.equal(native.ownerId,f.code);assert.ok(sim.residenceCameraAccess(f.code,native).ok);
    const provenance=policy.classify(place.code,f.code);assert.equal(provenance.kind,"known-untouched");
    // Use the actual repaired front door as a local player focus. Genuine
    // remote deferral stays permissible; no fabricated route/arrival.
    const missing=phases(),without=evaluateVerifiedUntouchedResident(place,index,tick,provenance,door,missing,()=>undefined);
    assert.equal(missing.historicalRouteChecks,0);assert.equal(missing.currentRouteChecks,0);assert.equal(missing.unavailableNativeDoor,0);
    if(without.kind==="unavailable"){
      assert.equal(without.reason,"missing-native-closure");assert.equal(missing.unavailableNativeClosure,1);assert.deepEqual(missing.unavailableCurrentSamples,[{code:f.code,reason:"missing-native-closure"}]);realClosureNegative++;
      const actual=phases(),result=evaluateVerifiedUntouchedResident(place,index,tick,provenance,door,actual,closure);
      assert.equal(result.kind,"resolved");assert.equal(actual.historicalRouteChecks,0);assert.equal(actual.currentRouteChecks,1);assert.equal(actual.unavailableNativeDoor,0);assert.equal(actual.unavailableNativeClosure,0);
      if(result.kind!=="resolved")throw Error("current result must own the native route decision");
      assert.equal(result.resident.code,f.code);assert.equal(result.resident.homeBuilding,f.homeBuilding);assert.equal(result.resident.homeEntrance,f.homeEntrance);
      // A genuinely blocked current route is truthful; no forced arrival.
      positive.push({code:f.code,door,outcome:result.resident.activity+":"+result.resident.route});
    }else{assert.equal(without.kind,"deferred");positive.push({code:f.code,door,outcome:"remote current walk deferred"});}
    assert.equal(evaluateVerifiedUntouchedResident(place,index,tick,{kind:"unknown",reason:"incomplete"},viewport).kind,"legacy-authority");
    assert.equal(evaluateVerifiedUntouchedResident(place,index,tick,{kind:"protected",record:{code:f.code,profile:true,movement:"held",closure:"held",acceptedJourney:false}},viewport).kind,"protected-main");
  }
  assert.ok(realClosureNegative>0,"at least one actual repaired local current walk requires native closure authority");
  const p=phases(),residents=sim.focusedResidents(x,z,radius,limit,context.shard,true,p,undefined,()=>{}, {evaluations:160,viewport},policy);
  assert.equal(p.historicalRouteChecks,0);assert.equal(p.legacyEvaluations??0,0);assert.ok((p.directStationary??0)>0&&p.currentRouteChecks>0);
  assert.equal(p.unavailableNativeDoor,0);assert.ok(!p.unavailableCurrentSamples.some(row=>row.reason==="missing-native-door"));
  assert.equal(new Set(residents.map(r=>r.code)).size,residents.length);assert.ok(residents.length>0&&residents.length<=limit);
  sim.setLocalResidentAuthority({key:"recorded-reference-view",tick,player:viewport,...policy});
  // Current focus projection may legitimately defer/block an actor outside
  // this exact view. A returned actor must preserve original house identity.
  for(const index of repaired){const f=residentFoundationAt(place,index),current=sim.projectedResidentByCode(f.code);if(current){assert.equal(current.code,f.code);assert.equal(current.homeBuilding,f.homeBuilding);}}
  t.diagnostic(JSON.stringify({seed,epochMs,tick,localSecond,positive,realClosureNegative,owners,counts:p,returned:residents.length,unique:new Set(residents.map(r=>r.code)).size}));
});
