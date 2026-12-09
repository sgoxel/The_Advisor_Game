import assert from "node:assert/strict";
import test from "node:test";
import { createCampaign } from "../src/campaign.ts";
import { dogCampaignRegistry } from "../src/dog-campaign-registry.ts";
import { currentDogForOwnedFrontage, initialDogOwnership } from "../src/dog-initial-ownership.ts";
import { cities, villages } from "../src/geography.ts";
import { seededDogHousehold } from "../src/world-domestic-dog.ts";
import { featuresFor, tileForPosition } from "../src/world.ts";

const campaign = createCampaign(Date.UTC(2026,0,1));
const place = villages[0], target = {placeId:place.id,index:37};
const home = seededDogHousehold(place,37)!;
const emitted = featuresFor(tileForPosition(home.home.x,home.home.z,13));
function registryEnv() {
  const records = new Map<string,string>();
  const env:NonNullable<Parameters<typeof dogCampaignRegistry>[0]> = {
    current:()=>({record:campaign}),
    storage:()=>({getItem:k=>records.get(k)??null,setItem:(k,v)=>{records.set(k,v);}}),
    lock:async (_key,work)=>work(),
  };
  return {registry:dogCampaignRegistry(env),records};
}

test("fixed town and village ownership census is stable, partial and matching real owners", () => {
  const row=(p:typeof place)=>Array.from({length:48},(_,index)=>({placeId:p.id,index}));
  const fixtures = [...row(place),...row(cities[0])];
  const census = fixtures.map(r=>initialDogOwnership(r));
  assert.deepEqual(fixtures.slice().reverse().map(r=>initialDogOwnership(r)).reverse(),census);
  const village = census.slice(0,48).filter(Boolean).length, town = census.slice(48).filter(Boolean).length;
  assert.ok(village > 0 && village < 24 && town > 0 && town < 24);
  const {registry,records}=registryEnv();
  const current:number[]=[];
  for (const [i,dog] of census.entries()) if (dog) {
    const rowPlace=i<48?place:cities[0], owner=seededDogHousehold(rowPlace,fixtures[i].index)!;
    assert.equal(dog.homeId,owner.homeId);
    assert.equal(dog.ownerId,owner.ownerId);
    assert.equal(dog.settlementId,owner.settlementId);
    if(i<48) {
      const layers=featuresFor(tileForPosition(owner.home.x,owner.home.z,13));
      const admitted=currentDogForOwnedFrontage(campaign,fixtures[i],0,layers,registry);
      if(admitted) {
        current.push(i);
        assert.deepEqual(admitted,dog);
        assert.deepEqual(currentDogForOwnedFrontage(campaign,fixtures[i],9000,layers,registry),admitted);
      }
    }
  }
  assert.ok(current.length>0,"the fixed census must contain a positive real frontage, without inspecting or walking routes");
  assert.equal(records.size,0);
  assert.equal(initialDogOwnership({placeId:"missing",index:0}),null);
  assert.equal(initialDogOwnership({...target,index:100_000}),null);
  console.log(`fixed census: ${village}/48 village homes, ${town}/48 city homes; owner and actual frontage: ${current.join(",")}`);
});

test("fixed Alderwick #37 uses an exact receipt only at or after its approval, never on unknown access", async () => {
  const {registry,records}=registryEnv();
  assert.equal(initialDogOwnership(target),null,"do not tailor initial ownership to pin #37");
  assert.equal(currentDogForOwnedFrontage(campaign,target,0,emitted,registry),null);
  assert.equal(records.size,0);
  assert.equal((await registry.recordApproved(campaign,{id:"owned-fixture",ownerId:home.ownerId,residence:target,tick:120})).state,"registered");
  assert.equal(currentDogForOwnedFrontage(campaign,target,119,emitted,registry),null);
  const registered=currentDogForOwnedFrontage(campaign,target,120,emitted,registry);
  assert.equal(registered?.id,"owned-fixture");
  assert.deepEqual(currentDogForOwnedFrontage(campaign,target,121,[...emitted].reverse(),registry),registered);
  assert.equal(currentDogForOwnedFrontage(campaign,target,121,[],registry),null);
  const withoutApproach=emitted.filter(f=>f.kind!=="path" || f.ownerId!==home.ownerId);
  assert.equal(currentDogForOwnedFrontage(campaign,target,121,withoutApproach,registry),null);
  const key=[...records.keys()][0];
  records.set(key,"corrupt");
  assert.equal(currentDogForOwnedFrontage(campaign,target,121,emitted,registry),null);
});

test("fixed hash-eligible village lot #2 stays empty when the actual home cannot resolve", () => {
  const sample = {placeId:place.id,index:2};
  const {registry,records}=registryEnv();
  assert.equal(seededDogHousehold(place,2),null,"a selected hash is not a real dwelling");
  assert.equal(initialDogOwnership(sample),null);
  assert.equal(currentDogForOwnedFrontage(campaign,sample,0,emitted,registry),null);
  assert.equal(records.size,0,"no pet is moved to a different lot or created in storage");
});
