import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_JOURNAL_EVENTS,
  appendCampaignEvent,
  campaignEventId,
  commitJournal,
  createCampaignEvent,
  emptyJournal,
  importLegacySiteVisits,
  inventoryStorageKey,
  legacyInventoryKey,
  legacySiteVisitsKey,
  journalPendingKey,
  journalStorageKey,
  loadJournal,
  parseJournal,
  projectSiteVisits,
  recordAcceptedSiteVisit,
  serializeJournal,
  validateCampaignEvent,
  type CampaignEvent,
  type CampaignJournal,
  type JournalStorage,
} from "../src/campaign-journal.ts";
import { DEFAULT_WORLD_SEED, WORLD_FOUNDATION_VERSION } from "../src/config.ts";
import {createCampaign,resolveCampaign,writeCampaign} from "../src/campaign.ts";
import {applyEvidencePin,runEvidenceSafeSave} from "../src/evidence-clock.ts";

const CAMPAIGN = "545b780a579db8d4";
const OTHER = "9f8e7d6c5b4a3210";

function memoryStorage(): JournalStorage & { readonly dump: Map<string, string> } {
  const dump = new Map<string, string>();
  return {
    dump,
    getItem: (key) => dump.get(key) ?? null,
    setItem: (key, value) => { dump.set(key, value); },
    removeItem: (key) => { dump.delete(key); },
  };
}

function decision(tick: number, subject = "resident/one", from = "home", to = "market") {
  return createCampaignEvent(CAMPAIGN, {
    type: "site-visit-decided",
    tick,
    subject,
    detail: JSON.stringify({ decidedTick: tick, from, to, edgeCodes: ["edge/a", "edge/b"] }),
  });
}

function event(tick: number, subject = "resident/one"): CampaignEvent {
  const created = decision(tick, subject);
  assert.equal(created.ok, true);
  return (created as { ok: true; event: CampaignEvent }).event;
}

function journalWith(events: readonly CampaignEvent[]): CampaignJournal {
  return { version: "campaign-journal-v1", campaignId: CAMPAIGN, events };
}

test("an event's id is derived from its own content, so fabricated ids cannot pass", () => {
  const created = decision(120);
  assert.equal(created.ok, true);
  const real = (created as { ok: true; event: CampaignEvent }).event;
  assert.equal(validateCampaignEvent(real), true);
  assert.equal(real.id, campaignEventId(CAMPAIGN, {
    type: real.type, tick: real.tick, subject: real.subject, detail: real.detail,
  }));

  // Same content, different claimed identity: rejected.
  assert.equal(validateCampaignEvent({ ...real, id: "evt-0000000000000000" }), false);
  // Same id, tampered payload: rejected.
  assert.equal(validateCampaignEvent({ ...real, tick: real.tick + 1 }), false);
  // Belongs to another campaign: rejected for this one.
  assert.equal(validateCampaignEvent(real, OTHER), false);
});

test("the same change produces the same identity, which makes duplicate detection exact", () => {
  assert.equal(event(120).id, event(120).id);
  assert.notEqual(event(120).id, event(121).id);
  assert.notEqual(event(120, "resident/one").id, event(120, "resident/two").id);
});

test("appending is exactly-once: a repeat leaves the journal byte-identical", () => {
  const first = appendCampaignEvent(emptyJournal(CAMPAIGN), event(120));
  assert.equal(first.applied, true);
  const before = JSON.stringify(first.journal);

  const repeat = appendCampaignEvent(first.journal, event(120));
  assert.equal(repeat.applied, false);
  assert.equal(repeat.applied === false && repeat.duplicate, true, "a repeat is a duplicate, not an error");
  assert.equal(JSON.stringify(repeat.journal), before, "nothing was written for a duplicate");
  assert.equal(repeat.journal.events.length, 1);
});

test("changes that cannot be replayed are refused instead of stored", () => {
  const base = emptyJournal(CAMPAIGN);
  const fake = (parts: Record<string, unknown>) => {
    const created = createCampaignEvent(CAMPAIGN, parts as never);
    return created.ok;
  };
  assert.equal(fake({ type: "site-visit-decided", tick: 1.5, subject: "a", detail: JSON.stringify({ decidedTick: 1, from: "x", to: "y", edgeCodes: ["a", "b"] }) }), false, "fractional seconds are not fantasy time");
  assert.equal(fake({ type: "site-visit-decided", tick: -1, subject: "a", detail: JSON.stringify({ decidedTick: 1, from: "x", to: "y", edgeCodes: ["a", "b"] }) }), false, "negative fantasy time");
  assert.equal(fake({ type: "not-a-real-type", tick: 1, subject: "a", detail: "{}" }), false, "unknown change types");
  assert.equal(fake({ type: "site-visit-decided", tick: 1, subject: "", detail: JSON.stringify({ decidedTick: 1, from: "x", to: "y", edgeCodes: ["a", "b"] }) }), false, "no subject");
  assert.equal(fake({ type: "site-visit-decided", tick: 1, subject: "a", detail: "not json" }), false, "unparseable detail");
  assert.equal(fake({ type: "site-visit-decided", tick: 1, subject: "a", detail: JSON.stringify({ decidedTick: 1, from: "x", to: "y", edgeCodes: ["only-one"] }) }), false, "a journey needs real edges");

  // A well-formed but foreign object is refused by append rather than trusted.
  assert.equal(appendCampaignEvent(base, { ...event(5), campaignId: OTHER }).applied, false);
  assert.equal(appendCampaignEvent(base, "not an event").applied, false);
  assert.equal(appendCampaignEvent(base, { id: "evt-x" }).applied, false);
});

test("serialisation is checksummed, so tampering and truncation are refused", () => {
  const journal = journalWith([event(120), event(300)]);
  const serialised = serializeJournal(journal);
  assert.equal(serialised.ok, true);
  const payload = (serialised as { ok: true; payload: string }).payload;
  assert.equal(parseJournal(payload, CAMPAIGN).ok, true);

  // Tampered tick with the stale checksum.
  const tampered = payload.replace('"tick":120', '"tick":121');
  assert.notEqual(tampered, payload);
  assert.equal(parseJournal(tampered, CAMPAIGN).ok, false);

  // Truncated write.
  assert.equal(parseJournal(payload.slice(0, Math.floor(payload.length / 2)), CAMPAIGN).ok, false);
  // Structurally valid but for another campaign.
  assert.equal(parseJournal(payload, OTHER).ok, false);
  // Absurd sizes are refused before parsing.
  assert.equal(parseJournal("x".repeat(500_000), CAMPAIGN).ok, false);
  assert.equal(parseJournal(null, CAMPAIGN).ok, false);
});

test("a duplicate identity inside a stored payload is refused, not de-duplicated silently", () => {
  const single = event(120);
  const journal = journalWith([single]);
  const payload = JSON.stringify({
    version: "campaign-journal-v1",
    campaignId: CAMPAIGN,
    events: [single, single],
    checksum: (JSON.parse((serializeJournal(journal) as { ok: true; payload: string }).payload) as { checksum: string }).checksum,
  });
  assert.equal(parseJournal(payload, CAMPAIGN).ok, false);
});

test("replay order is fantasy time first, so offline catch-up cannot reorder history", () => {
  let journal = emptyJournal(CAMPAIGN);
  const late = appendCampaignEvent(journal, event(900));
  journal = late.journal;
  const early = appendCampaignEvent(journal, event(100));
  journal = early.journal;
  const middle = appendCampaignEvent(journal, event(500));
  journal = middle.journal;
  assert.deepEqual(journal.events.map((entry) => entry.tick), [100, 500, 900]);
});

test("projecting the journal twice yields identical site-visit history", () => {
  let journal = emptyJournal(CAMPAIGN);
  journal = appendCampaignEvent(journal, event(120, "resident/one")).journal;
  journal = appendCampaignEvent(journal, event(200, "resident/two")).journal;
  const returned = createCampaignEvent(CAMPAIGN, {
    type: "site-visit-returned",
    tick: 480,
    subject: "resident/one",
    detail: JSON.stringify({ homeReturnTick: 480 }),
  });
  assert.equal(returned.ok, true);
  journal = appendCampaignEvent(journal, (returned as { ok: true; event: CampaignEvent }).event).journal;

  const first = projectSiteVisits(journal);
  const serialised = serializeJournal(journal);
  assert.equal(serialised.ok, true);
  const reparsed = parseJournal((serialised as { ok: true; payload: string }).payload, CAMPAIGN);
  assert.equal(reparsed.ok, true);
  const second = projectSiteVisits((reparsed as { ok: true; journal: CampaignJournal }).journal);
  assert.deepEqual(first, second);
  assert.deepEqual(first, [
    { residentCode: "resident/one", decidedTick: 120, from: "home", to: "market", edgeCodes: ["edge/a", "edge/b"], homeReturnTick: 480 },
    { residentCode: "resident/two", decidedTick: 200, from: "home", to: "market", edgeCodes: ["edge/a", "edge/b"] },
  ]);
  // And one decision never becomes two residents.
  assert.equal(first.filter((visit) => visit.residentCode === "resident/one").length, 1);
});

test("commits are verified before promotion and leave no pending debris", () => {
  const storage = memoryStorage();
  const journal = journalWith([event(120)]);
  assert.deepEqual(commitJournal(storage, journal), { ok: true });
  assert.equal(storage.dump.has(journalPendingKey(CAMPAIGN)), false, "pending cleared after promotion");
  assert.equal(storage.dump.has(journalStorageKey(CAMPAIGN)), true);

  const loaded = loadJournal(storage, CAMPAIGN);
  assert.equal(loaded.journal?.events.length, 1);
  assert.equal(loaded.recovered, undefined);
});

test("an interrupted commit is recovered from its pending record, not dropped", () => {
  const storage = memoryStorage();
  const journal = journalWith([event(120), event(300)]);
  // Simulate a write that died between pending and promotion.
  storage.setItem(journalPendingKey(CAMPAIGN), (serializeJournal(journal) as { ok: true; payload: string }).payload);

  const loaded = loadJournal(storage, CAMPAIGN);
  assert.equal(loaded.journal?.events.length, 2);
  assert.match(loaded.recovered ?? "", /interrupted save was completed/);
  // Recovery re-committed, so the live record now exists.
  assert.equal(storage.dump.has(journalStorageKey(CAMPAIGN)), true);
  assert.equal(storage.dump.has(journalPendingKey(CAMPAIGN)), false);
});

test("corrupt live and corrupt pending are reported, never silently replaced", () => {
  const storage = memoryStorage();
  storage.setItem(journalStorageKey(CAMPAIGN), "{ not json");
  storage.setItem(journalPendingKey(CAMPAIGN), "also broken");
  const loaded = loadJournal(storage, CAMPAIGN);
  assert.equal(loaded.journal, undefined);
  assert.ok(loaded.problem && loaded.problem.length > 0);
  // Nothing was overwritten by a fabricated empty history.
  assert.equal(storage.dump.get(journalStorageKey(CAMPAIGN)), "{ not json");
});

test("a storage that refuses writes reports failure and keeps the pending record", () => {
  const storage = memoryStorage();
  const journal = journalWith([event(120)]);
  const failing: JournalStorage = {
    getItem: (key) => storage.getItem(key),
    setItem: (key, value) => { if (key === journalStorageKey(CAMPAIGN)) throw new Error("quota"); storage.setItem(key, value); },
    removeItem: (key) => storage.removeItem(key),
  };
  const result = commitJournal(failing, journal);
  assert.equal(result.ok, false);
  assert.match((result as { ok: false; reason: string }).reason, /refused/);
  assert.equal(storage.dump.has(journalPendingKey(CAMPAIGN)), true, "pending survives so the next load can recover");
});

test("history is bounded, so a runaway journal cannot exhaust storage", () => {
  let journal = emptyJournal(CAMPAIGN);
  for (let tick = 0; tick < MAX_JOURNAL_EVENTS; tick++) {
    const appended = appendCampaignEvent(journal, event(tick));
    assert.equal(appended.applied, true);
    journal = appended.journal;
  }
  const overflow = appendCampaignEvent(journal, event(MAX_JOURNAL_EVENTS));
  assert.equal(overflow.applied, false);
  assert.match((overflow as { applied: false; reason: string }).reason, /full/);
  assert.equal(journal.events.length, MAX_JOURNAL_EVENTS);
});

test("legacy site visits are imported once and never overwrite a live journal", () => {
  const legacy = { version: 1, seed: "ADVISOR-0126-ALDERWICK", foundation: "v5", visits: [
    { residentCode: "resident/one", decidedTick: 120, from: "home", to: "market", edgeCodes: ["edge/a", "edge/b"] },
    { residentCode: "resident/two", decidedTick: 200, from: "gate", to: "inn", edgeCodes: ["edge/c", "edge/d"], homeReturnTick: 400 },
    { residentCode: "resident/bad", decidedTick: "not a tick", from: "x", to: "y", edgeCodes: ["edge/a", "edge/b"] },
  ] };

  const imported = importLegacySiteVisits(emptyJournal(CAMPAIGN), legacy);
  // Two residents became three events: one decision each, plus one home return.
  assert.equal(imported.imported, 3);
  assert.equal(imported.skipped, 1, "the malformed entry is counted, not silently dropped");
  const visits = projectSiteVisits(imported.journal);
  assert.equal(visits.length, 2);
  assert.equal(visits.find((visit) => visit.residentCode === "resident/two")?.homeReturnTick, 400);

  // Second import into the now-populated journal is a no-op.
  const again = importLegacySiteVisits(imported.journal, legacy);
  assert.equal(again.imported, 0);
  assert.equal(again.journal.events.length, imported.journal.events.length);
});

test("two campaigns cannot see each other's history", () => {
  const storage = memoryStorage();
  commitJournal(storage, journalWith([event(120)]));
  assert.equal(loadJournal(storage, CAMPAIGN).journal?.events.length, 1);
  const other = loadJournal(storage, OTHER);
  assert.equal(other.journal?.events.length, 0);
  assert.notEqual(journalStorageKey(CAMPAIGN), journalStorageKey(OTHER));
});

test("the default seed keeps its original save keys; another seed gets its own", () => {
  assert.equal(legacySiteVisitsKey(DEFAULT_WORLD_SEED), `advisor-game:s005:ALDERWICK:${WORLD_FOUNDATION_VERSION}:site-visits`);
  assert.equal(legacyInventoryKey(DEFAULT_WORLD_SEED), "advisor-game:s010:ALDERWICK:v1:inventory");
  assert.notEqual(legacySiteVisitsKey("ADVISOR-0126-THORNMERE"), legacySiteVisitsKey(DEFAULT_WORLD_SEED));
  assert.equal(legacyInventoryKey("ADVISOR-0126-THORNMERE"), "advisor-game:s010:ADVISOR-0126-THORNMERE:v1:inventory");
});

test("each campaign owns its inventory key", () => {
  assert.notEqual(inventoryStorageKey(CAMPAIGN), inventoryStorageKey(OTHER));
  assert.ok(inventoryStorageKey(CAMPAIGN).endsWith(CAMPAIGN));
});

const seedA="ADVISOR-0126-ALDERWICK",seedK="ADVISOR-0126-KERRAN",creation=1791362909000;
const owner=(seed:string,n:number)=>seed+"/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/0/VILLAGE/0/RESIDENT/"+n;
const visit=(code:string,seed=seedA,decidedTick=120)=>({residentCode:code,decidedTick,
 from:seed+"/TRANSPORT/HOME",to:seed+"/TRANSPORT/SITE",edgeCodes:[seed+"/ROAD/1",seed+"/ROAD/2"]});
const history=(seed:string,visits:readonly unknown[])=>({version:1,seed,foundation:WORLD_FOUNDATION_VERSION,visits});
function countedStorage(){
 const dump=new Map<string,string>();let writes=0,removes=0;
 return {dump,get writes(){return writes;},get removes(){return removes;},
  getItem:(k:string)=>dump.get(k)??null,setItem(k:string,v:string){writes++;dump.set(k,v);},
  removeItem(k:string){removes++;dump.delete(k);}};
}

test("accepted actor-only journal boundary excludes observation, denied, foreign and conflicting receipts",()=>{
 // Previously verified canonical native identities; synthetic history is a
 // format/authority boundary fixture, not an independently proven route.
 const campaign=createCampaign(creation,seedA),code=owner(seedA,0),other=owner(seedA,1);
 const first=visit(code),second=visit(other),base=emptyJournal(campaign.id),all=history(seedA,[first,second]);
 const store=countedStorage();
 for(const [identity,receipt,accepted] of [
  [code,all,false],[owner(seedK,1),history(seedK,[visit(owner(seedK,1),seedK)]),true],
  [code,history(seedK,[first]),true],[code,history(seedA,[second]),true],
  [code,history(seedA,[first,first]),true],
  [code,history(seedA,[{...first,decidedTick:"120"}]),true],
  [code,history(seedA,[{...first,homeReturnTick:99}]),true],
 ] as const){
  const r=recordAcceptedSiteVisit(base,campaign,identity,receipt,accepted);
  assert.equal(r.added,0);assert.equal(r.journal,base);
 }
 assert.equal(store.writes,0);
 const accepted=recordAcceptedSiteVisit(base,campaign,code,all,true);
 assert.equal(accepted.added,1);assert.deepEqual(projectSiteVisits(accepted.journal),[first]);
 const blocked=runEvidenceSafeSave(applyEvidencePin({used:false},12),()=>commitJournal(store,accepted.journal).ok?"saved":"refused");
 assert.equal(blocked.result,"blocked");assert.equal(store.writes,0);
 assert.equal(commitJournal(store,accepted.journal).ok,true);
 assert.equal(store.writes,2); // one pending and one exact live receipt
 const same=recordAcceptedSiteVisit(accepted.journal,campaign,code,all,true);
 assert.equal(same.added,0);assert.equal(same.skipped,0);
 assert.deepEqual(commitJournal(store,same.journal),{ok:true,unchanged:true});assert.equal(store.writes,2);
 const changed=recordAcceptedSiteVisit(accepted.journal,campaign,code,history(seedA,[{...first,decidedTick:121}]),true);
 assert.equal(changed.skipped,1);assert.equal(changed.journal,accepted.journal);
 const returned={...first,homeReturnTick:480};
 const home=recordAcceptedSiteVisit(accepted.journal,campaign,code,history(seedA,[returned,second]),true);
 assert.equal(home.added,1);assert.deepEqual(projectSiteVisits(home.journal),[returned]);
 assert.equal(commitJournal(store,home.journal).ok,true);
 assert.equal(store.writes,4);
 assert.equal(recordAcceptedSiteVisit(home.journal,campaign,code,history(seedA,[returned]),true).added,0);
 assert.equal(recordAcceptedSiteVisit(home.journal,campaign,code,history(seedA,[{...returned,homeReturnTick:481}]),true).skipped,1);
 assert.equal(commitJournal(store,accepted.journal).ok,false,"stale writer cannot remove the committed return");
 assert.equal(store.writes,4);
});

test("same-SEED campaign reboot retains exact pending accepted superset; defer until replay, no cross-campaign writes",()=>{
 const campaign=createCampaign(creation,seedA),store=countedStorage(),code=owner(seedA,0);
 const first=visit(code),returned={...first,homeReturnTick:480};
 const outbound=recordAcceptedSiteVisit(emptyJournal(campaign.id),campaign,code,history(seedA,[first]),true).journal;
 const home=recordAcceptedSiteVisit(outbound,campaign,code,history(seedA,[returned]),true).journal;
 const previous=Object.getOwnPropertyDescriptor(globalThis,"localStorage");
 Object.defineProperty(globalThis,"localStorage",{configurable:true,value:store});
 try{
  assert(writeCampaign(campaign));assert(commitJournal(store,outbound).ok);
  const failing={...store,setItem(key:string,value:string){if(key===journalStorageKey(campaign.id))throw Error("interrupted");store.setItem(key,value);}};
  assert.equal(commitJournal(failing,home).ok,false);
  const liveBefore=store.getItem(journalStorageKey(campaign.id)),pendingBefore=store.getItem(journalPendingKey(campaign.id));
  assert(liveBefore&&pendingBefore);
  const writes=store.writes,removes=store.removes,cache=new Map([[code,{draw:true}]]);cache.clear();
  const reboot=resolveCampaign(creation+60_000);assert.equal(reboot.state,"resumed");
  assert("record" in reboot&&reboot.record.id===campaign.id&&reboot.record.seed===seedA);
  const deferred=loadJournal(store,campaign.id,true);
  assert(deferred.journal&&deferred.pendingPromotion);
  assert.deepEqual(projectSiteVisits(deferred.journal),[returned]);
  assert.equal(store.writes,writes);assert.equal(store.removes,removes);
  const blocked=runEvidenceSafeSave(applyEvidencePin({used:false},12),()=>commitJournal(store,deferred.journal!).ok?"saved":"refused");
  assert.equal(blocked.result,"blocked");assert.equal(store.getItem(journalStorageKey(campaign.id)),liveBefore);
  assert.equal(store.getItem(journalPendingKey(campaign.id)),pendingBefore);
  assert.equal(store.writes,writes);
  // Replay approval belongs to Simulation; the actual native route test runs
  // that authority. Here we test the storage protocol after approval.
  const promoted=runEvidenceSafeSave({used:false},()=>commitJournal(store,deferred.journal!).ok?"saved":"refused");
  assert.equal(promoted.result,"saved");assert.equal(promoted.state.durableWrite,true);
  assert.equal(store.writes,writes+1,"reuse the verified pending receipt; only promote live");
  assert.equal(store.getItem(journalPendingKey(campaign.id)),null);
  const savedBytes=store.getItem(journalStorageKey(campaign.id));
  const after=loadJournal(store,campaign.id,true);assert(after.journal);
  assert.deepEqual(projectSiteVisits(after.journal),[returned]);assert.equal(store.writes,writes+1);
  const newerSame=createCampaign(creation+1,seedA),different=createCampaign(creation+1,seedK);
  for(const newCampaign of [newerSame,different]){
   assert(writeCampaign(newCampaign));assert.equal(resolveCampaign(creation+60_000).state,"resumed");
   assert.equal(loadJournal(store,newCampaign.id,true).journal?.events.length,0);
   assert.equal(store.getItem(journalStorageKey(campaign.id)),savedBytes,"explicit new retains previous old journal intact");
  }
  assert.deepEqual(projectSiteVisits(loadJournal(store,campaign.id,true).journal!),[returned]);
 }finally{
  if(previous)Object.defineProperty(globalThis,"localStorage",previous);
  else Reflect.deleteProperty(globalThis,"localStorage");
 }
});

test("incomparable pending and live records remain intact; identical-length readback cannot claim success",()=>{
 const store=countedStorage(),a=journalWith([event(120)]),b=journalWith([event(300,"resident/two")]);
 assert(commitJournal(store,a).ok);
 const bRaw=serializeJournal(b);assert(bRaw.ok);store.setItem(journalPendingKey(CAMPAIGN),bRaw.payload);
 const before=[...store.dump],writes=store.writes;
 assert.equal(loadJournal(store,CAMPAIGN,true).journal,undefined);
 assert.equal(commitJournal(store,b).ok,false);
 assert.deepEqual([...store.dump],before);assert.equal(store.writes,writes);
 const fresh=countedStorage();
 const tamper={...fresh,setItem(key:string,value:string){fresh.setItem(key,key===journalPendingKey(CAMPAIGN)?bRaw.payload:value);}};
 assert.equal(commitJournal(tamper,a).ok,false);
 assert.equal(fresh.getItem(journalStorageKey(CAMPAIGN)),null);
 assert.equal(fresh.getItem(journalPendingKey(CAMPAIGN)),bRaw.payload,"unexpected stored bytes are preserved, not erased");
});
