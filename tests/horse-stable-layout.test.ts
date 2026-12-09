import { createHorseStockStore } from "../src/campaign-horse-stock.ts";
import { createCampaign, type CampaignRecord } from "../src/campaign.ts";
import { appendCampaignEvent, createCampaignEvent, emptyJournal, journalStorageKey, parseJournal, projectSiteVisits, serializeJournal, CAMPAIGN_EVENT_TYPES } from "../src/campaign-journal.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { horseStableLayout } from "../src/horse-stable-layout.ts";
import { buildPropForTest } from "../src/geometry.ts";
import { villages, cities } from "../src/geography.ts";
import { horseHerdsFor, registerHorseStable } from "../src/domestic-horses.ts";
import { featuresFor, resolvedFarmHorseInfrastructureFor, resolvedHorsePaddocksFor, tileForPosition } from "../src/world.ts";
import { settlementExteriorFor } from "../src/settlement-exterior.ts";

const place = villages.find(v=>v.name==="Deep Sablewell")!;
const plot = settlementExteriorFor(place).plots.find(p=>p.service==="farmstead")!;

function nearestFrontZ(pos: Float32Array,x:number,y:number) {
  let nearest = -Infinity;
  for(let i=0;i<pos.length;i+=9){
    const [ax,ay,az,bx,by,bz,cx,cy,cz]=pos.subarray(i,i+9);
    const den=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy);
    if(Math.abs(den)<1e-8) continue;
    const a=((by-cy)*(x-cx)+(cx-bx)*(y-cy))/den,
      b=((cy-ay)*(x-cx)+(ax-cx)*(y-cy))/den,c=1-a-b;
    if(Math.min(a,b,c)>-1e-6)nearest=Math.max(nearest,a*az+b*bz+c*cz);
  }
  return nearest;
}

test("actual emitted SEED farm records three open front bays within its original footprint",()=>{
  const [stable] = resolvedFarmHorseInfrastructureFor(place);
  assert.ok(stable);
  const feature = plot.candidates.flatMap(p=>featuresFor(tileForPosition(p.x,p.z)))
    .find(f=>f.horseStable?.id === stable.id);
  assert.ok(feature);
  assert.equal(feature.ownerId, plot.ownerId);
  assert.equal(stable.farmsteadId,plot.id);
  const layout=horseStableLayout(feature.widthM!,feature.depthM!)!;
  assert.equal(stable.stalls,layout.stalls);
  assert.equal(layout.stalls,3);
  assert.ok(layout.bayWidthM-layout.partitionM>2.9);
  // Identity orientation makes the +Z aperture measurable in emitted triangles.
  const metric={...feature,x:0,y:0,z:0,yawRad:0};
  for(const tier of [8,16]){
    const geom=buildPropForTest(metric,tier).structures.positions;
    for(const x of layout.bayCentresM){
      assert.ok(nearestFrontZ(geom,x,1.5)<-6,"horse-height ray reaches the rear wall through the bay");
      assert.ok(nearestFrontZ(geom,x,4.1)>7,"roof header stays in place above the aperture");
    }
    assert.ok(nearestFrontZ(geom,layout.bayStartM+layout.bayWidthM,1.5)>7,"divider separates bays");
    const old=buildPropForTest({...metric,horseStable:undefined},tier).structures.positions;
    assert.ok(nearestFrontZ(old,layout.bayCentresM[0],1.5)>7,"an ordinary farm remains the original solid shed");
  }
  assert.equal(horseStableLayout(16,15),null);
  assert.deepEqual(resolvedFarmHorseInfrastructureFor(cities[0]),[]);
});

test("real capacity is not stock or water authority",()=>{
  const [stable]=resolvedFarmHorseInfrastructureFor(place);
  assert.ok(stable);
  assert.ok(resolvedHorsePaddocksFor(place).some(p=>p.id===stable.paddockId&&p.ownerId===stable.ownerId));
  assert.equal(registerHorseStable(stable,null),null);
  const stock={stableId:stable.id,ownerId:stable.ownerId,horses:3};
  for(const bad of [{horses:4},{horses:2.5},{ownerId:"borrowed"},{stableId:"other"}])
    assert.equal(registerHorseStable(stable,{...stock,...bad}),null);
  const registered=registerHorseStable(stable,stock);
  assert.ok(registered);
  assert.equal(registered.horses,3);
  assert.deepEqual(horseHerdsFor(place,pad=>pad===stable.paddockId?registered:null),[],
    "real infrastructure and registered stock cannot turn the fixed dry paddock into a valid herd");
});

function storageFixture() {
  const values = new Map<string, string>();
  const initial = createCampaign(10_000);
  let active = initial;
  let tail = Promise.resolve<unknown>(undefined);
  const env: Parameters<typeof createHorseStockStore>[0] & object = {
    current: () => active,
    storage: () => ({ getItem: key => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value); } }),
    lock: async (_key, write) => {
      const job = tail.then(write);
      tail = job;
      return job;
    }
  };
  return { values, initial, env, switchTo(next: CampaignRecord) { active = next; } };
}
function realDecision() {
  const [stable] = resolvedFarmHorseInfrastructureFor(place);
  assert.ok(stable);
  return { stable, stock: { stableId: stable.id, ownerId: stable.ownerId, horses: 3 } };
}

test("a separate receipt replays a real stable without changing the v1 journal or granting water", async () => {
  const { initial, values, env } = storageFixture(), { stable, stock } = realDecision();
  const visit = createCampaignEvent(initial.id, { type: "site-visit-decided", tick: 100, subject: "resident/one",
    detail: JSON.stringify({ decidedTick: 100, from: "home", to: "market", edgeCodes: ["edge/a", "edge/b"] }) });
  assert.ok(visit.ok);
  const j = appendCampaignEvent(emptyJournal(initial.id), visit.event);
  assert.ok(j.applied);
  const journal = serializeJournal(j.journal), journalKey = journalStorageKey(initial.id);
  assert.ok(journal.ok);
  values.set(journalKey, journal.payload);
  const app = createHorseStockStore(env);
  assert.deepEqual(app.at(initial, place, 500), []);
  for (const other of [{ ownerId: "borrowed" }, { stableId: "decoration" }, { horses: 4 }])
    assert.equal(await app.accept(initial, place, { ...stock, ...other }, 720), "invalid");
  assert.equal(await app.accept(initial, place, stock, 720), "recorded");
  const reload = createHorseStockStore(env);
  assert.deepEqual(reload.at(initial, place, 719), []);
  const [persisted] = reload.at(initial, place, 720);
  assert.deepEqual(persisted, { ...stable, horses: 3 });
  assert.deepEqual(reload.at(initial, place, 900), [persisted]);
  assert.deepEqual(horseHerdsFor(place, id => id === persisted.paddockId ? persisted : null), []);
  assert.equal(values.size, 2);
  assert.equal(values.get(journalKey), journal.payload);
  const replayed = parseJournal(values.get(journalKey)!, initial.id);
  assert.ok(replayed.ok);
  assert.equal(projectSiteVisits(replayed.journal).length, 1);
  assert.ok(!Array.from<string>(CAMPAIGN_EVENT_TYPES).includes("horse-stock-registered"));
});

test("competing tabs serialize one stock decision; stale and unlocked writes do not change it", async () => {
  const f = storageFixture(), { stock } = realDecision();
  const a = createHorseStockStore(f.env), b = createHorseStockStore(f.env);
  assert.deepEqual(await Promise.all([
    a.accept(f.initial, place, stock, 720),
    b.accept(f.initial, place, { ...stock, horses: 1 }, 721),
    b.accept(f.initial, place, stock, 720)
  ]), ["recorded", "conflict", "existing"]);
  assert.equal(f.values.size, 1);
  assert.equal(b.at(f.initial, place, 800)[0]?.horses, 3);
  const next = createCampaign(99_000);
  const stale = createHorseStockStore({ ...f.env, lock: async (_key, write) => { f.switchTo(next); return write(); } });
  assert.equal(await stale.accept(f.initial, place, stock, 720), "stale");
  assert.deepEqual(a.at(f.initial, place, 800), []);
  assert.deepEqual(a.at(next, place, 800), []);
  const unlocked = createHorseStockStore({ ...f.env, lock: async () => "unavailable" });
  assert.equal(await unlocked.accept(next, place, stock, 720), "unavailable");
  assert.equal(f.values.size, 1);
});

test("corrupt stock and storage failures never award stock or overwrite the record", async () => {
  const f = storageFixture(), { stock } = realDecision();
  const app = createHorseStockStore(f.env);
  assert.equal(await app.accept(f.initial, place, stock, 720), "recorded");
  const [key] = f.values.keys(), valid = f.values.get(key)!;
  for (const invalid of ["{", JSON.stringify({ ...JSON.parse(valid), paddockId: "elsewhere" }), "x".repeat(4097)]) {
    f.values.set(key, invalid);
    assert.deepEqual(app.at(f.initial, place, 900), []);
    assert.equal(await app.accept(f.initial, place, stock, 720), "conflict");
    assert.equal(f.values.get(key), invalid);
  }
  const quota = createHorseStockStore({ ...f.env, storage: () => ({
    getItem: () => null, setItem: () => { throw new Error("full"); }
  }) });
  assert.equal(await quota.accept(f.initial, place, stock, 720), "unavailable");
  assert.deepEqual(quota.at(f.initial, place, 900), []);
});
