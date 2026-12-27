import type {Resident} from "./simulation.ts";
import type {InspectionPoint} from "./inspection-locomotion.ts";
import {Conversation,type AdvisorFacts} from "./advisor-dialogue.ts";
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
/** This is a direct conversation, not the protagonist's Advisor or a new
 * relationship/advice executor. The same pure dialogue can answer facts. */
export function directResidentReply(conversation:Conversation,message:string,facts:AdvisorFacts,seed:number){
 const reply=conversation.ask(message,facts,seed);
 if(reply.state==="proposed"||reply.proposal){conversation.reset();return {text:"I can answer your questions, but personal advice and plans belong to your Advisor.",state:"refused" as const};}
 return {text:reply.text,state:reply.state};
}
export function mountDirectResidentDialog(options:{
 readFacts:()=>Promise<AdvisorFacts|undefined>;beforeOpen:()=>void;afterClose:()=>void;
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
 dialog.append(title,close,log,form,suggestions);document.body.append(dialog);
 let conversation=new Conversation(),generation=0,busy=false,subject="",turn=0;
 function append(who:string,text:string){const row=document.createElement("p");const label=document.createElement("strong");label.textContent=who+": ";row.append(label,document.createTextNode(text));log.append(row);log.scrollTop=log.scrollHeight;}
 function disabled(value:boolean){busy=value;input.disabled=value;send.disabled=value;for(const b of buttons)b.disabled=value;}
 async function ask(raw:string){
   const message=raw.trim();if(!message||busy||!dialog.open)return;const id=generation;disabled(true);
   try{
     const facts=await options.readFacts();if(id!==generation||!dialog.open)return;
     if(!facts){append("Conversation","This resident is no longer close and clearly visible.");return;}
     append("You",message);const reply=directResidentReply(conversation,message,facts,turn++);append(subject,reply.text);input.value="";
   }catch{if(id===generation&&dialog.open)append("Conversation","The resident cannot answer right now.");}finally{if(id===generation&&dialog.open)disabled(false);}
 }
 form.addEventListener("submit",event=>{event.preventDefault();void ask(input.value);});
 const end=()=>{if(!dialog.open)return;generation++;disabled(false);dialog.close();options.afterClose();};
 close.onclick=end;dialog.addEventListener("cancel",event=>{event.preventDefault();end();});
 return {get open(){return dialog.open;},show(name:string){if(dialog.open)return false;generation++;conversation=new Conversation();turn=0;subject=name;title.textContent="Talk to "+name;log.replaceChildren();input.value="";disabled(false);options.beforeOpen();dialog.showModal();buttons[0].focus({preventScroll:true});return true;},close:end};
}
