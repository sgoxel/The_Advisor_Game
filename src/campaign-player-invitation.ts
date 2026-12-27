/** #1412 — durable host authority for one actual campaign-player encounter.
 * DOM never owns this adapter or fabricates a verified frame. The renderer
 * supplies an exact current observation after its actual physical picker.
 * A terminal write additionally requires the current GPU-confirmed target.
 */
import {campaignPlayerPrincipal,type CampaignPlayerPrincipal} from "./campaign-player.ts";
import type {CampaignRecord} from "./campaign.ts";
import type {Resident} from "./simulation.ts";
import {isHomeResidentDialogueProof,type HomeResidentDialogueProof} from "./resident-home-dialogue.ts";
import {runEvidenceSafeSave,type EvidenceClockState} from "./evidence-clock.ts";
import {readWorldDelta,commitDefaultRelativeWorldDelta,type MutableDeltaStorage,type DeltaRead,type DeltaWrite} from "./world-entity-delta.ts";
import {acceptedInvitationRelation,invitationRelationCodec,invitationRelationScope,INVITATION_MAX_SAMPLE_GAP_MS,INVITATION_MAX_LEVEL_M,INVITATION_REACH_M,
 type InvitationPair,type InvitationAuthority,type InvitationObservation,type InvitationRelation,type InvitationConsequence} from "./resident-invitation.ts";
export type InvitationVerifiedFrame=Readonly<{observation:InvitationObservation;terminalVerified:boolean}>;
export type CampaignPlayerInvitationHost=Readonly<{
 worldSeed:string;activeCampaign:()=>CampaignRecord|undefined;persistedCampaign:()=>CampaignRecord|undefined;
 tick:()=>number;nowMs:()=>number;resident:(code:string,tick:number)=>Resident|undefined;
 indoor?:(code:string,tick:number)=>HomeResidentDialogueProof|undefined;
 storage:()=>MutableDeltaStorage|undefined;frame:()=>InvitationVerifiedFrame|undefined;
 evidence:()=>EvidenceClockState;setEvidence:(state:EvidenceClockState)=>void;
}>;
const samePair=(a:InvitationPair,b:InvitationPair)=>a.actorKind==="campaign-player"&&b.actorKind==="campaign-player"&&a.campaign===b.campaign&&a.seed===b.seed&&a.actor===b.actor&&a.resident===b.resident;
const nativeCode=(seed:string,code:string)=>code.startsWith(seed+"/")&&code.length<=1024&&/\/RESIDENT\/(0|[1-9][0-9]*)$/.test(code);
const invalidRelation=():DeltaRead<InvitationRelation>=>({state:"invalid"});
export function createCampaignPlayerInvitationAuthority(host:CampaignPlayerInvitationHost){
 const principal=():CampaignPlayerPrincipal|undefined=>{
  try{return campaignPlayerPrincipal(host.activeCampaign(),host.persistedCampaign(),host.worldSeed);}catch{return;}
 };
 function currentPair(pair:InvitationPair){
  const p=principal();return !!p&&pair.actorKind===p.kind&&pair.actor===p.code&&pair.seed===p.seed&&pair.campaign===p.campaign&&nativeCode(p.seed,pair.resident);
 }
 function resident(code:string,tick:number){
  if(tick!==host.tick()||!nativeCode(host.worldSeed,code))return;
  try{const r=host.resident(code,tick);return r?.code===code&&r.grounded&&r.activity!=="sleep"&&(!r.indoors||isHomeResidentDialogueProof(host.indoor?.(code,tick),code,tick))?r:undefined;}catch{return;}
 }
 function pairFor(code:string):InvitationPair|undefined{
  const p=principal();if(!p||!resident(code,host.tick()))return;
  return Object.freeze({actorKind:p.kind,campaign:p.campaign,seed:p.seed,actor:p.code,resident:code});
 }
 function verified(pair:InvitationPair,tick:number){
  try{
   const frame=host.frame(),o=frame?.observation,now=host.nowMs();
   if(!currentPair(pair)||tick!==host.tick()||!Number.isSafeInteger(tick)||tick<0||!o||!samePair(pair,o.pair)||o.tick!==tick||o.snapshotTick!==tick||
    !Number.isFinite(now)||!Number.isFinite(o.nowMs)||!Number.isFinite(o.sampleAtMs)||o.sampleAtMs>o.nowMs||o.nowMs>now||now-o.sampleAtMs>INVITATION_MAX_SAMPLE_GAP_MS||
    !o.playable||!o.foreground||o.paused||!o.rendered||!o.visible||!o.reachable||!o.groundedPlayer||!Number.isFinite(o.distanceM)||o.distanceM<0||o.distanceM>INVITATION_REACH_M||
    !Number.isFinite(o.levelGapM)||Math.abs(o.levelGapM)>INVITATION_MAX_LEVEL_M)return;
   const r=resident(pair.resident,tick);if(!r)return;
   if(r.indoors?(!isHomeResidentDialogueProof(o.indoor,pair.resident,tick)||host.indoor?.(pair.resident,tick)!==o.indoor):o.indoor!==undefined)return;
   return frame;
  }catch{return;}
 }
 function relation(pair:InvitationPair):DeltaRead<InvitationRelation>{
  if(!currentPair(pair))return invalidRelation();const scope=invitationRelationScope(pair);if(!scope)return invalidRelation();
  try{return readWorldDelta(host.storage(),scope,invitationRelationCodec);}catch{return invalidRelation();}
 }
 const authority:InvitationAuthority={currentActor:(pair,tick)=>!!verified(pair,tick),resident,relation,
  currentObservation:o=>verified(o.pair,o.tick)?.observation===o};
 function terminalPresented(o:InvitationObservation,event:InvitationConsequence){
  if(o.presentedKey===event.key)return !event.firstAnswerId;
  if(!event.firstAnswerId||typeof o.presentedKey!=="string")return false;
  try{const parts=JSON.parse(o.presentedKey);return Array.isArray(parts)&&parts.length===2&&parts[0]===event.key&&typeof parts[1]==="string"&&JSON.stringify(parts)===o.presentedKey;}catch{return false;}
 }
 function commit(event:InvitationConsequence):DeltaWrite|"blocked"{
  try{
   const frame=verified(event.pair,event.tick);if(!frame?.terminalVerified||!terminalPresented(frame.observation,event))return "refused";
   const before=relation(event.pair),next=acceptedInvitationRelation(event.pair,before,event,true),scope=invitationRelationScope(event.pair);
   if(!next||!scope)return "refused";
   const expected=before.state==="present"?before.value:undefined;
   const write=runEvidenceSafeSave(host.evidence(),()=>{
    // Reconfirm exact frame and campaign at the synchronous write boundary.
    if(verified(event.pair,event.tick)!==frame)return "refused";
    return commitDefaultRelativeWorldDelta(host.storage(),scope,invitationRelationCodec,expected,next,true);
   });
   host.setEvidence(write.state);return write.result;
  }catch{return "refused";}
 }
 return Object.freeze({principal,pairFor,authority,commit});
}
