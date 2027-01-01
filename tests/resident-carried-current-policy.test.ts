import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {workerDefersToCarriedResident,mayMergeCarriedCurrentSchedule} from "../src/resident-untouched-routine.ts";
import {captureMainResidentProvenance,decodeResidentWorkerAuthority,type MainResidentSources} from "../src/resident-main-provenance.ts";
import type {ResidentProvenanceContext,ProtectedResident} from "../src/resident-provenance-packet.ts";
const seed="ADVISOR-0126-ALDERWICK",owner=seed+"/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/0/VILLAGE/0",actor=owner+"/RESIDENT/5";
const context:ResidentProvenanceContext={campaignId:"campaign",seed,foundation:"v5",epoch:"main",revision:1,jobId:6,viewKey:"village",tick:3962,shard:{index:0,count:1},owners:[owner]};
function receipt(movement:Exclude<ProtectedResident["movement"],"none">,closure:ProtectedResident["closure"]){
 const sources:MainResidentSources={profiles:[],movement:[{code:actor,movement,closure,stamp:"actual-cursor"}],
  journeys:[],journeysRestored:true,roadRevision:0,completeOwners:[{owner,profiles:true,movement:true,closures:true,closureEntities:[]}]};
 const capture=captureMainResidentProvenance(context,sources);assert.ok(capture);
 const wire={campaignId:context.campaignId,epoch:context.epoch,revision:context.revision,packet:capture.packet,closures:capture.closures};
 const decoded=decodeResidentWorkerAuthority(structuredClone(wire),context);assert.ok(decoded);
 return decoded.classify(owner,actor);
}
test("actual protected carried, held and blocked receipts surrender worker position; ordinary/profile-only/journey remain distinct",()=>{
 for(const [movement,closure] of [["carried","none"],["held","held"],["blocked","affected"]] as const)
   assert.equal(workerDefersToCarriedResident(receipt(movement,closure)),true,movement);
 assert.equal(workerDefersToCarriedResident({kind:"known-untouched"}),false);
 assert.equal(workerDefersToCarriedResident({kind:"unknown",reason:"incomplete"}),false);
 const record={code:actor,profile:true,advice:"inn",movement:"none",acceptedJourney:false,closure:"none"} as const;
 assert.equal(workerDefersToCarriedResident({kind:"protected",record}),false);
 assert.equal(workerDefersToCarriedResident({kind:"protected",record:{...record,movement:"observed-settled"}}),false);
 assert.equal(workerDefersToCarriedResident({kind:"protected",record:{...record,acceptedJourney:true,movement:"carried"}}),false);
});
test("current observed cursor can converge solely on independently grounded nonwalking current appointment",()=>{
 for(const kind of ["work","sleep","guard","rest","dinner","wake","stroll"])
   assert.equal(mayMergeCarriedCurrentSchedule(true,kind),true,kind);
 assert.equal(mayMergeCarriedCurrentSchedule(true,"commute"),false);
 assert.equal(mayMergeCarriedCurrentSchedule(undefined,"work"),false);
 assert.equal(mayMergeCarriedCurrentSchedule(false,"work"),false);
});
test("real worker evaluator surrenders carried positive before any native/legacy route work; main retains verified local actual projection",()=>{
 const source=readFileSync(new URL("../src/simulation.ts",import.meta.url),"utf8");
 const evaluate=source.slice(source.indexOf("const evaluate=(place:Place,index:number)=>{"),source.indexOf("const visible: Resident[]"));
 const start=evaluate.indexOf("if(workerDefersToCarriedResident(provenance))");
 assert.ok(start>=0);
 assert.ok(evaluate.indexOf("return undefined;",start)<evaluate.indexOf("evaluateVerifiedUntouchedResident("));
 assert.match(evaluate,/phases\.protectedEvaluations=.*\+1/);
 assert.match(evaluate,/phases\.protectedMainMovement=.*\+1/);
 const overlay=source.slice(source.indexOf("  projectResidentView("),source.indexOf("  async tryBeginSelfDirectedSiteVisit("));
 assert.match(overlay,/this\.focusedRoutineWalks\.get\(original\.code\)\?\.projected/);
 assert.match(overlay,/if \(!included\.has\(actual\.code\) && contains\(actual\) && actual\.grounded/);
 assert.match(overlay,/\(actual\.indoors\?carriedIndoor:carried\)\.push\(actual\)/);
 const convergence=source.slice(source.indexOf("  private advanceFocusedRoutine("),source.indexOf("  private projectFocusedRoutine("));
 assert.match(convergence,/mayMergeCarriedCurrentSchedule\(true,context\.activity\.kind\)/);
 assert.match(convergence,/token:VERIFIED_UNTOUCHED/);
 assert.match(convergence,/baseline\?\.grounded && baseline\.indoors === p\.indoors && baseline\.activity === p\.activity/);
 assert.match(convergence,/baseline\.route === p\.route && sourceDistance/);
});
