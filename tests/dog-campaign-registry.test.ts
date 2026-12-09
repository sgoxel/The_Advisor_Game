import assert from "node:assert/strict";
import test from "node:test";
import { createCampaign } from "../src/campaign.ts";
import { dogCampaignRegistry } from "../src/dog-campaign-registry.ts";
import { villages } from "../src/geography.ts";
import { seededDogHousehold } from "../src/world-domestic-dog.ts";

const place = villages[0], residence = {placeId:place.id,index:37};
const owner = seededDogHousehold(place,37)!;
const decision = {id:"approved-dog-37",residence,ownerId:owner.ownerId,tick:100};
const campaign = createCampaign(Date.UTC(2026,0,1)), next = createCampaign(Date.UTC(2026,0,2));
function environment() {
  const data = new Map<string,string>([["existing-site-journal", "saved elsewhere"]]);
  let current = campaign, bad = false, writes = 0;
  const storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem(k:string,v:string) { if (bad) throw Error("quota"); writes++; data.set(k,v); },
  };
  const env: NonNullable<Parameters<typeof dogCampaignRegistry>[0]> = {
    current: () => ({record:current}),
    storage: () => storage,
    lock: async (_key,work) => work(),
  };
  return {data,env,swap:()=>{current=next;},rejectWrites:()=>{bad=true;},writeCount:()=>writes};
}

test("no implicit registration; the real owner can reload at the accepted Fantasy tick", async () => {
  const {env, data,writeCount}=environment(), first=dogCampaignRegistry(env);
  assert.equal(first.at(campaign,residence,100).state,"missing");
  assert.equal(writeCount(),0);
  const issued=await first.recordApproved(campaign,decision);
  assert.equal(issued.state,"registered");
  const reloaded=dogCampaignRegistry(env);
  assert.equal(reloaded.at(campaign,residence,99).state,"not-yet");
  assert.deepEqual(reloaded.at(campaign,residence,100),{
    state:"existing",record:{id:decision.id,ownerId:owner.ownerId,homeId:owner.homeId,settlementId:owner.settlementId},
  });
  assert.equal((await reloaded.recordApproved(campaign,decision)).state,"existing");
  assert.equal(writeCount(),1);
  assert.equal(data.get("existing-site-journal"),"saved elsewhere");
});

test("reject wrong owner, unknown home, stale campaign, and competing receipt", async () => {
  const e=environment(), registry=dogCampaignRegistry(e.env);
  assert.equal((await registry.recordApproved(campaign,{...decision,ownerId:"not-owner"})).state,"invalid");
  assert.equal((await registry.recordApproved(campaign,{...decision,residence:{...residence,index:-1}})).state,"invalid");
  assert.equal((await registry.recordApproved(campaign,{...decision,tick:-1})).state,"invalid");
  assert.equal((await registry.recordApproved(campaign,decision)).state,"registered");
  assert.equal((await registry.recordApproved(campaign,{...decision,id:"competing-dog"})).state,"conflict");
  assert.equal((await registry.recordApproved(campaign,{...decision,tick:101})).state,"conflict");
  e.swap();
  assert.equal(registry.at(campaign,residence,100).state,"stale");
  assert.equal((await registry.recordApproved(campaign,decision)).state,"stale");
  assert.equal(registry.at(next,residence,100).state,"missing");
  assert.equal(e.writeCount(),1);
});

test("recheck campaign after lock wait before saving and never write without a lock", async () => {
  const e=environment();
  const queued=dogCampaignRegistry({...e.env,lock:async (_key,work)=>{ e.swap(); return work(); }});
  assert.equal((await queued.recordApproved(campaign,decision)).state,"stale");
  const offline=dogCampaignRegistry({...e.env,lock:async()=>({state:"unavailable"})});
  assert.equal((await offline.recordApproved(next,decision)).state,"unavailable");
  assert.equal(e.writeCount(),0);
});

test("quota and corrupt records are explicit; no false dog or silent replacement", async () => {
  const failed=environment(), registry=dogCampaignRegistry(failed.env);
  failed.rejectWrites();
  assert.equal((await registry.recordApproved(campaign,decision)).state,"unavailable");
  assert.equal(registry.at(campaign,residence,100).state,"missing");
  const happy=environment(), other=dogCampaignRegistry(happy.env);
  assert.equal((await other.recordApproved(campaign,decision)).state,"registered");
  const key=[...happy.data.keys()].find(k=>k.startsWith("advisor-dog-registration-v1:"))!;
  const good=happy.data.get(key)!;
  for(const raw of ["{",good.replace(decision.id,""),good.replace(campaign.id,next.id),"x".repeat(2049)]) {
    happy.data.set(key,raw);
    assert.equal(other.at(campaign,residence,100).state,"invalid");
    assert.equal((await other.recordApproved(campaign,decision)).state,"invalid");
    assert.equal(happy.data.get(key),raw);
  }
  assert.equal(happy.writeCount(),1);
});
