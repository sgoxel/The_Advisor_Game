import type {Resident} from "./simulation.ts";
import type {InspectionPoint} from "./inspection-locomotion.ts";
import {Conversation,type AdvisorFacts} from "./advisor-dialogue.ts";
import type {InvitationObservation,InvitationConsequence} from "./resident-invitation.ts";
export const DIRECT_RESIDENT_RANGE_M=5;
type Point=InspectionPoint;
const finite=(p:Point)=>[p.x,p.y,p.z].every(Number.isFinite);
/** Current actual physical evidence. Projected screen/depth are additionally
 * required by the existing renderer picker before any conversation opens. */
export function directResidentPhysicalTarget(q:{current:Resident|undefined;code:string;rendered:Point;authority:Point;camera:Point;
 drawable:boolean;grounded:boolean;faced:boolean;nativeClear:boolean;structuralClear:boolean;selfCode?:string}){
 const {current,code,rendered,authority,camera}=q;
 if(!current||current.code!==code||code===q.selfCode||!current.grounded||current.indoors||
   !q.drawable||!q.grounded||!q.faced||!q.nativeClear||!q.structuralClear||![rendered,authority,camera].every(finite))return false;
 return Math.abs(camera.y-rendered.y)<=1.25&&Math.hypot(camera.x-rendered.x,camera.y-rendered.y,camera.z-rendered.z)<=DIRECT_RESIDENT_RANGE_M&&
   Math.hypot(authority.x-rendered.x,authority.y-rendered.y,authority.z-rendered.z)<=.75;
}
/** A presentation-only nearby approach sample; not an invitation or consent.
 * The host projects the actual body midpoint rather than the player's crosshair. */
export type ResidentApproachObservation=Readonly<{
 current:Resident;code:string;actor:object;session:object;tick:number;atMs:number;
 rendered:Point;authority:Point;camera:Point;yaw:number;pitch:number;pixel:{x:number;y:number};rendererRevision:number;
 duty:boolean;drawable:boolean;grounded:boolean;bodyVisible:boolean;nativeClear:boolean;structuralClear:boolean;
 selfCode?:string;
}>;
export function residentApproachAdmitted(o:ResidentApproachObservation):boolean{
 return o.current.role==="guard"&&o.current.activity==="guard"&&o.duty&&o.bodyVisible&&
  Number.isSafeInteger(o.tick)&&o.tick>=0&&Number.isFinite(o.atMs)&&
  [o.yaw,o.pitch,o.pixel.x,o.pixel.y].every(Number.isFinite)&&
  directResidentPhysicalTarget({...o,faced:o.bodyVisible})&&
  Math.hypot(o.camera.x-o.rendered.x,o.camera.y-o.rendered.y,o.camera.z-o.rendered.z)<=3.5;
}
/** Both observations must be current, and the actual actor/session and sampled
 * body must survive asynchronous depth verification, not a recycled pool slot. */
export function sameResidentApproach(before:ResidentApproachObservation,after:ResidentApproachObservation):boolean{
 return residentApproachAdmitted(before)&&residentApproachAdmitted(after)&&before.code===after.code&&
  before.actor===after.actor&&before.session===after.session&&before.rendererRevision===after.rendererRevision&&after.tick>=before.tick&&
  after.atMs>=before.atMs&&after.atMs-before.atMs<=500&&
  Math.hypot(after.camera.x-before.camera.x,after.camera.y-before.camera.y,after.camera.z-before.camera.z)<=.10&&
  Math.hypot(after.rendered.x-before.rendered.x,after.rendered.y-before.rendered.y,after.rendered.z-before.rendered.z)<=.35&&
  Math.hypot(after.pixel.x-before.pixel.x,after.pixel.y-before.pixel.y)<=12&&
  Math.abs(Math.atan2(Math.sin(after.yaw-before.yaw),Math.cos(after.yaw-before.yaw)))<=.035&&Math.abs(after.pitch-before.pitch)<=.035;
}
export type ResidentApproachSignature=Readonly<{code:string;actor:object;session:object;camera:Point;rendered:Point;yaw:number;pitch:number;rendererRevision:number}>;
/** Rejected or sampled unchanged local approaches never spend GPU/ray work each
 * frame. Genuine physical/view change permits another bounded observation. */
export function residentApproachChanged(previous:ResidentApproachSignature|undefined,current:ResidentApproachSignature):boolean{
 return !previous||previous.code!==current.code||previous.actor!==current.actor||previous.session!==current.session||
  previous.rendererRevision!==current.rendererRevision||
  Math.hypot(previous.camera.x-current.camera.x,previous.camera.y-current.camera.y,previous.camera.z-current.camera.z)>.10||
  Math.hypot(previous.rendered.x-current.rendered.x,previous.rendered.y-current.rendered.y,previous.rendered.z-current.rendered.z)>.10||
  Math.abs(Math.atan2(Math.sin(previous.yaw-current.yaw),Math.cos(previous.yaw-current.yaw)))>.035||Math.abs(previous.pitch-current.pitch)>.035;
}
/** This is a direct conversation, not the protagonist's Advisor or a new
 * relationship/advice executor. The same pure dialogue can answer facts. */
export function directResidentReply(conversation:Conversation,message:string,facts:AdvisorFacts,seed:number){
 const reply=conversation.ask(message,facts,seed);
 if(reply.state==="proposed"||reply.proposal){conversation.reset();return {text:"I can answer your questions, but personal advice and plans belong to your Advisor.",state:"refused" as const};}
 return {text:reply.text,state:reply.state};
}
export function mountDirectResidentDialog(options:{
 readFacts:()=>Promise<AdvisorFacts|undefined>;beforeOpen:()=>void;afterClose:()=>void;
 readInvitationObservation?:(promptKey:string)=>Promise<InvitationObservation|undefined>;
 acceptInvitation?:(event:InvitationConsequence)=>Readonly<{write:"saved"|"unchanged"|"refused"|"blocked";delta?:number}>;
}){
 const dialog=document.createElement("dialog");dialog.id="direct-resident-dialog";dialog.setAttribute("aria-labelledby","direct-resident-title");
 Object.assign(dialog.style,{width:"min(34rem,calc(100vw - 32px))",maxHeight:"80dvh",overflow:"auto",padding:"16px",color:"#efe7ca",background:"#192422",border:"1px solid #a69b70",borderRadius:"10px"});
 const title=document.createElement("h2");title.id="direct-resident-title";
 const close=document.createElement("button");close.id="direct-resident-close";close.type="button";close.textContent="Close";close.setAttribute("aria-label","Close resident conversation");
 const log=document.createElement("div");log.setAttribute("role","log");log.setAttribute("aria-live","polite");Object.assign(log.style,{maxHeight:"36dvh",overflowY:"auto",whiteSpace:"pre-wrap"});
 const form=document.createElement("form"),input=document.createElement("input"),send=document.createElement("button");
 input.type="text";input.maxLength=280;input.autocomplete="off";input.placeholder="Ask a question";input.setAttribute("aria-label","Message to resident");input.setAttribute("enterkeyhint","send");send.type="submit";send.textContent="Send";
 Object.assign(form.style,{display:"flex",gap:"6px",marginTop:"8px"});Object.assign(input.style,{flex:"1",minWidth:"0",minHeight:"44px"});form.append(input,send);
 const suggestions=document.createElement("div");Object.assign(suggestions.style,{display:"flex",gap:"6px",flexWrap:"wrap",marginTop:"8px"});
 const buttons=["What are you doing?","Where do you live?","How do you feel?"].map(message=>{
   const button=document.createElement("button");button.type="button";button.textContent=message;button.addEventListener("click",()=>void ask(message));suggestions.append(button);return button;
 });
 const choices=document.createElement("div");choices.setAttribute("aria-label","Reply to resident");Object.assign(choices.style,{display:"flex",flexDirection:"column",gap:"6px",marginTop:"8px"});choices.hidden=true;
 dialog.append(title,close,log,form,suggestions,choices);document.body.append(dialog);
 let conversation=new Conversation(),generation=0,busy=false,subject="",turn=0,shownPromptKey="";
 function append(who:string,text:string){const row=document.createElement("p");const label=document.createElement("strong");label.textContent=who+": ";row.append(label,document.createTextNode(text));log.append(row);log.scrollTop=log.scrollHeight;}
 function disabled(value:boolean){busy=value;const pending=!!conversation.pendingNpcQuestion;
  input.disabled=value||pending;send.disabled=value||pending;for(const b of buttons)b.disabled=value||pending;
  for(const b of Array.from(choices.querySelectorAll<HTMLButtonElement>("button")))b.disabled=value;
 }
 function refreshInvitation(){
  const p=conversation.pendingNpcQuestion;choices.replaceChildren();choices.hidden=!p;
  if(!p){shownPromptKey="";disabled(busy);return;}
  if(shownPromptKey!==p.promptKey){shownPromptKey=p.promptKey;append(subject,p.question.question);}
  for(const a of p.question.answers){const b=document.createElement("button");b.type="button";b.textContent=a.text;b.style.minHeight="44px";b.onclick=()=>void reply(a.id);choices.append(b);}
  const ignore=document.createElement("button");ignore.type="button";ignore.textContent="Ignore question";ignore.style.minHeight="44px";ignore.onclick=()=>void reply();choices.append(ignore);
  disabled(busy);
 }
 async function reply(answerId?:string){
  const p=conversation.pendingNpcQuestion,id=generation;if(!p||busy||!dialog.open||shownPromptKey!==p.promptKey||!options.readInvitationObservation)return;
  disabled(true);
  try{
   const o=await options.readInvitationObservation(p.promptKey);if(id!==generation||!dialog.open||conversation.pendingNpcQuestion?.promptKey!==p.promptKey)return;
   if(!o){append("Conversation","This resident is no longer close and clearly visible.");conversation.cancelNpcQuestion(performance.now());refreshInvitation();return;}
   const answer=p.question.answers.find(a=>a.id===answerId);
   const reply=answerId?conversation.answerNpcQuestion(o,p.key,answerId):undefined;
   const ignored=answerId?undefined:conversation.ignoreNpcQuestion(o,p.key);
   if(reply?.state==="followup"){append("You",answer!.text);if(reply.reactionText)append(subject,reply.reactionText);refreshInvitation();return;}
   const event=reply?.state==="terminal"?reply.consequence:ignored;
   if(!event){append("Conversation","The question is no longer current.");refreshInvitation();return;}
   if(answer)append("You",answer.text);else append("Conversation","You leave the question unanswered.");
   if(event.reactionText)append(subject,event.reactionText);else append("Conversation",event.reaction==="warm"?"The resident welcomes the exchange.":event.reaction==="displeased"?"The resident seems displeased.":"The resident takes the exchange in stride.");
   const written=options.acceptInvitation?.(event),actual=written?.delta;
   append("Relationship",written?.write==="saved"?(actual===undefined?"Conversation saved.":actual===0?"Conversation saved; relationship unchanged.":(actual>0?"+":"")+actual+" relationship saved."):
     written?.write==="unchanged"?"This exchange was already recorded.":"Conversation only; relationship change not saved.");
   refreshInvitation();
  }catch{if(id===generation&&dialog.open)append("Conversation","The resident cannot answer right now.");}
  finally{if(id===generation&&dialog.open)disabled(false);}
 }
 async function ask(raw:string){
   const message=raw.trim();if(!message||busy||!dialog.open||conversation.pendingNpcQuestion)return;const id=generation;disabled(true);
   try{
     const facts=await options.readFacts();if(id!==generation||!dialog.open)return;
     if(!facts){append("Conversation","This resident is no longer close and clearly visible.");return;}
     append("You",message);const reply=directResidentReply(conversation,message,facts,turn++);append(subject,reply.text);input.value="";
   }catch{if(id===generation&&dialog.open)append("Conversation","The resident cannot answer right now.");}finally{if(id===generation&&dialog.open)disabled(false);}
 }
 form.addEventListener("submit",event=>{event.preventDefault();void ask(input.value);});
 const end=()=>{if(!dialog.open)return;generation++;conversation.cancelNpcQuestion(performance.now());shownPromptKey="";choices.hidden=true;choices.replaceChildren();disabled(false);dialog.close();options.afterClose();};
 close.onclick=end;dialog.addEventListener("cancel",event=>{event.preventDefault();end();});
 return {get open(){return dialog.open;},get shownPromptKey(){return dialog.open&&!choices.hidden&&choices.getClientRects().length?shownPromptKey:undefined;},
  show(name:string,activeConversation?:Conversation){if(dialog.open)return false;generation++;conversation=activeConversation??new Conversation();conversation.resetAnswerHistory();turn=0;subject=name;shownPromptKey="";title.textContent="Talk to "+name;log.replaceChildren();input.value="";disabled(false);options.beforeOpen();dialog.showModal();refreshInvitation();
   const first=conversation.pendingNpcQuestion?choices.querySelector<HTMLButtonElement>("button"):buttons[0];first?.focus({preventScroll:true});return true;},close:end};
}
