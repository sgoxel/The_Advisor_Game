import test from "node:test";
import assert from "node:assert/strict";
import {Conversation,peerDialogueParticipant,type AdvisorFacts} from "../src/advisor-dialogue.ts";
import {matchesWhen,createLocalEncounterProvider,LocalReactionCooldown,type LocalGateReactionFacts,type EncounterProvider,type EncounterQuestion,type EncounterRequest} from "../src/dialogue-topics.ts";
import {acceptedInvitationRelation,campaignPlayerActor,invitationRelationScope,type InvitationObservation} from "../src/resident-invitation.ts";
import {chatterPlanFor,createAmbientChatter,chatterReadMs,CHATTER_REPLY_BEAT_MS,projectChatterListener,chatterListenerNear,CHATTER_MAX_LISTENER_DISTANCE_M} from "../src/ambient-chatter.ts";
import {traitsFor} from "../src/routines.ts";
import {residentApproachAdmitted,sameResidentApproach,residentApproachChanged,type ResidentApproachObservation} from "../src/resident-direct-talk.ts";
import {residentGpuHitAllows} from "../src/resident-gpu-pick.ts";
import type {Resident} from "../src/simulation.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M,sourceToLonLat} from "../src/planet.ts";

// Known native profile codes from the two earlier canonical source witnesses.
// This focused integration test explicitly simulates the renderer/authority
// and contextual work state; prior native source tests verify real grounded
// positions and profile signs separately. No live-pixel claim.
const seed="ADVISOR-0126-ALDERWICK";
const prefix=seed+"/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/0/VILLAGE/0";
const maker=(index:number,name:string,role:Resident["role"],activity:Resident["activity"]):Resident=>{
 const code=prefix+"/RESIDENT/"+index;
 return {code,name,role,activity,grounded:true,indoors:false,traits:traitsFor(code,role,"adult"),mood:{value:.09,label:"calm"},ageGroup:"adult"} as Resident;
};
const resident=maker(1,"Edaston Moss","merchant","work"),actor=maker(3,"Berriston Ashley","farmer","rest");
const factsFor=(r:Resident):AdvisorFacts=>({name:r.name,role:r.role,settlement:"Alderwick",homeName:"my house",workName:"my workplace",
 task:"work",activity:r.activity,activityKey:r.activity,indoors:r.indoors,mood:r.mood.label,moodValue:r.mood.value,clockLabel:"10:00",daylightPhase:"day",
 travelling:false,knownPlaces:[],knownPeople:[],characterCode:r.code,personality:r.traits.personality,placeKind:"village",region:"these lands"});
const participants=[peerDialogueParticipant(resident,factsFor(resident))!,peerDialogueParticipant(actor,factsFor(actor))!];
const root:EncounterQuestion={id:"market-work-entry",chainId:"market-work",topic:"work",question:"What brings you here today?",themes:["prudence"],answers:[
 {id:"cost",text:"Could you tell me the cost?",values:["prudence"],tone:"neutral",nextId:"market-work-detail",reactions:{warm:"Of course.",neutral:"Let us be clear.",displeased:"That depends."}},
 {id:"need",text:"I am looking for something useful.",values:["pragmatism"],tone:"neutral",nextId:"market-work-detail"},
 {id:"ask",text:"Can you tell me a little more?",values:["curiosity"],tone:"respectful",nextId:"market-work-detail"},
]};
const second:EncounterQuestion={id:"market-work-detail",chainId:"market-work",topic:"work",question:"What kind of goods are you looking for? I have no price to quote.",answers:[
 {id:"clothing",text:"Something warm to wear.",values:["prudence"],tone:"respectful"},
 {id:"food",text:"Something for supper.",values:["pragmatism"],tone:"neutral"},
 {id:"think",text:"I need a little time to think.",values:["curiosity"],tone:"neutral"},
],ignored:{warm:"No hurry.",neutral:"As you wish.",displeased:"I have other things to do."}};
const requests:EncounterRequest[]=[];
let mode:"good"|"wrong-chain"|"wrong-topic"|"third-turn"|"drift"="good";
const provider:EncounterProvider={questions(request){requests.push(request);
 if(mode==="drift")return [];
 if(!request.previous){return matchesWhen(undefined,request.speaker.context)?[root]:[];}
 if(mode==="wrong-chain")return [{...second,chainId:"unrelated-chain"}];
 if(mode==="wrong-topic")return [{...second,topic:"home"}];
 if(mode==="third-turn")return [{...second,answers:second.answers.map(a=>({...a,nextId:"market-work-third"}))}];
 return [second];
}};
const pair={campaign:"shared-peer-test",seed,actor:actor.code,resident:resident.code};
const observation:InvitationObservation={pair,tick:100,snapshotTick:100,nowMs:1000,sampleAtMs:1000,playable:true,foreground:true,paused:false,rendered:true,visible:true,
 reachable:true,groundedPlayer:true,distanceM:2,levelGapM:0};
const conversation=()=>new Conversation({provider,factsFor,authority:{
 currentActor:p=>p.actor===actor.code&&p.resident===resident.code&&p.seed===seed&&p.campaign===pair.campaign,
 resident:code=>code===resident.code?resident:code===actor.code?actor:undefined,relation:()=>({state:"missing"})
}});

test("existing Conversation owns one linked peer flow, actual displayed next key, and one terminal relation proposal",()=>{
 mode="good";requests.length=0;
 const c=conversation(),p=c.offerNpcQuestion(observation);assert(p);
 assert.equal(p.question.id,root.id);assert.equal(p.turn,0);
 const offered=c.answerNpcQuestion({...observation,presentedKey:p.promptKey},p.key,"cost");
 assert(offered?.state==="followup");const next=offered.pending;
 assert.equal(next.key,p.key);assert.notEqual(next.promptKey,p.promptKey);assert.equal(next.question.id,second.id);assert.equal(next.turn,1);
 assert.equal(requests.at(-1)?.previous?.answerId,"cost");assert.equal(requests.at(-1)?.previous?.nextId,second.id);
 assert(!c.answerNpcQuestion({...observation,presentedKey:p.promptKey},p.key,"clothing"),"old displayed key cannot authorize a new turn");
 const receipt=c.answerNpcQuestion({...observation,presentedKey:next.promptKey},p.key,"clothing");
 assert(receipt?.state==="terminal");
 assert.equal(receipt.consequence.questionId,root.id);assert.equal(receipt.consequence.firstAnswerId,"cost");assert.equal(receipt.consequence.answerId,"clothing");
 assert(Math.abs(receipt.consequence.delta)<=3);assert(!c.pendingNpcQuestion);
 const relation=acceptedInvitationRelation(pair,{state:"missing"},receipt.consequence,true);assert(relation);
 assert(!acceptedInvitationRelation(pair,{state:"present",value:relation},receipt.consequence,true));
 assert(!c.answerNpcQuestion({...observation,presentedKey:next.promptKey},p.key,"clothing"));
 // Ordinary existing Advisor conversation remains a distinct authority mode
 // using the SAME class. No peer provider writes Advisor trust.
 assert.equal(new Conversation().ask("How do you feel?",factsFor(resident)).state,"answered");
});

test("explicit previous branch cannot change chain/topic, add a third turn or settle after context loss",()=>{
 for(const bad of ["wrong-chain","wrong-topic","third-turn"] as const){
  mode=bad;const c=conversation(),p=c.offerNpcQuestion(observation);assert(p);
  assert(!c.answerNpcQuestion({...observation,presentedKey:p.promptKey},p.key,"cost"));
  assert.equal(c.pendingNpcQuestion?.turn,0);
 }
 mode="good";const c=conversation(),p=c.offerNpcQuestion(observation)!;
 const next=c.answerNpcQuestion({...observation,presentedKey:p.promptKey},p.key,"cost");assert(next?.state==="followup");
 mode="drift";assert(!c.answerNpcQuestion({...observation,presentedKey:next.pending.promptKey},p.key,"clothing"));assert(!c.pendingNpcQuestion);
 mode="good";const away=conversation(),a=away.offerNpcQuestion(observation)!;
 const b=away.answerNpcQuestion({...observation,presentedKey:a.promptKey},a.key,"cost");assert(b?.state==="followup");
 assert(!away.ignoreNpcQuestion({...observation,presentedKey:b.pending.promptKey,visible:false},a.key));assert(!away.pendingNpcQuestion);
});

class FakeElement{
 children:FakeElement[]=[];ownerDocument={createElement:()=>new FakeElement()};dataset:Record<string,string>={};
 style={transform:"",setProperty(){}};clientWidth=800;offsetWidth=100;offsetHeight=30;hidden=false;textContent="";parent?:FakeElement;
 append(...children:FakeElement[]){for(const c of children){c.parent=this;this.children.push(c);}}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(c=>c!==this);}
 replaceChildren(){this.children=[];}
}
test("same linked content animates the existing single ambient pair bubble, cancels changed context",()=>{
 mode="good";
 const actors=participants.map((p,i)=>({code:p.code,name:p.name,role:"resident",x:i*2,z:0,y:0,screenX:100+i*70,screenY:170,visible:()=>true,encounterParticipant:()=>p}));
 const plan=chatterPlanFor(actors[0],actors[1],0,provider);
 assert(plan.encounter?.continuation&&plan.continuation);
 assert.equal(plan.line.text,root.question);assert(root.answers.some(a=>a.text===plan.reply.text));
 assert(plan.continuation.line.text.includes(second.question));assert(second.answers.some(a=>a.text===plan.continuation!.reply.text));
 assert.deepEqual(chatterPlanFor(actors[1],actors[0],0,provider),plan);
 const rootEl=new FakeElement(),c=createAmbientChatter(rootEl as unknown as HTMLElement,{encounterProvider:provider});
 let now=0;c.update(now,0,actors);const bubble=rootEl.children[0];
 assert.equal(bubble.children[1].textContent,plan.line.text);
 const step=()=>{now+=chatterReadMs(bubble.children[1].textContent);c.update(now,0,actors);assert.equal(c.mounted,0);
  now+=CHATTER_REPLY_BEAT_MS;c.update(now,0,actors);assert.equal(c.mounted,1);};
 step();assert.equal(bubble.children[1].textContent,plan.reply.text);
 step();assert.equal(bubble.children[1].textContent,plan.continuation.line.text);assert.equal(rootEl.children.length,1);
 step();assert.equal(bubble.children[1].textContent,plan.continuation.reply.text);
 now+=chatterReadMs(bubble.children[1].textContent);c.update(now,0,actors);assert.equal(rootEl.children.length,0);
 // Same exact pair/current frame but no longer eligible contextual provider:
 // the first reply can finish, never an unrelated second question.
 const fresh=new FakeElement(),d=createAmbientChatter(fresh as unknown as HTMLElement,{encounterProvider:provider});
 d.update(0,0,actors);const n=fresh.children[0],end=chatterReadMs(n.children[1].textContent);
 d.update(end,0,actors);d.update(end+CHATTER_REPLY_BEAT_MS,0,actors);
 mode="drift";d.update(end+CHATTER_REPLY_BEAT_MS+chatterReadMs(n.children[1].textContent),0,actors);
 assert.equal(fresh.children.length,0);
});

test("authored catalog shares exact condition/node data and cannot turn unverified bindings into an offer or price",()=>{
 const rawReactions={welcomed:"Of course.",neutral:"I see.",disliked:"We can leave it here."};
 const node=(id:string,question:string,needs:string[],answers:readonly {id:string;text:string;values:readonly string[];tone:string;nextId?:string}[])=>({
  id,question,requiredBindings:needs,answers:answers.map(a=>({id:a.id,text:a.text,values:a.values,tone:a.tone,next:a.nextId,npcReactions:rawReactions})),
  observedIgnore:{npcReactions:rawReactions,trigger:"current-question-observed-unanswered-only"}
 });
 const generic={id:"market-work",topic:"work",when:{role:"trader"},requiredAuthority:[],maxQuestionTurns:2,entry:root.id,fallback:"generic-fallback",
  nodes:[node(root.id,root.question,[],root.answers),node(second.id,second.question,[],second.answers),node("generic-fallback","Care for a conversation?",[],second.answers)]};
 const sale={...generic,id:"sale-offer",entry:"sale-offer-start",fallback:"sale-offer-fallback",
  requiredAuthority:["current-native-trader-listing","seller-can-offer-this-listing","item-currently-available"],
  nodes:[node("sale-offer-start","Would you like to buy {itemName} for {price}?",["itemName","price"],second.answers),
   node("sale-offer-fallback","Are you looking around today?",[],second.answers)]};
 const request={speaker:participants[0],listener:participants[1],seed:11};
 // Explicit adversarial content/host mock, not actual stock. A binding string
 // alone must NEVER authorize current listing or quote.
 const p=createLocalEncounterProvider([{chains:[generic,sale]}],{bindings:()=>({itemName:"unverified cloak",price:"999 coins"})});
 const questions=p.questions(request);assert.equal(questions.length,2);
 assert(questions.some(q=>q.id==="sale-offer-fallback"));assert(!JSON.stringify(questions).includes("unverified cloak"));assert(!JSON.stringify(questions).includes("999 coins"));
 const opening=questions.find(q=>q.id===root.id)!;assert(opening.answers.every(a=>a.nextId===second.id));
 const prev={chainId:"market-work",topic:"work" as const,questionId:root.id,answerId:root.answers[0].id,nextId:second.id};
 assert.deepEqual(p.questions({...request,previous:prev}).map(q=>q.id),[second.id]);
 assert.deepEqual(p.questions({...request,previous:{...prev,answerId:"unselected"}}),[]);
 assert.deepEqual(p.questions({...request,previous:{...prev,chainId:"sale-offer"}}),[]);
 assert.deepEqual(p.questions({...request,speaker:participants[1]}),[],"farmer is not current trader context");
 const onlyTwo={...generic,id:"too-few",nodes:generic.nodes.map(n=>({...n,answers:n.answers.slice(0,2)}))};
 assert.deepEqual(createLocalEncounterProvider([{chains:[onlyTwo]}]).questions(request),[],"no gate weakening for 2-option source");
});

test("current NPC pair and already-spoken prior turn survive 128-tick buckets while actual listener enters/leaves range",()=>{
 mode="good";requests.length=0;
 const actors=participants.map((p,i)=>({code:p.code,name:p.name,role:"resident",x:i*2,z:0,y:36,screenX:100+i*70,screenY:170,visible:()=>true,encounterParticipant:()=>p}));
 // Projection from a real source coordinate, same ENU metre convention the
 // renderer uses. Listener motion is explicit CPU evidence, not live FPS/audio.
 const frame=new LocalRenderFrame(-48949.06789251967,11610.278793849777);
 const playerAt=(x:number,z:number,y=36)=>{const world=frame.renderToSource(x/M,z/M);
  return projectChatterListener(frame,{...sourceToLonLat(world.x,world.z),elevation:y});};
 const near=playerAt(1,0)!;assert(Math.abs(near.x-1)<.001&&Math.abs(near.z)<.001&&Math.abs(near.y-36)<1e-8);
 assert(actors.every(a=>chatterListenerNear(a,near)));
 assert(!chatterListenerNear(actors[0],playerAt(CHATTER_MAX_LISTENER_DISTANCE_M+.5,0)));
 assert(!chatterListenerNear(actors[0],playerAt(0,0,37.5)));
 assert(!chatterListenerNear({...actors[0],y:undefined},near));
 const far=playerAt(20,0)!;let listener=near;
 const rootEl=new FakeElement(),c=createAmbientChatter(rootEl as unknown as HTMLElement,{encounterProvider:provider,listener:()=>listener});
 const original=chatterPlanFor(actors[0],actors[1],127,provider);assert(original.continuation);
 const count=requests.length;c.update(0,127,actors);const bubble=rootEl.children[0],key=bubble.dataset.bubbleKey;
 const mountedRequests=requests.length;assert(mountedRequests>count);assert.equal(c.mounted,1);
 const opening={...c.speechLine!};assert.equal(opening.key,key+":0:opening");assert.equal(opening.window,original.window);
 assert.equal(opening.text,original.line.text);assert.equal(opening.speakerCode,original.line.speakerCode);
 assert.equal(opening.audible,true);assert(Math.abs(opening.distanceM!-1)<.002);

 listener=far;c.update(100,128,actors);assert.equal(c.mounted,0);assert.equal(rootEl.children[0],bubble);assert.equal(bubble.dataset.bubbleKey,key);assert.equal(c.presentation.suspended,false);
 assert.equal(c.speechLine?.key,opening.key);assert.equal(c.speechLine?.audible,false);assert.equal(c.speechLine?.distanceM,undefined);
 listener=near;c.update(200,256,actors);assert.equal(c.mounted,1);assert.equal(bubble.children[1].textContent,original.line.text);assert.equal(requests.length,mountedRequests,"listener entry cannot reselect a conversation");
 assert.equal(c.speechLine?.key,opening.key);assert.equal(c.speechLine?.audible,true);assert.equal(c.speechLine?.window,opening.window);
 let now=chatterReadMs(original.line.text);c.update(now,300,actors);assert.equal(c.mounted,0);assert.equal(c.speechLine,undefined);
 now+=CHATTER_REPLY_BEAT_MS;c.update(now,600,actors);assert.equal(bubble.children[1].textContent,original.reply.text);
 assert.equal(c.speechLine?.key,key+":0:reply");assert.equal(c.speechLine?.text,original.reply.text);assert.equal(c.speechLine?.audible,true);
 listener=far;c.update(now+20,700,actors);assert.equal(c.mounted,0);assert.equal(c.presentation.suspended,false);
 now+=chatterReadMs(original.reply.text);c.update(now,900,actors);assert.equal(c.mounted,0);assert.equal(bubble.dataset.bubbleKey,key);
 const continuationRequests=requests.slice(mountedRequests);
 assert(continuationRequests.some(r=>r.previous?.questionId===original.encounter!.question.id&&r.previous.answerId===original.encounter!.answer.id&&r.previous.nextId===original.encounter!.continuation!.question.id));
 now+=CHATTER_REPLY_BEAT_MS;c.update(now,1024,actors);assert.equal(c.mounted,0);assert.equal(bubble.children[1].textContent,original.continuation.line.text);
 assert.equal(c.speechLine?.key,key+":1:opening");assert.equal(c.speechLine?.audible,false);assert.equal(c.speechLine?.text,original.continuation.line.text);
 listener=near;c.update(now+50,1200,actors);assert.equal(c.mounted,1);assert.equal(rootEl.children[0],bubble);assert.equal(bubble.dataset.bubbleKey,key);
 assert.equal(bubble.children[1].textContent,original.continuation.line.text,"held authored next turn, no independent bucket sample");
 assert.equal(c.speechLine?.key,key+":1:opening");assert.equal(c.speechLine?.audible,true);assert.equal(c.speechLine?.window,opening.window);
 now+=chatterReadMs(original.continuation.line.text);c.update(now,1600,actors);now+=CHATTER_REPLY_BEAT_MS;c.update(now,1850,actors);
 assert.equal(bubble.children[1].textContent,original.continuation.reply.text);
 assert.equal(c.speechLine?.key,key+":1:reply");assert.equal(c.speechLine?.text,original.continuation.reply.text);
 now+=chatterReadMs(original.continuation.reply.text);c.update(now,2100,actors);assert.equal(rootEl.children.length,0);assert.equal(c.speechLine,undefined);
});

test("first-class campaign player uses exact reserved principal and host observation, never fake resident/Advisor trust",()=>{
 mode="good";requests.length=0;
 const player={campaign:pair.campaign,seed,actor:campaignPlayerActor(seed,pair.campaign),actorKind:"campaign-player" as const,resident:resident.code};
 const issued=new WeakSet<object>();let actorLookup=0;
 const authority={currentActor:(p:typeof player)=>p.actor===player.actor&&p.campaign===player.campaign&&p.actorKind==="campaign-player",
  currentObservation:(o:InvitationObservation)=>issued.has(o),resident:(code:string)=>{if(code===player.actor)actorLookup++;return code===resident.code?resident:undefined;},
  relation:()=>({state:"missing" as const})};
 const c=new Conversation({provider,factsFor,authority});
 const o={...observation,pair:player};
 assert(!c.offerNpcQuestion(o),"unissued DOM-shaped observation rejected");
 issued.add(o);const q=c.offerNpcQuestion(o);assert(q);assert.equal(actorLookup,0);
 const req=requests.at(-1)!;assert.equal(req.listener,undefined);assert.deepEqual(req.actorPrincipal,{kind:"campaign-player",code:player.actor});
 const seen={...o,presentedKey:q.promptKey};assert(!c.answerNpcQuestion(seen,q.key,"cost"),"unissued reply cannot advance");
 // Failure cancels the old pending; new canonical host starts with its own receipt.
 const secondC=new Conversation({provider,factsFor,authority});const nextO={...o,nowMs:2000,sampleAtMs:2000};issued.add(nextO);
 const first=secondC.offerNpcQuestion(nextO)!;const accepted={...nextO,presentedKey:first.promptKey};issued.add(accepted);
 const turn=secondC.answerNpcQuestion(accepted,first.key,"cost");assert(turn?.state==="followup");
 const final={...nextO,presentedKey:turn.pending.promptKey};issued.add(final);
 const result=secondC.answerNpcQuestion(final,first.key,"clothing");assert(result?.state==="terminal");
 assert.equal(actorLookup,0);assert(invitationRelationScope(player));assert(acceptedInvitationRelation(player,{state:"missing"},result.consequence,true));
 assert(!acceptedInvitationRelation({...player,actorKind:"resident"},{state:"missing"},result.consequence,true));
 const bad={...player,actor:"fps-player"};assert(!invitationRelationScope(bad));
 const noGate=new Conversation({provider,factsFor,authority:{...authority,currentObservation:undefined}});
 assert(!noGate.offerNpcQuestion(nextO));
});
test("a modal can remain open during continuous current evidence without timed ignore, and a discrete clock only counts confirmed opportunity",()=>{
 mode="good";const c=conversation(),p=c.offerNpcQuestion(observation)!;const shown={...observation,presentedKey:p.promptKey};
 assert(!c.observeNpcQuestion(shown,false));
 for(let i=1;i<=60;i++){const now=observation.nowMs+i*200,tick=observation.tick+Math.floor(i/5)*24;
  assert(!c.observeNpcQuestion({...shown,nowMs:now,sampleAtMs:now,tick,snapshotTick:tick},false));}
 assert.equal(c.pendingNpcQuestion?.noticedMs,12_000);
 const now=observation.nowMs+12_100,tick=observation.tick+288;
 const result=c.observeNpcQuestion({...shown,nowMs:now,sampleAtMs:now,tick,snapshotTick:tick},true);
 assert(result&&result.kind==="ignore");
 const reader=conversation(),q=reader.offerNpcQuestion(observation)!;
 for(let i=0;i<=20;i++){const t=observation.tick+Math.floor(i/5)*24,n=observation.nowMs+i*200;
  assert(!reader.observeNpcQuestion({...observation,presentedKey:q.promptKey,tick:t,snapshotTick:t,nowMs:n,sampleAtMs:n},false));}
 const reply=reader.answerNpcQuestion({...observation,presentedKey:q.promptKey,tick:observation.tick+96,snapshotTick:observation.tick+96,nowMs:5100,sampleAtMs:5100},q.key,"cost");
 assert(reply?.state==="followup","ordinary multi-second modal reading must not expire the exact question");
});


test("1494 shared observed gate greeting works for actual player and resident pair, no fabricated familiarity",()=>{
 const guard=maker(7,"Guard","guard","guard"),speaker=peerDialogueParticipant(guard,factsFor(guard))!,other=participants[1];
 const player={kind:"campaign-player" as const,code:campaignPlayerActor(seed,"greeting-test")};
 let facts:LocalGateReactionFacts|undefined={speakerCode:speaker.code,listenerCode:player.code,channel:"player",actualDuty:true,observed:true,relationship:undefined};
 const p=createLocalEncounterProvider([],{contextual:()=>facts});
 const direct={speaker,actorPrincipal:player,seed:1};
 assert.equal(p.contextual?.(direct)?.question,"Greetings. Keep safe.");
 assert.equal(p.questions(direct)[0]?.contextualEvent,"nearby-gate-duty");
 facts={...facts,relationship:20};
 assert.equal(p.contextual?.(direct)?.question,"Good to see you. Take care.");
 facts={...facts,listenerCode:other.code,channel:"resident",relationship:undefined};
 const plan=Conversation.planAmbient(speaker,other,p,2);
 assert.equal(plan?.questionText,"Greetings. Keep safe.");
 assert.ok(plan?.answerText);
 assert.equal(p.contextual?.(direct),undefined);
 const npc={speaker,listener:other,seed:2};
 for(const invalid of [{...facts,actualDuty:false},{...facts,observed:false},{...facts,speakerCode:other.code},{...facts,listenerCode:player.code}]){
   facts=invalid as LocalGateReactionFacts;assert.equal(p.contextual?.(npc),undefined);
 }
 facts={speakerCode:speaker.code,listenerCode:other.code,channel:"resident",actualDuty:true,observed:true,relationship:undefined};
 assert.equal(p.contextual?.({...npc,speaker:{...speaker,context:{...speaker.context,indoors:true}}}),undefined);
 assert.equal(p.contextual?.({...npc,speaker:{...speaker,profile:{...speaker.profile,activity:"rest"}}}),undefined);
 assert.equal(p.contextual?.({...npc,speaker:{...speaker,context:{...speaker.context,travelling:true}}}),undefined);
});
test("1494 observed reaction cache is bounded, per pair and expires without unseen writes",()=>{
 const cooldown=new LocalReactionCooldown();
 assert.equal(cooldown.available("guard","player",10),true);
 assert.equal(cooldown.available("guard","player",10),true); // checking is not admission
 assert.equal(cooldown.mark("guard","player",10),true);
 assert.equal(cooldown.available("guard","player",3609),false);
 assert.equal(cooldown.mark("guard","other",10),true);
 for(let i=0;i<30;i++)assert.equal(cooldown.mark("guard","npc-"+i,10),true);
 assert.equal(cooldown.available("guard","new",10),false);
 assert.equal(cooldown.available("guard","player",3610),true);
 assert.equal(cooldown.available("guard","guard",3610),false);
});


test("1494 off-center current approach needs actual near body, duty and native sight",()=>{
 const guard=maker(7,"Guard","guard","guard"),actor={},session={},p={x:2.5,y:0,z:0},camera={x:0,y:0,z:0};
 const o:ResidentApproachObservation={current:guard,code:guard.code,actor,session,tick:10,atMs:100,rendered:p,authority:p,camera,
  yaw:0,pitch:0,pixel:{x:220,y:310},rendererRevision:1,duty:true,drawable:true,grounded:true,bodyVisible:true,nativeClear:true,structuralClear:true};
 // Actor body appears off-center, not at the 1280x720 crosshair.
 assert(residentApproachAdmitted(o));
 const after={...o,tick:12,atMs:200};assert(sameResidentApproach(o,after));
 for(const invalid of [{...o,bodyVisible:false},{...o,nativeClear:false},{...o,structuralClear:false},{...o,duty:false},
   {...o,grounded:false},{...o,drawable:false},{...o,current:{...guard,indoors:true}},
   {...o,current:{...guard,activity:"rest" as const}},{...o,current:{...guard,role:"farmer" as const}},
   {...o,rendered:{x:3.51,y:0,z:0},authority:{x:3.51,y:0,z:0}},
   {...o,authority:{x:3.3,y:0,z:0}},{...o,selfCode:guard.code}]){
  assert(!residentApproachAdmitted(invalid));
 }
 for(const invalid of [{...after,actor:{}},{...after,session:{}},{...after,rendererRevision:2},{...after,atMs:601},
   {...after,tick:9},{...after,code:actor.toString()},{...after,pixel:{x:240,y:310}},
   {...after,camera:{x:.11,y:0,z:0}},{...after,nativeClear:false}]){
  assert(!sameResidentApproach(o,invalid));
 }
 assert(!residentApproachChanged(o,o));assert(residentApproachChanged(o,{...o,camera:{x:.11,y:0,z:0}}));
 assert(residentApproachChanged(o,{...o,actor:{}}));assert(residentApproachChanged(o,{...o,rendererRevision:2}));
});
test("1494 automatic approach requires exact actor pixel; padding or foreground cannot pass",()=>{
 const own={},foreign={},d=-3;
 // Ordinary accessible click fallback is untouched; an automatic reaction
 // has no user tap and cannot claim its 44px padded actor.
 assert(residentGpuHitAllows(d,d,[own],[own],[]));
 assert(!residentGpuHitAllows(d,d,[own],[own],[],null,false,true));
 assert(!residentGpuHitAllows(d,d,[own],[own],[foreign],null,false,true));
 assert(!residentGpuHitAllows(d,d,[own],[own],[own],-2,false,true));
 assert(!residentGpuHitAllows(d,d,[own],[own],[own],null,true,true));
 assert(residentGpuHitAllows(d,d,[own],[own],[own],-6,false,true));
});
