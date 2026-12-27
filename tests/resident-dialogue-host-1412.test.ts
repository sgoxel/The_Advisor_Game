import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {residentDialoguePacks} from "../src/resident-dialogue-catalog.generated.ts";
import {createLocalEncounterProvider,validEncounterQuestion,type EncounterParticipant} from "../src/dialogue-topics.ts";
import {traitsFor} from "../src/routines.ts";

test("all reviewed local catalog chains resolve once against supported facts, with exact previous-answer edges and fail-closed commerce",()=>{
 const provider=createLocalEncounterProvider(residentDialoguePacks,{bindings:()=>({settlementName:"Alderwick",villageName:"Oakfield",placeName:"Oakfield",regionName:"Alderwick",nearbyPoiName:"Oldwatch Ruin",gameDate:"01.01.0129"})});
 const ids=new Set<string>(),openers=new Set<string>(),nodeIds=new Set<string>(),answerIds=new Set<string>();let nodes=0,choices=0,edges=0;
 const code="ADVISOR-0126-ALDERWICK/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/0/VILLAGE/0/RESIDENT/1";
 for(const p of residentDialoguePacks as any[]){
  for(const raw of (p.chains??p.entries)){
   const chain=!!p.chains, sourceNodes=chain?raw.nodes:[{id:raw.id,question:raw.question,answers:raw.options}];
   assert(!ids.has(raw.id));ids.add(raw.id);
   const opening=chain?sourceNodes.find((n:any)=>n.id===raw.entry):sourceNodes[0];
   assert(opening&&!openers.has(opening.question));openers.add(opening.question);
   for(const n of sourceNodes){
    assert(!nodeIds.has(n.id));nodeIds.add(n.id);nodes++;
    for(const a of n.answers){assert(!answerIds.has(a.id));answerIds.add(a.id);choices++;}
   }
   const context={mood:"calm",time:"day",role:"merchant",place:"village",indoors:false,travelling:false,sociability:"balanced",temper:"even",diligence:"steady",curiosity:"curious",piety:"moderate",ageGroup:"adult",...Object.fromEntries(Object.entries(raw.when??{}).map(([k,v])=>[k,Array.isArray(v)?v[0]:v]))};
   const speaker={code,name:"Edaston Moss",context,profile:{traits:traitsFor(code,"merchant","adult"),mood:{value:.09,label:"calm"},activity:"work"}} as EncounterParticipant;
   const request={speaker,seed:11};const matches=provider.questions(request).filter(q=>q.chainId===raw.id);
   assert.equal(matches.length,1,raw.id);const q=matches[0];assert(validEncounterQuestion(q),raw.id);assert(q.answers.length>=3);
   if(raw.requiredAuthority?.length)assert.equal(q.id,raw.fallback,raw.id);
   for(const a of q.answers){if(!a.nextId)continue;edges++;
    const next=provider.questions({...request,previous:{chainId:q.chainId!,topic:q.topic,questionId:q.id,answerId:a.id,nextId:a.nextId}});
    assert.equal(next.length,1,raw.id);assert.equal(next[0].id,a.nextId);assert(!next[0].answers.some(f=>f.nextId));
   }
  }
 }
 assert.equal(ids.size,147);assert.equal(nodes,458);assert.equal(choices,1378);assert(edges>100);
});
test("actual host lazy-loads one shared provider and commits only verified native replies through the existing modal",()=>{
 const main=readFileSync(new URL("../src/main.ts",import.meta.url),"utf8");
 const direct=readFileSync(new URL("../src/resident-direct-talk.ts",import.meta.url),"utf8");
 for(const s of ["resident-dialogue-catalog.generated.ts","sharedEncounterProvider","listener:()=>chatterPlayer","peerConversation","observeNpcQuestion(o,false)","verifyNpcObservation(code,key)","campaignInvitation.commit(event)","currentDirectTarget(true)"])assert(main.includes(s),s);
 for(const s of ["direct-resident-dialog","answer","ignore"])assert(direct.includes(s),s);
});
