import test from "node:test";
import assert from "node:assert/strict";
import {villages} from "../src/geography.ts";
import {WORLD_SEED} from "../src/config.ts";
import {tickAtLocalTime} from "../src/clock.ts";
import {residentAt} from "../src/simulation.ts";
import {createCampaign,type CampaignRecord} from "../src/campaign.ts";
import {campaignPlayerPrincipal} from "../src/campaign-player.ts";
import {createCampaignPlayerInvitationAuthority,type InvitationVerifiedFrame} from "../src/campaign-player-invitation.ts";
import {ResidentInvitations,type InvitationObservation,type InvitationQuestion} from "../src/resident-invitation.ts";
import {initialEvidenceClock,applyEvidencePin,type EvidenceClockState} from "../src/evidence-clock.ts";
import type {MutableDeltaStorage} from "../src/world-entity-delta.ts";
const q:InvitationQuestion={id:"day-duty",question:"Should we rush into the next task?",themes:["duty"],answers:[
 {id:"careful",text:"Consider the risks before you commit.",values:["prudence"],tone:"neutral"},
 {id:"curious",text:"I would rather find out what lies beyond the village.",values:["curiosity"],tone:"respectful"},
 {id:"social",text:"We should make time for each other.",values:["sociability"],tone:"neutral"},
]};
const acceptedAt=1_735_689_600_000;
test("campaign player identity is explicit, exact, stable on reload, not a resident or generic camera ID",()=>{
 const a=createCampaign(acceptedAt,WORLD_SEED),readback=JSON.parse(JSON.stringify(a)) as CampaignRecord;
 const p=campaignPlayerPrincipal(a,readback,WORLD_SEED);assert(p);
 assert.deepEqual(p,{kind:"campaign-player",campaign:a.id,seed:a.seed,code:`${a.seed}/CAMPAIGN/${a.id}/PLAYER`});
 assert(!p.code.includes("/RESIDENT/"));assert.deepEqual(campaignPlayerPrincipal(readback,a,WORLD_SEED),p);
 assert(!campaignPlayerPrincipal(a,undefined,WORLD_SEED));assert(!campaignPlayerPrincipal(a,{...a,id:"fake"},WORLD_SEED));
 assert(!campaignPlayerPrincipal({...a,id:"fake"},{...a,id:"fake"},WORLD_SEED));
 const b=createCampaign(acceptedAt+1,WORLD_SEED);assert.notEqual(campaignPlayerPrincipal(b,b,WORLD_SEED)?.code,p.code);
 const other=WORLD_SEED==="ADVISOR-0126-KERRAN"?"ADVISOR-0126-ALDERWICK":"ADVISOR-0126-KERRAN";
 const c=createCampaign(acceptedAt,other);assert.notEqual(campaignPlayerPrincipal(c,c,other)?.code,p.code);
 assert(!campaignPlayerPrincipal(a,c,WORLD_SEED));assert(!campaignPlayerPrincipal(c,c,WORLD_SEED));
});
test("actual native residents, host-issued current render receipt, one terminal CAS, same campaign reload and independent identities",()=>{
 const place=villages[0],t0=tickAtLocalTime(2,17*3600,place.canonicalPosition.lon),first=residentAt(place,1,t0);
 assert(first.grounded&&!first.indoors);
 const second=Array.from({length:10},(_,i)=>residentAt(place,i+2,t0)).find(r=>r.grounded&&!r.indoors&&r.activity!=="sleep"&&r.code!==first.code);assert(second);
 const a=createCampaign(acceptedAt,WORLD_SEED),b=createCampaign(acceptedAt+1,WORLD_SEED);
 let active:CampaignRecord|undefined=a,persisted:CampaignRecord|undefined={...a},tick=t0,nowMs=1000,evidence:EvidenceClockState=initialEvidenceClock;
 let frame:InvitationVerifiedFrame|undefined;
 const rows=new Map<string,string>();let writes=0;
 const storage:MutableDeltaStorage={getItem:k=>rows.get(k)??null,setItem:(k,v)=>{writes++;rows.set(k,v);},removeItem:k=>{writes++;rows.delete(k);}};
 // Native canonical resident profiles are real source data. Frame observations
 // here are explicit synthetic renderer-boundary inputs, not live pixels/LOS.
 const host={worldSeed:WORLD_SEED,activeCampaign:()=>active,persistedCampaign:()=>persisted,tick:()=>tick,nowMs:()=>nowMs,
  resident:(code:string,requested:number)=>requested===tick?(code===first.code?first:code===second.code?second:undefined):undefined,
  storage:()=>storage,frame:()=>frame,evidence:()=>evidence,setEvidence:(s:EvidenceClockState)=>{evidence=s;}};
 let adapter=createCampaignPlayerInvitationAuthority(host);
 assert(!adapter.pairFor("fps-player"));assert(!adapter.pairFor(first.code+"/RESIDENT/99"));
 const pair=adapter.pairFor(first.code);assert(pair&&pair.actorKind==="campaign-player");
 const other=adapter.pairFor(second.code);assert(other&&other.actor===pair.actor);
 function current(p=pair!,extra:Partial<InvitationObservation>={},terminalVerified=false){
  const o:InvitationObservation={pair:p,tick,snapshotTick:tick,nowMs,sampleAtMs:nowMs,playable:true,foreground:true,paused:false,
   rendered:true,visible:true,reachable:true,groundedPlayer:true,distanceM:2,levelGapM:.1,...extra};
  frame={observation:o,terminalVerified};return o;
 }
 function terminal(p=pair!){const model=new ResidentInvitations(adapter.authority),o=current(p),pending=model.offer(o,[q]);assert(pending);
  const seen=current(p,{presentedKey:pending.promptKey},true),event=model.answer(seen,pending.key,"careful");assert(event);return event;}
 const forged=current();assert(!new ResidentInvitations(adapter.authority).offer({...forged},[q]),"UI copy cannot establish host receipt");
 for(const extra of [{visible:false},{foreground:false},{rendered:false},{reachable:false},{groundedPlayer:false},{paused:true},{distanceM:4},{levelGapM:2},{snapshotTick:tick-1},{sampleAtMs:nowMs-501}]){
  assert(!new ResidentInvitations(adapter.authority).offer(current(pair,extra),[q]));
 }
 const event=terminal();assert.equal(adapter.commit({...event}),"refused","unissued terminal is not authority");
 frame={...frame!,terminalVerified:false};assert.equal(adapter.commit(event),"refused");
 frame={...frame!,terminalVerified:true};nowMs+=501;assert.equal(adapter.commit(event),"refused");nowMs-=501;
 persisted=undefined;assert.equal(adapter.commit(event),"refused");persisted={...a};
 evidence=applyEvidencePin(initialEvidenceClock,12);assert.equal(adapter.commit(event),"blocked");evidence=initialEvidenceClock;
 assert.equal(writes,0);assert.equal(adapter.commit(event),"saved");assert.equal(writes,1);assert(evidence.durableWrite);
 assert.equal(adapter.commit(event),"refused");assert.equal(writes,1);
 const prior=adapter.authority.relation(pair);assert.equal(prior.state,"present");assert.equal(adapter.authority.relation(other).state,"missing");
 adapter=createCampaignPlayerInvitationAuthority(host);assert.deepEqual(adapter.authority.relation(pair),prior);
 assert.equal(adapter.commit(event),"refused");assert.equal(writes,1);
 const secondEvent=terminal(other);assert.equal(adapter.commit(secondEvent),"saved");assert.equal(writes,2);
 assert.deepEqual(adapter.authority.relation(pair),prior);
 active=b;persisted={...b};const newPair=adapter.pairFor(first.code);assert(newPair&&newPair.actor!==pair.actor);
 assert.equal(adapter.authority.relation(newPair).state,"missing");assert.equal(adapter.authority.relation(pair).state,"invalid");
 assert.equal(adapter.commit(event),"refused");assert.equal(writes,2);
 active=a;persisted={...a};assert.deepEqual(adapter.authority.relation(pair),prior);
 // A corrupt current row may not be silently reset or overwritten.
 const k=[...rows.keys()].find(k=>k.includes(encodeURIComponent(first.code)));assert(k);rows.set(k,"corrupt");
 assert.equal(adapter.authority.relation(pair).state,"invalid");assert(!new ResidentInvitations(adapter.authority).offer(current(pair),[q]));assert.equal(writes,2);
 console.log(JSON.stringify({seed:WORLD_SEED,profiles:[first.code,second.code],firstDelta:event.delta,secondDelta:secondEvent.delta,realWrites:writes}));
});
