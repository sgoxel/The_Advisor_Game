import assert from "node:assert/strict";
import { test } from "node:test";
import { appendCampaignEvent, commitJournal, createCampaignEvent, emptyJournal,
  loadJournal, projectSiteVisits, type JournalStorage } from "../src/campaign-journal.ts";
import { commitWildlifeChase, createWildlifeChaseLedger, projectWildlifeChase,
  type ReadCertifiedChaseRoute, type WildlifeChaseDecision, type WildlifeChaseRoute } from "../src/wildlife-chase-outcome.ts";
import { replayWildlifeChaseJournal, stageWildlifeChaseOutcome } from "../src/wildlife-chase-journal.ts";

const scope = {campaignId:"campaign/a", seed:"ADVISOR-0126-ALDERWICK", foundation:"world/v5"};
const startTick=218641;
function controlled(i: number) {
  const identity={eventId:"test-window/"+i, predatorId:"wolf/1", preyId:"rabbit/1", homeId:"warren/1", startTick};
  const escape: WildlifeChaseRoute={branch:"escape",event:identity,endTick:startTick+30,terminal:"original-home",ref:{id:identity.eventId+"/escape",version:"native-test-v1"}};
  const caught: WildlifeChaseRoute={branch:"caught",event:identity,endTick:startTick+4,terminal:"legal-contact",ref:{id:identity.eventId+"/caught",version:"native-test-v1"}};
  const proposal: WildlifeChaseDecision={identity,tick:startTick,phase:"encounter",routes:{escape,caught}};
  const read: ReadCertifiedChaseRoute=(s,ref)=>s.campaignId===scope.campaignId && s.seed===scope.seed && s.foundation===scope.foundation
    ? [escape,caught].find(r=>r.ref.id===ref.id && r.ref.version===ref.version)??null : null;
  const original=commitWildlifeChase(createWildlifeChaseLedger(scope),proposal,route=>read(scope,route.ref)===route);
  return {read,original,outcome:original.events[0]};
}
function storage(): JournalStorage {
  const slots=new Map<string,string>();
  return {getItem:key=>slots.get(key)??null,setItem:(key,v)=>{slots.set(key,v)},removeItem:key=>{slots.delete(key)}};
}
function visitJournal() {
  let journal=emptyJournal(scope.campaignId);
  // Same subject string deliberately stresses the mixed-type projection.
  for (const type of ["site-visit-decided","site-visit-returned"] as const) {
    const tick=type==="site-visit-decided"?startTick-2:startTick+2;
    const detail=type==="site-visit-decided"?{decidedTick:tick,from:"home",to:"market",edgeCodes:["a","b"]}:{homeReturnTick:tick};
    const created=createCampaignEvent(scope.campaignId,{type,subject:"rabbit/1",tick,detail:JSON.stringify(detail)});
    assert.ok(created.ok);
    const added=appendCampaignEvent(journal,created.event);
    assert.ok(added.applied);
    journal=added.journal;
  }
  return journal;
}

test("mixed journal uses real save readback, preserves visits, and restores identical escape/catch without camera",()=>{
  for (const [i,terminal] of [[1,"returned-home"],[2,"absent"]] as const) {
    const {read,outcome,original}=controlled(i);
    const initial=visitJournal();
    const staged=stageWildlifeChaseOutcome(initial,scope,outcome,read);
    assert.ok(staged.ok && staged.added);
    const repeated=stageWildlifeChaseOutcome(staged.journal,scope,outcome,read);
    assert.ok(repeated.ok && !repeated.added);
    assert.equal(repeated.journal,staged.journal);
    assert.equal(staged.journal.events.length,3);

    const disk=storage();
    assert.ok(commitJournal(disk,staged.journal).ok);
    const reopened=loadJournal(disk,scope.campaignId).journal;
    assert.ok(reopened);
    assert.deepEqual(projectSiteVisits(reopened),projectSiteVisits(initial));
    const replayed=replayWildlifeChaseJournal(reopened,scope,read);
    assert.deepEqual(replayed,original);
    assert.ok(replayed);
    const near=projectWildlifeChase(replayed,outcome.preyId,startTick+1,30);
    assert.equal(near.detailedAnimation,true);
    const far=projectWildlifeChase(replayed,outcome.preyId,startTick+1,1000);
    assert.equal(far.detailedAnimation,false);
    assert.deepEqual(far.coarse,near.coarse);
    assert.equal(projectWildlifeChase(replayed,outcome.preyId,outcome.endTick+1,1300).coarse?.state,terminal);
  }
});

test("no in-memory or persisted decision is accepted without both precise route references and scope",()=>{
  const {read,outcome}=controlled(2);
  const initial=visitJournal();
  const onlyCaught: ReadCertifiedChaseRoute=(s,r)=>r.id.endsWith("/caught")?read(s,r):null;
  assert.deepEqual(stageWildlifeChaseOutcome(initial,scope,outcome,onlyCaught),{ok:false,journal:initial});
  assert.deepEqual(stageWildlifeChaseOutcome(initial,scope,{...outcome,endTick:outcome.endTick+1},read),{ok:false,journal:initial});
  const staged=stageWildlifeChaseOutcome(initial,scope,outcome,read);
  assert.ok(staged.ok);
  for(const wrong of [{...scope,campaignId:"campaign/b"},{...scope,seed:"other"},{...scope,foundation:"v6"}]){
    assert.equal(replayWildlifeChaseJournal(staged.journal,wrong,read),null);
  }
  assert.equal(replayWildlifeChaseJournal(staged.journal,scope,onlyCaught),null);
  assert.equal(replayWildlifeChaseJournal(staged.journal,scope,(s,ref)=>{
    const route=read(s,ref);
    return route?{...route,ref:{...ref,version:"unexpected"}}:null;
  }),null);
  const decision=staged.journal.events.find(e=>e.type==="wildlife-chase-decided")!;
  const tampered=createCampaignEvent(scope.campaignId,{type:decision.type,subject:decision.subject,tick:decision.tick,
    detail:JSON.stringify({...JSON.parse(decision.detail),endTick:outcome.endTick+3})});
  assert.ok(tampered.ok);
  const appended=appendCampaignEvent(initial,tampered.event);
  assert.ok(appended.applied);
  const disk=storage();
  assert.ok(commitJournal(disk,appended.journal).ok);
  const reopened=loadJournal(disk,scope.campaignId).journal;
  assert.ok(reopened);
  assert.equal(replayWildlifeChaseJournal(reopened,scope,read),null);
  const refusesRenderFields=createCampaignEvent(scope.campaignId,{type:decision.type, subject:decision.subject,tick:decision.tick,
    detail:JSON.stringify({...JSON.parse(decision.detail),cameraFocus:[0,0]})});
  assert.equal(refusesRenderFields.ok,false);
});
