import test from "node:test";
import assert from "node:assert/strict";
import {createAmbientLocalSpeech,localEnglishVoices,ambientSpeechVolume,type AmbientSpeechLine,type LocalSpeechDriver} from "../src/ambient-local-speech.ts";
type Voice={localService:boolean;lang:string;voiceURI:string;name:string};
const local:Voice={localService:true,lang:"en-GB",voiceURI:"local-en",name:"Device voice"};
const remote:Voice={localService:false,lang:"en-US",voiceURI:"remote-en",name:"Remote voice"};
const other:Voice={localService:true,lang:"tr-TR",voiceURI:"local-tr",name:"Other language"};
const fixture=()=>{
 let voices=[remote,other],busy=false,cancels=0;
 const calls:{text:string;voice:Voice;volume:number;events:Parameters<LocalSpeechDriver<Voice>["speak"]>[3]}[]=[];
 const adapter=createAmbientLocalSpeech<Voice>({
  voices:()=>voices,busy:()=>busy,speak(text,voice,volume,events){calls.push({text,voice,volume,events});return {cancel(){cancels++;}};}
 });
 return {adapter,calls,get cancels(){return cancels;},setVoices(v:Voice[]){voices=v;},setBusy(v:boolean){busy=v;}};
};
const turn=(window:number,suffix:string,audible=true,distanceM=2):AmbientSpeechLine=>({
 key:"a|b|"+window+":"+suffix,window,speakerCode:"a",text:"What would make that shelf useful?",audible,distanceM
});
test("no local English voice, no trusted gesture, busy queue or unknown distance: subtitle-only without later replay",()=>{
 const x=fixture(),s=x.adapter;
 assert.deepEqual(localEnglishVoices([remote,other,local]),[local]);
 s.setEnabled(true);assert.equal(s.unlock(false,true),false);assert.equal(s.unlock(true,false),false);
 s.update(turn(0,"0:opening"),true);assert.equal(x.calls.length,0);
 assert(s.unlock(true,true));x.setVoices([remote,local,other]);
 s.update(turn(0,"0:opening"),true);assert.equal(x.calls.length,0,"cannot replay an already observed turn on unlock");
 x.setVoices([remote,other]);s.update(turn(0,"0:reply"),true);assert.equal(x.calls.length,0);
 x.setVoices([remote,local,other]);s.update(turn(0,"0:reply"),true);assert.equal(x.calls.length,0,"voice-list change cannot replay");
 x.setBusy(true);s.update(turn(1,"0:opening"),true);assert.equal(x.calls.length,0);
 x.setBusy(false);s.update(turn(1,"0:opening"),true);assert.equal(x.calls.length,0);
 s.update(turn(1,"0:reply",true,NaN),true);assert.equal(x.calls.length,0);
 s.update(turn(1,"1:opening",true,5.01),true);assert.equal(x.calls.length,0);
 s.update(turn(1,"1:reply",true,2),true);
 assert.equal(x.calls.length,1);assert.equal(x.calls[0].voice,local);assert.equal(x.calls[0].text,turn(1,"1:reply").text);
 assert.equal(x.calls[0].volume,ambientSpeechVolume(2));assert(ambientSpeechVolume(1)>ambientSpeechVolume(4));
});
test("one utterance per exact line, cancel on leave, pause, mute, new turn and disposal; stale callbacks cannot affect current voice",()=>{
 const x=fixture(),s=x.adapter;s.setEnabled(true);s.unlock(true,true);x.setVoices([local,remote]);
 const a=turn(1,"0:opening");s.update(a,true);s.update(a,true);assert.equal(x.calls.length,1);
 x.calls[0].events.started();assert.equal(s.evidence().started,1);
 s.update({...a,audible:false},true);assert.equal(x.cancels,1);assert.equal(s.evidence().activeKey,null);
 s.update(a,true);assert.equal(x.calls.length,1,"same turn after listener returns is consumed");
 const b=turn(1,"0:reply");s.update(b,true);assert.equal(x.calls.length,2);
 x.calls[0].events.finished(false);assert.equal(s.evidence().activeKey,b.key,"stale end must not clear newer speech");
 s.update(b,false);assert.equal(x.cancels,2);s.update(b,true);assert.equal(x.calls.length,2);
 const c=turn(1,"1:opening");s.update(c,true);s.setEnabled(false);assert.equal(x.cancels,3);
 s.setEnabled(true);s.update(c,true);assert.equal(x.calls.length,3);
 const d=turn(1,"1:reply");s.update(d,true);assert.equal(x.calls.length,4);
 const e=turn(2,"0:opening");s.update(e,true);assert.equal(x.cancels,4);assert.equal(x.calls.length,5);
 s.pause();assert.equal(x.cancels,5);s.update(e,true);assert.equal(x.calls.length,5);
 s.update(a,true);assert.equal(x.calls.length,5,"rewound window is not replayed");
 const f=turn(2,"0:reply");s.update(f,true);s.dispose();assert.equal(x.cancels,6);
 s.update(turn(3,"0:opening"),true);assert.equal(x.calls.length,6);
});
test("one bounded window ledger never clears on temporary absence; actual end is not a repeat",()=>{
 const x=fixture(),s=x.adapter;s.setEnabled(true);s.unlock(true,true);x.setVoices([local]);
 const a=turn(3,"0:opening");s.update(a,true);x.calls[0].events.finished(false);
 s.update(undefined,false);s.update(a,true);assert.equal(x.calls.length,1);
 for(let i=0;i<40;i++){const l=turn(3,"overflow"+i);s.update(l,false);}
 s.update(turn(3,"new-overflow"),true);assert.equal(x.calls.length,1,"bounded ledger refuses further turns in same window");
 s.update(turn(4,"0:opening",false),true);s.update(turn(4,"0:opening",true),true);
 assert.equal(x.calls.length,1,"initially out of range is not replayed");
 s.update(turn(4,"0:reply"),true);assert.equal(x.calls.length,2);
 assert.equal(s.evidence().finished,1);s.dispose();
});
