import test from "node:test";
import assert from "node:assert/strict";
import {chooseResidentPolicy,decodeResidentProvenance,RESIDENT_PROVENANCE_LIMITS,RESIDENT_PROVENANCE_VERSION,type ResidentProvenanceContext,type ResidentProvenancePacket,type ProtectedResident} from "../src/resident-provenance-packet.ts";
const seed="ADVISOR-0126-ALDERWICK",owner=seed+"/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/0",village=owner+"/VILLAGE/4";
const code=(n:number,o=owner)=>o+"/RESIDENT/"+n;
const complete={profiles:true,movement:true,journeys:true,closures:true};
const context:ResidentProvenanceContext={campaignId:"abcd1234",seed,foundation:"v5",epoch:"restore-007",revision:19,jobId:5,viewKey:owner+"|3|4|1|8|true",tick:3600,shard:{index:0,count:1},owners:[owner,village]};
const profile:ProtectedResident={code:code(9),profile:true,advice:"market",movement:"none",acceptedJourney:false,closure:"none"};
const held:ProtectedResident={code:code(22),profile:false,movement:"held",acceptedJourney:false,closure:"held"};
const journey:ProtectedResident={code:code(4,village),profile:false,movement:"none",acceptedJourney:true,closure:"none"};
const packet=():ResidentProvenancePacket=>{const {owners,...binding}=context;return {version:RESIDENT_PROVENANCE_VERSION,binding,owners:[{owner,complete,protected:[profile,held]},{owner:village,complete,protected:[journey]}]};};
function valid(raw:unknown=packet(),expected=context){const decoded=decodeResidentProvenance(raw,expected);assert.ok(decoded.ok,decoded.ok?"":decoded.reason);return decoded;}
function refused(raw:unknown,expected=context){const decoded=decodeResidentProvenance(raw,expected);assert.equal(decoded.ok,false);const p=decoded.classify(owner,code(7));assert.equal(p.kind,"unknown");assert.equal(chooseResidentPolicy(p,"stationary"),"legacy-authority");}
test("complete exact scope permits sparse absence only; home/work/duty stationarity uses no historical route",()=>{
 const d=valid(),p=d.classify(owner,code(30));
 assert.deepEqual(p,{kind:"known-untouched"});
 for(const _activity of ["home","work","guard"])assert.equal(chooseResidentPolicy(p,"stationary"),"direct-stationary-anchor");
 assert.equal(chooseResidentPolicy(d.classify(owner,code(9)),"stationary"),"preserve-protected-main");
 assert.equal(d.classify(village,code(4,village)).kind,"protected");
 assert.equal(d.classify(village,code(4)).kind,"unknown");
 assert.equal(d.classify(owner,code(4,village)).kind,"unknown");
 assert.equal(d.classify(owner,owner+"/RESIDENT/001").kind,"unknown");
});
test("recorded blocked/held, accepted journey, observed-settled and profile advice survive exact classification",()=>{
 const raw=packet(),blocked={...held,code:code(23),movement:"blocked" as const,closure:"affected" as const},settled={...held,code:code(25),movement:"observed-settled" as const,closure:"none" as const};
 const d=valid({...raw,owners:[{...raw.owners[0],protected:[...raw.owners[0].protected,blocked,settled]},raw.owners[1]]});
 for(const r of [profile,held,blocked,settled,journey]){
  const o=r===journey?village:owner,p=d.classify(o,r.code);
  assert.deepEqual(p,{kind:"protected",record:r});
  assert.equal(chooseResidentPolicy(p,"stationary"),"preserve-protected-main");
  assert.equal(chooseResidentPolicy(p,"walking",{player:{eastM:0,northM:0},from:{eastM:10000,northM:0},travelReachM:1}),"preserve-protected-main");
 }
});
test("incomplete any main source denies absence proof while positive protection remains",()=>{
 for(const missing of ["profiles","movement","journeys","closures"] as const){
  const raw=packet(),d=valid({...raw,owners:[{...raw.owners[0],complete:{...complete,[missing]:false}},raw.owners[1]]});
  assert.deepEqual(d.classify(owner,code(88)),{kind:"unknown",reason:"incomplete"});
  assert.equal(d.classify(owner,held.code).kind,"protected");
  assert.equal(d.classify(village,code(88,village)).kind,"known-untouched");
 }
});
test("stale campaign, seed, foundation, restore epoch, revision, job, tick, view, shard or owner scope invalidates packet",()=>{
 const raw=packet();
 for(const [field,value] of [["campaignId","different"],["seed","ADVISOR-0126-KERRAN"],["foundation","v6"],["epoch","restore-008"],["revision",20],["jobId",6],["viewKey","different"],["tick",3601],["shard",{index:0,count:2}]] as const){
  refused({...raw,binding:{...raw.binding,[field]:value}});
  refused(raw,{...context,[field]:value});
 }
 refused({...raw,owners:[raw.owners[0]]});
 refused({...raw,owners:[raw.owners[0],raw.owners[0]]});
 refused(raw,{...context,owners:[owner]});
 refused(raw,{...context,owners:[owner,owner]});
});
test("missing/corrupt/inconsistent fields never silently truncate or manufacture untouched",()=>{
 const raw=packet(),row=raw.owners[0];
 for(const bad of [null,{},[],{...raw,version:"v0"},{...raw,binding:{...raw.binding,tick:NaN}},
  {...raw,owners:[{...row,complete:{profiles:true,movement:true,journeys:true}},raw.owners[1]]},
  {...raw,owners:[{...row,protected:[profile,profile]},raw.owners[1]]},
  {...raw,owners:[{...row,protected:[{...profile,code:journey.code}]},raw.owners[1]]},
  {...raw,owners:[{...row,protected:[{...profile,profile:false}]},raw.owners[1]]},
  {...raw,owners:[{...row,protected:[{...held,movement:"none"}]},raw.owners[1]]},
  {...raw,owners:[{...row,protected:[{...held,movement:"none",closure:"none"}]},raw.owners[1]]},
  {...raw,owners:[{...row,protected:[{...profile,code:owner+"/RESIDENT/01"}]},raw.owners[1]]},
  {...raw,owners:[{...row,protected:[{...profile,extra:"unverified history"}]},raw.owners[1]]}
 ])refused(bad);
});
test("sparse packet exceeds cap as whole refusal; no roster transfer or partial positive loss",()=>{
 const raw=packet(),row=raw.owners[0],protectedRows=Array.from({length:RESIDENT_PROVENANCE_LIMITS.protectedRows+1},(_,i)=>({...profile,code:code(i)}));
 refused({...raw,owners:[{...row,protected:protectedRows},raw.owners[1]]});
 // Byte cap is independent of row cap and fails closed. No arbitrary actor quota.
 const longSeed="A".repeat(96),longOwner=longSeed+"/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/0";
 const expected={...context,seed:longSeed,owners:[longOwner]};
 const {owners,...binding}=expected;
 const many=Array.from({length:400},(_,i)=>({...profile,code:code(i,longOwner)}));
 const d=decodeResidentProvenance({version:RESIDENT_PROVENANCE_VERSION,binding,owners:[{owner:longOwner,complete,protected:many}]},expected);
 assert.equal(d.ok,false);if(!d.ok)assert.equal(d.reason,"byte-budget");
});
test("current walking checks exact 1000m boundary and crossing, defers proven remote, unknown reach fails safe",()=>{
 const p=valid().classify(owner,code(50)),player={eastM:0,northM:0};
 assert.equal(chooseResidentPolicy(p,"walking",{player,from:{eastM:1000,northM:0},travelReachM:0}),"validate-current-walk");
 assert.equal(chooseResidentPolicy(p,"walking",{player,from:{eastM:1000.001,northM:0},travelReachM:0}),"defer-far-current-walk");
 assert.equal(chooseResidentPolicy(p,"walking",{player,from:{eastM:2000,northM:0},travelReachM:1000}),"validate-current-walk");
 assert.equal(chooseResidentPolicy(p,"walking",{player,from:{eastM:2000,northM:0},to:{eastM:-2000,northM:0},detourBoundM:0}),"validate-current-walk");
 assert.equal(chooseResidentPolicy(p,"walking",{player,from:{eastM:10000,northM:0}}),"validate-current-walk");
 assert.equal(chooseResidentPolicy(p,"walking",{player,from:{eastM:10000,northM:0},travelReachM:NaN}),"validate-current-walk");
 assert.equal(chooseResidentPolicy(p,"unknown"),"legacy-authority");
});
test("decoded packet is a detached immutable snapshot; subsequent input mutation cannot unlock absence",()=>{
 const raw=structuredClone(packet()) as any,d=valid(raw);
 raw.owners[0].protected.length=0;raw.owners[0].complete.profiles=false;raw.binding.tick++;
 assert.equal(d.classify(owner,profile.code).kind,"protected");
 assert.equal(d.classify(owner,code(30)).kind,"known-untouched");
 assert.ok(Object.isFrozen(d.packet)&&Object.isFrozen(d.packet.binding)&&Object.isFrozen(d.packet.owners[0].protected[0]));
});
