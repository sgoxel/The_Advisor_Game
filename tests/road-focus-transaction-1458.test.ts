import test from "node:test";
import assert from "node:assert/strict";
import {createCampaign} from "../src/campaign.ts";
import {WORLD_SEED,WORLD_FOUNDATION_VERSION} from "../src/config.ts";
import {createRouteObstacleEvents,roadClosureOwnerStorageKey} from "../src/route-obstacle-delta.ts";
import {LivingActiveRouteDependencies} from "../src/living-route-admission.ts";
import {focusCheckpointStore,residentFocusStorageKey} from "../src/resident-focus-storage.ts";
import {createRoadFocusTransaction,roadFocusJournalKey} from "../src/road-focus-transaction.ts";
const campaign=createCampaign(1791362909000,WORLD_SEED),foundation=WORLD_FOUNDATION_VERSION,
 owner=WORLD_SEED+"/test-owner",selection={owner,streetId:"road",segment:0},
 focusKey=residentFocusStorageKey(campaign,foundation),journalKey=roadFocusJournalKey(campaign,foundation),
 ownerKey=roadClosureOwnerStorageKey(campaign.id,campaign.seed,owner)!;
const resolve=(id:string)=>id===owner?{owner,streets:[{id:"road",points:[{x:1,z:1},{x:2,z:1}]}]}:undefined;
function harness(){
 const rows=new Map<string,string>(),writes:string[]=[],reads:string[]=[];let drop="";
 const storage={getItem(k:string){reads.push(k);return rows.get(k)??null;},setItem(k:string,v:string){writes.push(k);if(k!==drop)rows.set(k,v);},removeItem(k:string){writes.push(k);if(k!==drop)rows.delete(k);}};
 const tx=createRoadFocusTransaction(storage,campaign,foundation);
 const events=createRouteObstacleEvents(campaign.id,campaign.seed,tx.port,resolve,new LivingActiveRouteDependencies());
 const store=focusCheckpointStore(tx.port,campaign,foundation);assert.equal(store.load().kind,"empty");
 const receipt=(tick:number)=>({campaignId:campaign.id,seed:campaign.seed,foundation,tick,walks:[{code:"controlled",cursor:0}]});
 assert.equal(store.save(receipt(1)),"saved");writes.length=0;reads.length=0;
 return {rows,writes,reads,storage,tx,events,store,receipt,drop:(key:string)=>{drop=key;}};
}
test("before journal durability no accepted keys change; refusal is terminal until fresh recovery",()=>{
 const h=harness(),before=h.rows.get(focusKey);
 assert.ok(h.tx.begin(owner));assert.equal(h.events.set(selection,true,true).status,"saved");
 assert.equal(h.store.save(h.receipt(2)),"saved");assert.deepEqual(h.writes,[]);
 h.drop(journalKey);assert.equal(h.tx.commit(),"refused");
 assert.equal(h.rows.get(focusKey),before);assert.ok(!h.rows.has(ownerKey)&&!h.rows.has(journalKey));assert.equal(h.tx.begin(owner),false);
});
test("durable journal can roll forward owner write failure and remove exactly its own marker",()=>{
 const h=harness(),before=h.rows.get(focusKey);
 assert.ok(h.tx.begin(owner));assert.equal(h.events.set(selection,true,true).status,"saved");assert.equal(h.store.save(h.receipt(2)),"saved");
 h.drop(ownerKey);assert.equal(h.tx.commit(),"pending");assert.ok(h.rows.has(journalKey));assert.equal(h.rows.get(focusKey),before);
 h.drop("");h.reads.length=0;h.writes.length=0;
 const fresh=createRoadFocusTransaction(h.storage,campaign,foundation);assert.equal(fresh.recover(),"saved");
 assert.ok(h.rows.has(ownerKey));assert.ok(h.rows.get(focusKey)!==before);assert.ok(!h.rows.has(journalKey));
 assert.deepEqual(h.writes,[ownerKey,focusKey,journalKey]);assert.deepEqual([...new Set(h.reads)].sort(),[ownerKey,focusKey,journalKey].sort());
 assert.equal(fresh.recover(),"empty");
});
test("corrupt journal or foreign divergence cannot overwrite valid prior state",()=>{
 const h=harness();
 assert.ok(h.tx.begin(owner));assert.equal(h.events.set(selection,true,true).status,"saved");assert.equal(h.store.save(h.receipt(2)),"saved");
 h.drop(focusKey);assert.equal(h.tx.commit(),"pending");h.drop("");
 const raw=h.rows.get(journalKey)!;h.rows.set(journalKey,raw.slice(0,-1)+"!");h.writes.length=0;
 assert.equal(createRoadFocusTransaction(h.storage,campaign,foundation).recover(),"refused");assert.deepEqual(h.writes,[]);
 h.rows.set(journalKey,raw);h.rows.set(focusKey,"foreign");assert.equal(createRoadFocusTransaction(h.storage,campaign,foundation).recover(),"refused");
 assert.deepEqual(h.writes,[]);assert.equal(h.rows.get(focusKey),"foreign");
});
test("no-op or unrelated writes never produce a journal or touch an unrelated key",()=>{
 const h=harness();assert.ok(h.tx.begin(owner));
 assert.throws(()=>h.tx.port.setItem("other","value"));assert.throws(()=>h.tx.port.removeItem(focusKey));
 assert.equal(h.tx.abort(),true);assert.deepEqual(h.writes,[]);
 assert.ok(h.tx.begin(owner));assert.equal(h.tx.commit(),"refused");assert.deepEqual(h.writes,[]);
});
