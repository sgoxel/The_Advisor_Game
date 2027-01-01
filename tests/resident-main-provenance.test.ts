import test from "node:test";
import assert from "node:assert/strict";
import {captureMainResidentProvenance,mainResidentProvenanceStillCurrent,MAIN_SPARSE_READ_LIMIT,type MainResidentSources} from "../src/resident-main-provenance.ts";
import {chooseResidentPolicy,decodeResidentProvenance,type ResidentProvenanceContext} from "../src/resident-provenance-packet.ts";
const seed="ADVISOR-0126-ALDERWICK",owner=seed+"/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/0",code=(i:number)=>owner+"/RESIDENT/"+i;
const context:ResidentProvenanceContext={campaignId:"campaign",seed,foundation:"v5",epoch:"restore-1",revision:4,jobId:7,viewKey:"local-3",tick:17,shard:{index:0,count:1},owners:[owner]};
const sources=():MainResidentSources=>({profiles:[{code:code(1),advice:"home"}],movement:[
 {code:code(1),movement:"held",closure:"held",stamp:"actual held route cursor"},
 {code:code(2),movement:"observed-settled",closure:"none",stamp:"current settled proof"}
],journeys:[{code:code(1),decidedTick:4},{code:code(3),decidedTick:5,homeReturnTick:16}],journeysRestored:true,roadRevision:2});
function get(s=sources(),c=context){const result=captureMainResidentProvenance(c,s);assert.ok(result);return result;}
test("merge actual independent positive records in one canonical per-actor row; cold absence remains unknown",()=>{
 const captured=get(),d=decodeResidentProvenance(captured.packet,context);assert.ok(d.ok);
 assert.deepEqual(d.classify(owner,code(1)),{kind:"protected",record:{code:code(1),profile:true,advice:"home",movement:"held",closure:"held",acceptedJourney:true}});
 assert.equal(d.classify(owner,code(2)).kind,"protected");assert.equal(d.classify(owner,code(3)).kind,"protected");
 assert.deepEqual(d.classify(owner,code(9)),{kind:"unknown",reason:"incomplete"});
 assert.deepEqual(captured.packet.owners[0].complete,{profiles:false,movement:false,journeys:true,closures:false});
 assert.equal(chooseResidentPolicy(d.classify(owner,code(1)),"stationary"),"preserve-protected-main");
 assert.equal(chooseResidentPolicy(d.classify(owner,code(9)),"stationary"),"legacy-authority");
 assert.ok(!JSON.stringify(captured.packet).includes("actual held route cursor"));
});
test("no verified restore means no affirmative journey completeness, even with positive current accepted trip",()=>{
 const captured=get({...sources(),journeysRestored:false}),d=decodeResidentProvenance(captured.packet,context);
 assert.ok(d.ok);assert.equal(captured.packet.owners[0].complete.journeys,false);
 assert.equal(d.classify(owner,code(3)).kind,"protected");
 assert.equal(d.classify(owner,code(99)).kind,"unknown");
});
test("accept only exact current binding and unchanged main-only local witness",()=>{
 const captured=get();assert.ok(mainResidentProvenanceStillCurrent(captured,context,sources()));
 for(const change of [{tick:18},{revision:5},{jobId:8},{epoch:"restore-2"},{campaignId:"other"},{viewKey:"new"},{shard:{index:1,count:2}}])
  assert.equal(mainResidentProvenanceStillCurrent(captured,{...context,...change},sources()),false);
 for(const source of [
  {...sources(),roadRevision:3},
  {...sources(),journeysRestored:false},
  {...sources(),movement:[{...sources().movement[0],stamp:"new held cursor"},sources().movement[1]]},
  {...sources(),profiles:[{code:code(1),advice:"market" as const}]},
  {...sources(),journeys:[{code:code(1),decidedTick:4,homeReturnTick:16},sources().journeys[1]]}
 ])assert.equal(mainResidentProvenanceStillCurrent(captured,context,source),false);
 const ordered=sources();assert.ok(mainResidentProvenanceStillCurrent(captured,context,{...ordered,movement:[...ordered.movement].reverse(),journeys:[...ordered.journeys].reverse()}));
 assert.equal(mainResidentProvenanceStillCurrent(captured,context,null),false);
});
test("malformed or overflow sources refuse whole capture without invented absence",()=>{
 assert.equal(captureMainResidentProvenance(context,null),null);
 for(const s of [
  {...sources(),roadRevision:NaN},
  {...sources(),profiles:[{code:code(1)},{code:code(1)}]},
  {...sources(),profiles:[{code:seed+"/foreign/RESIDENT/0"}]},
  {...sources(),journeys:[{code:code(1),decidedTick:18}]},
  {...sources(),movement:[{...sources().movement[0],stamp:""}]},
  {...sources(),profiles:Array.from({length:MAIN_SPARSE_READ_LIMIT+1},(_,i)=>({code:code(i)}))}
 ])assert.equal(captureMainResidentProvenance(context,s),null);
});
