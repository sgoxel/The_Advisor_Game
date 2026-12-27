import test from "node:test";
import assert from "node:assert/strict";
import {villages} from "../src/geography.ts";
import {WORLD_SEED} from "../src/config.ts";
import {tickAtLocalTime} from "../src/clock.ts";
import {residentAt,residentFoundationAt} from "../src/simulation.ts";
import {acceptedInvitationRelation,invitationRelationCodec,invitationRelationScope,ResidentInvitations,
 scoreInvitationAnswer,scoreNoticedIgnore,INVITATION_MAX_SAMPLE_GAP_MS,INVITATION_PAIR_COOLDOWN_TICKS,
 type InvitationObservation,type InvitationPair,type InvitationQuestion,type InvitationRelation} from "../src/resident-invitation.ts";
import {commitDefaultRelativeWorldDelta,readWorldDelta,type MutableDeltaStorage} from "../src/world-entity-delta.ts";

// Tiny original fixture: source authority, not a game content catalogue.
const q:InvitationQuestion={id:"day-duty",question:"Should we rush into the next task?",themes:["duty"],answers:[
 {id:"careful",text:"Consider the risks before you commit.",values:["prudence"],tone:"neutral"},
 {id:"curious",text:"I would rather find out what lies beyond the village.",values:["curiosity"],tone:"respectful"},
 {id:"social",text:"We should make time for each other.",values:["sociability"],tone:"neutral"},
]};
test("actual canonical outdoor resident and bounded invitation/relation contract",()=>{
 const place=villages[0],tick=tickAtLocalTime(2,17*3600,place.canonicalPosition.lon),
  target=residentAt(place,1,tick),actor=residentFoundationAt(place,3);
 assert(target.grounded&&!target.indoors,JSON.stringify({code:target.code,activity:target.activity,grounded:target.grounded,indoors:target.indoors}));
 assert(target.code!==actor.code);
 const pair:InvitationPair={campaign:"native-test-campaign",seed:WORLD_SEED,actor:actor.code,resident:target.code};
 const scope=invitationRelationScope(pair);assert(scope);
 const store=new Map<string,string>();
 const storage:MutableDeltaStorage={getItem:key=>store.get(key)??null,setItem:(key,value)=>{store.set(key,value);},removeItem:key=>{store.delete(key);}};
 const relation=(p:InvitationPair)=>readWorldDelta(storage,invitationRelationScope(p)!,invitationRelationCodec);
 // Native role/traits/mood/grounded are unmodified actual source. This unit's
 // renderer/clock observations are explicit simulated authority inputs, NOT a
 // claim of real rendered pixels, camera positions or LOS of these actors.
 const authority={currentActor:(p:InvitationPair)=>p.actor===actor.code&&p.campaign===pair.campaign&&p.seed===WORLD_SEED,
  resident:(code:string)=>code===target.code?target:undefined,relation};
 const initial:InvitationObservation={pair,tick,snapshotTick:tick,nowMs:1000,sampleAtMs:1000,
  playable:true,foreground:true,paused:false,rendered:true,visible:true,reachable:true,groundedPlayer:true,distanceM:2.25,levelGapM:.05};
 const make=()=>new ResidentInvitations(authority);
 const begun=()=>{const m=make(),p=m.offer(initial,[q]);assert(p);return {m,p,seen:{...initial,presentedKey:p.key}};};
 const {m,p,seen}=begun();
 assert.equal(p.question.id,q.id);
 assert.equal(make().offer(initial,[q])?.key,p.key);
 assert(!m.offer(initial,[q]));
 assert(!m.answer(initial,p.key,"careful"),"a never presented question cannot be answered/penalized");
 assert(!m.answer(seen,p.key,"missing-answer"),"content cannot invent an answer");
 const event=m.answer(seen,p.key,"careful");assert(event);
 const delta=scoreInvitationAnswer(target,q.answers[0]);
 assert.equal(delta,WORLD_SEED==="ADVISOR-0126-KERRAN"?1:-1,"same exact neutral prudence answer must differ by actual native profile");
 assert.equal(event.delta,delta);assert.equal(event.questionId,q.id);
 assert.equal(event.reaction,delta<0?"displeased":delta>0?"warm":"neutral");
 assert.equal(event.kind,"answer");assert(!m.answer(seen,p.key,"careful"));assert(!m.ignore(seen,p.key));
 assert(!acceptedInvitationRelation(pair,relation(pair),event,false));
 assert(!acceptedInvitationRelation(pair,relation(pair),{...event,delta:3},true));
 const after=acceptedInvitationRelation(pair,relation(pair),event,true);assert(after);
 assert.equal(after.score,delta);
 assert.equal(commitDefaultRelativeWorldDelta(storage,scope,invitationRelationCodec,undefined,after,true),"saved");
 const loaded=relation(pair);assert.deepEqual(loaded,{state:"present",value:after});
 assert(!acceptedInvitationRelation(pair,loaded,event,true),"reload cannot reapply the accepted event");
 assert(!make().offer(initial,[q]),"same pair cooldown enforced across reload");
 assert(!make().offer({...initial,tick:tick+1,snapshotTick:tick+1},[q]));
 assert.equal(relation({...pair,campaign:"different-campaign"}).state,"missing");
 assert.equal(relation({...pair,resident:actor.code+"/RESIDENT/2"}).state,"missing");
 assert(!acceptedInvitationRelation({...pair,campaign:"different-campaign"},{state:"missing"},event,true));
 assert(!acceptedInvitationRelation({...pair,resident:actor.code+"/RESIDENT/2"},{state:"missing"},event,true));
 assert(!invitationRelationCodec.decode({...after,score:101}));
 assert(!invitationRelationCodec.decode({...after,lastKey:"fake"}));
 assert(!invitationRelationCodec.decode({...after,unknown:true}));
 // Recreate same single relation at accepted later tick. Other pairs are not
 // written and wrong/corrupt current state cannot be used to reset history.
 const nextTick=tick+INVITATION_PAIR_COOLDOWN_TICKS;
 const next={...initial,tick:nextTick,snapshotTick:nextTick,nowMs:100_000,sampleAtMs:100_000};
 const fresh=make(),second=fresh.offer(next,[q]);assert(second&&second.key!==p.key);
 const secondEvent=fresh.ignore({...next,presentedKey:second.key},second.key);assert(secondEvent);
 assert.equal(secondEvent.delta,scoreNoticedIgnore(target));
 assert.equal(secondEvent.delta,WORLD_SEED==="ADVISOR-0126-KERRAN"?0:-1);
 const nextRelation=acceptedInvitationRelation(pair,loaded,secondEvent,true);assert(nextRelation);
 assert.equal(nextRelation.score,after.score+secondEvent.delta);
 assert(!acceptedInvitationRelation(pair,{state:"invalid"},secondEvent,true));
 assert.equal(commitDefaultRelativeWorldDelta(storage,scope,invitationRelationCodec,after,nextRelation,true),"saved");
 assert(!acceptedInvitationRelation(pair,relation(pair),event,true));
 assert(!acceptedInvitationRelation(pair,relation(pair),secondEvent,true));
 assert.equal(store.size,1,"one pair aggregate, no growth per exchange");
 // Independent fresh test state for sampled opportunity negatives.
 store.clear();
 for(const changed of [
  {paused:true},{foreground:false},{playable:false},{visible:false},{rendered:false},
  {reachable:false},{groundedPlayer:false},{distanceM:4},{levelGapM:2},{snapshotTick:tick-1},
  {sampleAtMs:1000-INVITATION_MAX_SAMPLE_GAP_MS-1}
 ]) {
  assert(!make().offer({...initial,...changed},[q]),JSON.stringify(changed));
  const a=begun();a.m.observe(a.seen);
  assert(!a.m.observe({...a.seen,...changed}));assert(!a.m.pending);
 }
 assert(!make().offer({...initial,pair:{...pair,resident:actor.code}},[q]));
 assert(!make().offer({...initial,pair:{...pair,campaign:"other"}},[q]));
 assert(!make().offer({...initial,pair:{...pair,resident:actor.code+"/RESIDENT/99"}},[q]));
 const none=begun();assert(!none.m.ignore(initial,none.p.key));
 assert(!none.m.observe({...none.seen,nowMs:1700,sampleAtMs:1700}));assert(!none.m.pending);
 const lost=begun();lost.m.observe(lost.seen);
 assert(!lost.m.observe({...lost.seen,presentedKey:undefined}));assert(!lost.m.pending);
 const frozen=begun();for(let i=0;i<32;i++){const now=1000+i*400;
  assert(!frozen.m.observe({...frozen.seen,nowMs:now,sampleAtMs:now}));}
 assert.equal(frozen.m.pending?.noticedMs,0,"no game-time advance, no timed-ignore opportunity");
 const repeat=begun();repeat.m.observe(repeat.seen);
  repeat.m.observe({...repeat.seen,nowMs:1400,tick:tick+9,snapshotTick:tick+9});
  assert.equal(repeat.m.pending?.noticedMs,0,"replayed displayed frame contributes zero opportunity time");
 const noticed=begun();let ignored;
 for(let i=0;i<=30;i++){const now=1000+i*400,current=tick+i*9;
  const result=noticed.m.observe({...noticed.seen,nowMs:now,sampleAtMs:now,tick:current,snapshotTick:current});
  if(i<30)assert(!result);else ignored=result;
 }
 assert(ignored);assert.equal(ignored.kind,"ignore");assert.equal(ignored.delta,scoreNoticedIgnore(target));
 assert(!noticed.m.pending);assert.equal(store.size,0,"domain observation never writes");
 console.log(JSON.stringify({seed:WORLD_SEED,code:target.code,name:target.name,role:target.role,tick,
  grounded:target.grounded,indoors:target.indoors,activity:target.activity,mood:target.mood,traits:target.traits,
  sameReply:q.answers[0].text,delta,ignore:ignored.delta}));
});
