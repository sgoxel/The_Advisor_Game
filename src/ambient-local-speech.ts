/** Optional device-local speech for an EXISTING ambient line receipt.
 * No dialogue generation, web service, fetch, default voice, or audio queue.
 * Web Speech localService is the user agent's local/remote distinction:
 * https://webaudio.github.io/web-speech-api/#dom-speechsynthesisvoice-localservice
 * An explicit on-device compatible voice is mandatory. No positional audio
 * claim: volume is sampled from the current physical listener distance once.
 */
export type AmbientSpeechLine=Readonly<{
 key:string;window:number;speakerCode:string;text:string;audible:boolean;distanceM?:number;
}>;
type Voice=Pick<SpeechSynthesisVoice,"localService"|"lang"|"voiceURI"|"name">;
type Playback={cancel:()=>void};
type SpeechEvents={started:()=>void;finished:(failed:boolean)=>void};
export type LocalSpeechDriver<V extends Voice>={
 voices:()=>readonly V[];busy:()=>boolean;
 speak:(text:string,voice:V,volume:number,events:SpeechEvents)=>Playback|undefined;
};
const MAX_DISTANCE_M=5,MAX_TEXT_LENGTH=400,MAX_TURNS_PER_WINDOW=32;
const LANGUAGE=/^en(?:[-_]|$)/i;
export const AMBIENT_LOCAL_VOICE_KEY="advisor-local-npc-voice-v1";
function voiceOrder(a:Voice,b:Voice){
 const x=a.lang+"\0"+a.voiceURI+"\0"+a.name,y=b.lang+"\0"+b.voiceURI+"\0"+b.name;
 return x<y?-1:x>y?1:0;
}
export function localEnglishVoices<V extends Voice>(voices:readonly V[]){
 return voices.filter(v=>v.localService===true&&typeof v.lang==="string"&&LANGUAGE.test(v.lang)).sort(voiceOrder);
}
function speakerHash(code:string){
 let h=2166136261;for(let i=0;i<code.length;i++)h=Math.imul(h^code.charCodeAt(i),16777619);
 return h>>>0;
}
export function ambientSpeechVolume(distanceM:number){
 return Number.isFinite(distanceM)&&distanceM>=0&&distanceM<=MAX_DISTANCE_M?.12+.56*(1-distanceM/MAX_DISTANCE_M):0;
}
/** One current own utterance, bounded exact-window deduplication. A real
 * future turn can be spoken; an already observed turn can never be replayed
 * after leaving range, losing tracking, muting or unlocking. Earlier fantasy
 * windows are never replayed on a clock rewind. */
export function createAmbientLocalSpeech<V extends Voice>(driver?:LocalSpeechDriver<V>){
 let enabled=false,unlocked=false,disposed=false,latestWindow=-Infinity;
 const seen=new Set<string>();
 let live:{key:string;generation:number;playback?:Playback}|undefined,generation=0;
 let requested=0,started=0,finished=0,failed=0,canceled=0;
 const cancel=()=>{
  if(!live)return;
  const prior=live;live=undefined;generation++;canceled++;
  try{prior.playback?.cancel();}catch{}
 };
 const localVoices=()=>{try{return driver?localEnglishVoices(driver.voices()):[];}catch{return [];}};
 return {
  get supported(){return !!driver;},
  get enabled(){return enabled;},
  get unlocked(){return unlocked;},
  setEnabled(value:boolean){if(disposed)return;enabled=!!value;if(!enabled)cancel();},
  unlock(trusted:boolean,activeGesture:boolean){
   if(!disposed&&driver&&trusted&&activeGesture)unlocked=true;
   return unlocked;
  },
  localVoiceCount(){return enabled&&unlocked?localVoices().length:0;},
  pause:cancel,
  update(line:AmbientSpeechLine|undefined,listenerReady:boolean){
   if(disposed)return;
   const volume=line?.distanceM===undefined?0:ambientSpeechVolume(line.distanceM);
   const eligible=!!line&&line.audible&&listenerReady&&enabled&&unlocked&&volume>0;
   if(live&&(!eligible||live.key!==line?.key))cancel();
   if(!line||!Number.isSafeInteger(line.window)||!line.key||!line.speakerCode)return;
   if(line.window<latestWindow)return;
   if(line.window>latestWindow){latestWindow=line.window;seen.clear();}
   if(seen.has(line.key)||seen.size>=MAX_TURNS_PER_WINDOW)return;
   // Mark even an unheard turn. Unlocking or returning to range mid-line never
   // causes the same authored sentence to start again.
   seen.add(line.key);
   if(!eligible||!driver||!line.text.trim()||line.text.length>MAX_TEXT_LENGTH)return;
   const voices=localVoices();if(!voices.length)return;
   let busy=true;try{busy=driver.busy();}catch{}if(busy)return;
   const voice=voices[speakerHash(line.speakerCode)%voices.length];
   if(voice.localService!==true||!LANGUAGE.test(voice.lang))return;
   const token=++generation,own={key:line.key,generation:token} as NonNullable<typeof live>;
   live=own;requested++;
   try{
    const playback=driver.speak(line.text,voice,volume,{
     started(){if(live?.generation===token)started++;},
     finished(error){if(live?.generation!==token)return;live=undefined;if(error)failed++;else finished++;}
    });
    if(live===own){
     if(playback)own.playback=playback;else{live=undefined;failed++;}
    }
   }catch{if(live===own){live=undefined;failed++;}}
  },
  evidence(){return {supported:!!driver,enabled,unlocked,activeKey:live?.key??null,requested,started,finished,failed,canceled};},
  dispose(){if(disposed)return;disposed=true;cancel();seen.clear();}
 };
}
/** Browser host adapter, explicitly optional in the existing settings dialog.
 * Saving a preference does not grant speech until a new document sees a
 * trusted active user gesture. Unsupported/remote-only devices stay silent.
 */
export function mountAmbientLocalSpeech(settings:HTMLElement){
 const document=settings.ownerDocument,view=document.defaultView;
 let synth:SpeechSynthesis|undefined,Utterance:typeof SpeechSynthesisUtterance|undefined;
 try{if(view){synth=view.speechSynthesis;Utterance=(view as Window&typeof globalThis).SpeechSynthesisUtterance;}}catch{}
 const driver:LocalSpeechDriver<SpeechSynthesisVoice>|undefined=synth&&Utterance?{
  voices:()=>synth!.getVoices(),
  busy:()=>synth!.speaking||synth!.pending||synth!.paused,
  speak(text,voice,volume,events){
   if(voice.localService!==true||!LANGUAGE.test(voice.lang))return;
   const utterance=new Utterance!(text);
   utterance.voice=voice;utterance.lang=voice.lang;utterance.volume=volume;
   utterance.onstart=()=>events.started();utterance.onend=()=>events.finished(false);utterance.onerror=()=>events.finished(true);
   // Explicit voice, no default voice, no SpeechRecognition, no remote provider.
   // SpeechSynthesis.cancel affects this document's speech queue; the adapter
   // is the sole game speech producer and refuses an already busy queue.
   synth!.speak(utterance);
   return {cancel(){utterance.onstart=utterance.onend=utterance.onerror=null;synth!.cancel();}};
  }
 }:undefined;
 const speech=createAmbientLocalSpeech(driver);
 try{speech.setEnabled(view?.localStorage.getItem(AMBIENT_LOCAL_VOICE_KEY)==="on");}catch{}
 const button=document.createElement("button"),status=document.createElement("p");
 button.type="button";button.id="npc-local-voice-toggle";status.id="npc-local-voice-status";status.setAttribute("role","status");
 button.setAttribute("aria-describedby",status.id);
 settings.insertBefore(button,settings.querySelector("footer"));settings.insertBefore(status,settings.querySelector("footer"));
 const reflect=()=>{
  button.disabled=!speech.supported;button.setAttribute("aria-pressed",String(speech.enabled&&speech.supported));
  button.textContent=!speech.supported?"Nearby NPC voice: Unavailable":speech.enabled?"Nearby NPC voice: On":"Nearby NPC voice: Off";
  status.textContent=!speech.supported?"This browser does not expose device-local speech. Subtitles remain available.":
    !speech.enabled?"Optional on-device English voice. No remote voice is used.":
    !speech.unlocked?"Waiting for a trusted game gesture. Subtitles remain available.":
    speech.localVoiceCount()?"Device-local English voice available for nearby dialogue.":"No compatible local English voice detected; subtitles only.";
 };
 const unlock=(e:Event)=>{
  const was=speech.unlocked;
  speech.unlock(e.isTrusted,view?.navigator.userActivation?.isActive===true);
  if(was!==speech.unlocked)reflect();
 };
 const changed=(event:MouseEvent)=>{
  if(!event.isTrusted)return;
  unlock(event);speech.setEnabled(!speech.enabled);
  try{view?.localStorage.setItem(AMBIENT_LOCAL_VOICE_KEY,speech.enabled?"on":"off");}catch{}
  reflect();
 };
 button.addEventListener("click",changed);
 const visibility=()=>{if(document.hidden)speech.pause();};
 const pointerLock=()=>{if(!document.pointerLockElement)speech.pause();};
 const pause=()=>speech.pause();
 view?.addEventListener("pointerdown",unlock,true);view?.addEventListener("keydown",unlock,true);
 view?.addEventListener("blur",pause);view?.addEventListener("pagehide",pause);
 document.addEventListener("visibilitychange",visibility);document.addEventListener("pointerlockchange",pointerLock);
 synth?.addEventListener("voiceschanged",reflect);reflect();
 let dead=false;
 return {
  update(line:AmbientSpeechLine|undefined,gameplayReady:boolean){speech.update(line,gameplayReady&&!document.hidden&&document.hasFocus());},
  pause,evidence:speech.evidence,
  dispose(){if(dead)return;dead=true;speech.dispose();button.removeEventListener("click",changed);
   view?.removeEventListener("pointerdown",unlock,true);view?.removeEventListener("keydown",unlock,true);
   view?.removeEventListener("blur",pause);view?.removeEventListener("pagehide",pause);
   document.removeEventListener("visibilitychange",visibility);document.removeEventListener("pointerlockchange",pointerLock);
   synth?.removeEventListener("voiceschanged",reflect);button.remove();status.remove();}
 };
}
