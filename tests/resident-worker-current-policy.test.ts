import test from "node:test";
import assert from "node:assert/strict";
import {captureMainResidentProvenance,decodeResidentWorkerAuthority,mainResidentPolicyStillCurrent,type MainResidentSources} from "../src/resident-main-provenance.ts";
import {ResidentQueryQueue,type ResidentQuery} from "../src/resident-query.ts";
import {untouchedRoutineDecision,evaluateUntouchedRoutine} from "../src/resident-untouched-routine.ts";
import type {ResidentProvenanceContext} from "../src/resident-provenance-packet.ts";
const seed="ADVISOR-0126-ALDERWICK",owner=seed+"/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/0",
 code=(i:number)=>owner+"/RESIDENT/"+i,edge=owner+"/STREET/road/SEGMENT/0/geometry";
const context:ResidentProvenanceContext={campaignId:"campaign",seed,foundation:"v5",epoch:"main-1",revision:3,jobId:1,viewKey:"local",tick:1000,shard:{index:0,count:1},owners:[owner]};
const sources=():MainResidentSources=>({profiles:[],journeys:[],journeysRestored:true,roadRevision:1,
 movement:[{code:code(1),movement:"carried",closure:"none",stamp:"cursor1"}],
 completeOwners:[{owner,profiles:true,movement:true,closures:true,closureWitness:"hash",closureEntities:[edge]}]});
function fixture(){
 const source=sources(),capture=captureMainResidentProvenance(context,source);assert.ok(capture);
 const wire={campaignId:context.campaignId,epoch:context.epoch,revision:context.revision,packet:capture.packet,closures:capture.closures};
 const decoded=decodeResidentWorkerAuthority(structuredClone(wire),context);assert.ok(decoded);return {source,capture,wire,decoded};
}
test("main→worker sparse scope actual policy: nonmoving skips, current walking only one, remote skips, recorded old path remains protected",()=>{
 const {decoded}=fixture(),plan=[{kind:"sleep",anchor:"home",start:0},{kind:"commute",anchor:"work",start:100},{kind:"guard",anchor:"work",start:200}];
 assert.deepEqual(decoded.closureIds(owner),[edge]);
 let historical=0,current=0,stationary=0,protectedCalls=0;
 const run=(i:number,n:number,reach?:{player:{eastM:number;northM:number};from:{eastM:number;northM:number};travelReachM:number})=>
  evaluateUntouchedRoutine(untouchedRoutineDecision(decoded.classify(owner,code(i)),plan,n,reach),{
   legacy:()=>++historical,protected:()=>++protectedCalls,stationary:()=>++stationary,currentWalk:()=>++current,
  });
 run(2,2); // previous hypothetical morning walk must not displace current duty
 run(2,1,{player:{eastM:0,northM:0},from:{eastM:1001,northM:0},travelReachM:1});
 assert.deepEqual(run(2,1,{player:{eastM:0,northM:0},from:{eastM:1001.01,northM:0},travelReachM:1}),{kind:"deferred"});
 run(1,2); // real recorded overdue walk remains main protected
 assert.deepEqual({historical,current,stationary,protectedCalls},{historical:0,current:1,stationary:1,protectedCalls:1});
});
test("worker refuses stale, foreign or malformed closure identity scope; no geometry from untrusted row",()=>{
 const {wire}=fixture();
 assert.equal(decodeResidentWorkerAuthority(wire,{...context,tick:1001}),null);
 assert.equal(decodeResidentWorkerAuthority({...wire,closures:[{owner:owner+"/VILLAGE/3",entities:[edge]}]},context),null);
 assert.equal(decodeResidentWorkerAuthority({...wire,closures:[{owner,entities:[edge,edge]}]},context),null);
 assert.equal(decodeResidentWorkerAuthority({...wire,closures:[{owner,entities:["foreign"]}]},context),null);
});
test("sampled receipt accepts ordinary protected cursor progress but rejects actual sparse interaction or road changes",()=>{
 const {capture,source}=fixture();
 assert.equal(mainResidentPolicyStillCurrent(capture,context,{...source,movement:[{...source.movement[0],stamp:"cursor2"}]}),true);
 assert.equal(mainResidentPolicyStillCurrent(capture,context,{...source,profiles:[{code:code(2),advice:"market"}]}),false);
 assert.equal(mainResidentPolicyStillCurrent(capture,context,{...source,roadRevision:2}),false);
 assert.equal(mainResidentPolicyStillCurrent(capture,context,{...source,completeOwners:[{...source.completeOwners![0],closureWitness:"new",closureEntities:[]}]}),false);
 assert.equal(mainResidentPolicyStillCurrent(capture,{...context,viewKey:"elsewhere"},source),false);
});
test("stale authority removes local partial readiness without duplicate same-view dispatch; unrelated flight survives",()=>{
 const q=new ResidentQueryQueue(3600),view:ResidentQuery={key:"local",placeCode:owner,x:0,z:0,radius:1,limit:8,tick:1000,actors:true};
 q.offer(view);const first=q.take();assert.ok(first);
 q.offer({...view,tick:1100});assert.equal(q.acceptsPreview(first.id,1100),true);
 assert.equal(q.invalidateAuthority(first.id),true);assert.equal(q.ready,false);assert.equal(q.take(true),undefined);
 q.offer({...view,key:"other",tick:1100});const second=q.take(true);assert.ok(second);
 assert.equal(q.rejectAuthority(first.id),true);assert.equal(q.acceptsPreview(second.id,1100),true);
 assert.equal(q.ready,false);
 q.offer(view);assert.ok(q.take(true)); // only once old worker finished
});
