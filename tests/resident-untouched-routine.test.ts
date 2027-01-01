import test from "node:test";
import assert from "node:assert/strict";
import {untouchedRoutineDecision,currentUntouchedWalkReach,evaluateUntouchedRoutine} from "../src/resident-untouched-routine.ts";
import {captureMainResidentProvenance,mainResidentProvenanceStillCurrent} from "../src/resident-main-provenance.ts";
import {decodeResidentProvenance,type ResidentProvenance,type ResidentProvenanceContext} from "../src/resident-provenance-packet.ts";
import {readLocalResidentExceptionScope} from "../src/resident-local-exception-scope.ts";
import {focusCheckpointStore} from "../src/resident-focus-storage.ts";
import {roadClosureOwnerStorageKey} from "../src/route-obstacle-delta.ts";
import {roadFocusJournalKey} from "../src/road-focus-transaction.ts";
import {createCampaign} from "../src/campaign.ts";
import {setCharacterScopeResolver,restoreResidentProfileExceptionScope,residentProfileExceptionScope,invalidateResidentProfileExceptionScope,neutralState,saveCharacter,storageKeyFor} from "../src/character-state.ts";
const seed="ADVISOR-0126-ALDERWICK",owner=seed+"/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/0",other=owner+"/VILLAGE/4",code=(i:number,o=owner)=>o+"/RESIDENT/"+i;
const untouched:ResidentProvenance={kind:"known-untouched"},unknown:ResidentProvenance={kind:"unknown",reason:"incomplete"},
 recorded:ResidentProvenance={kind:"protected",record:{code:code(2),profile:true,movement:"held",closure:"held",acceptedJourney:true}};
const plan=[{kind:"sleep",anchor:"home",start:0},{kind:"commute",anchor:"work",start:100},{kind:"guard",anchor:"work",start:200},{kind:"commute",anchor:"home",start:300},{kind:"rest",anchor:"home",start:500},{kind:"commute",anchor:"home",start:600}];
test("current home/work/duty ignores earlier nominal journeys only when untouched",()=>{
 for(const index of [0,2,4])assert.equal(untouchedRoutineDecision(untouched,plan,index),"stationary");
 assert.equal(untouchedRoutineDecision(untouched,[...plan,{kind:"work",anchor:"work",start:800}],6),"stationary");
 assert.equal(untouchedRoutineDecision(untouched,plan,5),"stationary-commute-same-anchor");
 assert.equal(untouchedRoutineDecision(recorded,plan,2),"protected-main");
 assert.equal(untouchedRoutineDecision(unknown,plan,2),"legacy-authority");
});
test("only one current leg and 1000m reach; prior routes never in envelope",()=>{
 const reach=currentUntouchedWalkReach(plan,3,86400,2,10);
 assert.equal(reach,420);
 const player={eastM:0,northM:0};
 assert.equal(untouchedRoutineDecision(untouched,plan,3,{player,from:{eastM:1420,northM:0},travelReachM:reach}),"current-walk");
 assert.equal(untouchedRoutineDecision(untouched,plan,3,{player,from:{eastM:1420.01,northM:0},travelReachM:reach}),"deferred-walk");
 assert.equal(untouchedRoutineDecision(untouched,plan,3,{player,from:{eastM:9000,northM:0}}),"current-walk");
 assert.equal(currentUntouchedWalkReach(plan,2,86400,2),undefined);
 let calls={legacy:0,protected:0,stationary:0,currentWalk:0};
 const handlers={legacy:()=>++calls.legacy,protected:()=>++calls.protected,stationary:()=>++calls.stationary,currentWalk:()=>++calls.currentWalk};
 for(const d of ["stationary","stationary-commute-same-anchor","deferred-walk","current-walk","protected-main","legacy-authority"] as const)evaluateUntouchedRoutine(d,handlers);
 assert.deepEqual(calls,{legacy:1,protected:1,stationary:2,currentWalk:1});
});
function store(){const map=new Map<string,string>();return {get length(){return map.size;},key(i:number){return [...map.keys()][i]??null;},getItem(k:string){return map.get(k)??null;},setItem(k:string,v:string){map.set(k,v);},removeItem(k:string){map.delete(k);},clear(){map.clear();}};}
test("valid sparse store absence means untouched; unrestored legacy focus quarantines only its owner",()=>{
 const storage=store(),campaign=createCampaign(1,seed),owners=[owner,other];
 const empty=readLocalResidentExceptionScope(storage,campaign,"v5",owners,false);assert.ok(empty);
 assert.deepEqual(empty.map(({movement,closures})=>[movement,closures]),[[true,true],[true,true]]);
 const checkpoint=focusCheckpointStore(storage,campaign,"v5");assert.equal(checkpoint.load().kind,"empty");
 assert.equal(checkpoint.save({campaignId:campaign.id,seed,foundation:"v5",tick:10,walks:[{code:code(7)}]}),"saved");
 const old=readLocalResidentExceptionScope(storage,campaign,"v5",owners,false);assert.ok(old);
 assert.deepEqual(old.map(({movement,closures})=>[movement,closures]),[[false,false],[true,true]]);
 const restored=readLocalResidentExceptionScope(storage,campaign,"v5",owners,true);assert.ok(restored);
 assert.deepEqual(restored.map(({movement,closures})=>[movement,closures]),[[true,true],[true,true]]);
 storage.setItem(roadClosureOwnerStorageKey(campaign.id,seed,other)!,"corrupt");
 const corrupt=readLocalResidentExceptionScope(storage,campaign,"v5",owners,true);assert.ok(corrupt);
 assert.equal(corrupt[0].closures,true);assert.equal(corrupt[1].closures,false);
 storage.setItem(roadFocusJournalKey(campaign,"v5"),"pending");
 assert.equal(readLocalResidentExceptionScope(storage,campaign,"v5",owners,true),null);
});
test("existing campaign profiles restore once, local missing keys untouched, corrupt owner isolated and session write protected",()=>{
 const previous=Object.getOwnPropertyDescriptor(globalThis,"localStorage"),storage=store(),scope="test-campaign/";
 Object.defineProperty(globalThis,"localStorage",{value:storage,configurable:true});
 try{
  setCharacterScopeResolver(()=>scope);
  storage.setItem(storageKeyFor(code(5)),JSON.stringify(neutralState(code(5))));
  storage.setItem(storageKeyFor(code(8,other)),"{bad");
  assert.equal(restoreResidentProfileExceptionScope(scope,1024),true);
  const first=residentProfileExceptionScope(scope,new Set([owner,other]),1024);assert.ok(first);
  assert.deepEqual(first.completeOwners,[owner]);assert.deepEqual(first.profiles,[{code:code(5)}]);
  saveCharacter({...neutralState(code(6)),evening:{destination:"market",day:1}});
  const next=residentProfileExceptionScope(scope,new Set([owner]),1024);assert.ok(next);
  assert.deepEqual(next.profiles,[{code:code(5)},{code:code(6),advice:"market"}]);
  invalidateResidentProfileExceptionScope();assert.equal(residentProfileExceptionScope(scope,new Set([owner]),1024),null);
 }finally{setCharacterScopeResolver(undefined);if(previous)Object.defineProperty(globalThis,"localStorage",previous);else delete (globalThis as any).localStorage;}
});
test("complete existing exception stores classify ordinary missing local records as untouched; held actor and corrupt other owner protected",()=>{
 const c:ResidentProvenanceContext={campaignId:"id",seed,foundation:"v5",epoch:"r1",revision:1,jobId:9,viewKey:"local",tick:20,shard:{index:0,count:1},owners:[owner,other]};
 const source={profiles:[],journeys:[],journeysRestored:true,roadRevision:0,movement:[{code:code(2),movement:"held" as const,closure:"held" as const,stamp:"held route already recorded"}],completeOwners:[
  {owner,profiles:true,movement:true,closures:true,closureWitness:"open"},{owner:other,profiles:true,movement:false,closures:false,closureWitness:"invalid"}
 ]};
 const capture=captureMainResidentProvenance(c,source);assert.ok(capture);
 const d=decodeResidentProvenance(capture.packet,c);assert.ok(d.ok);
 assert.equal(d.classify(owner,code(1)).kind,"known-untouched");
 assert.equal(d.classify(owner,code(2)).kind,"protected");
 assert.equal(d.classify(other,code(1,other)).kind,"unknown");
 assert.equal(mainResidentProvenanceStillCurrent(capture,c,{...source,completeOwners:[{...source.completeOwners[0],closureWitness:"new"},source.completeOwners[1]]}),false);
});
