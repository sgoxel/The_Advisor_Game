import {isHomeResidentDialogueProof} from "./resident-home-dialogue.ts";
/** WP-S010-007-005 (#1412): pure, local NPC-initiated question domain.
 * The caller must be the Simulation/renderer authority, not the dialog DOM.
 * No actor spawning, world mutation, Advisor trust reuse or storage writes.
 */
import {isValidSeedCode} from "./config.ts";
import type {Resident} from "./simulation.ts";
import type {ActivityKind,ResidentTraits} from "./routines.ts";
import type {DeltaCodec,WorldDeltaScope,DeltaRead} from "./world-entity-delta.ts";

import {encounterValues,chooseEncounterQuestion,freezeEncounterQuestion,validEncounterQuestion,type EncounterValue,type EncounterTone,type EncounterAnswer,type EncounterQuestion,type EncounterReaction,type EncounterPrevious} from "./dialogue-topics.ts";
export {encounterValues as invitationValues};
export type InvitationValue=EncounterValue;
export type InvitationTone=EncounterTone;
export type InvitationAnswer=EncounterAnswer;
export type InvitationQuestion=EncounterQuestion;
export type InvitationPair=Readonly<{campaign:string;seed:string;actor:string;resident:string;actorKind?:"resident"|"campaign-player"}>;
type Profile=Pick<Resident,"traits"|"mood"|"activity">;
export type InvitationRelation=Readonly<{score:number;lastTick:number;lastKey:string}>;
export type InvitationReaction=EncounterReaction;
export const INVITATION_REACH_M=3.5,INVITATION_MAX_LEVEL_M=1.25;
export const INVITATION_OBSERVED_MS=12_000,INVITATION_MAX_SAMPLE_GAP_MS=500,INVITATION_GLOBAL_COOLDOWN_MS=45_000,INVITATION_PAIR_COOLDOWN_TICKS=3_600;
const RELATION_LIMIT=100, KEY_LIMIT=2400;
const id=(x:unknown):x is string=>typeof x==="string"&&/^[a-z0-9][a-z0-9_-]{0,63}$/.test(x);
const canonicalCode=(seed:string,code:unknown):code is string=>typeof code==="string"&&code.length<=1024&&code.startsWith(seed+"/")&&/\/RESIDENT\/(0|[1-9][0-9]*)$/.test(code);
export const campaignPlayerActor=(seed:string,campaign:string)=>seed+"/CAMPAIGN/"+campaign+"/PLAYER";
const actorKind=(p:InvitationPair)=>p.actorKind??"resident";
const validPair=(p:InvitationPair)=>!!p&&isValidSeedCode(p.seed)&&typeof p.campaign==="string"&&/^[A-Za-z0-9-]{1,96}$/.test(p.campaign)&&
 (actorKind(p)==="campaign-player"?p.actor===campaignPlayerActor(p.seed,p.campaign):actorKind(p)==="resident"&&canonicalCode(p.seed,p.actor))&&canonicalCode(p.seed,p.resident)&&p.actor!==p.resident;
const equalPair=(a:InvitationPair,b:InvitationPair)=>a.campaign===b.campaign&&a.seed===b.seed&&a.actor===b.actor&&a.resident===b.resident&&actorKind(a)===actorKind(b);
const validTick=(tick:number)=>Number.isSafeInteger(tick)&&tick>=0;
const clamp=(n:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,n));
/** These are explicitly inferred preferences, not additional seeded traits or
 * permanent facts about the resident. Only real canonical traits are inputs. */
export function invitationAffinities(traits:ResidentTraits):Readonly<Record<InvitationValue,number>> {
 const p=traits.personality,a=traits.abilities,ability=(n:number)=>(n-3)/15;
 return {
  duty:p.diligence,prudence:.6*ability(a.wisdom)+.4*(1-p.temper),
  courage:.45*ability(a.strength)+.35*p.temper+.2*ability(a.constitution),
  generosity:.7*p.sociability+.3*p.piety,
  pragmatism:.55*ability(a.wisdom)+.45*p.diligence,
  honesty:.55*p.diligence+.45*ability(a.wisdom),
  piety:p.piety,curiosity:p.curiosity,sociability:p.sociability,
 };
}
const atDuty=(activity:ActivityKind)=>activity==="work"||activity==="guard";
const scoreBand=(score:number):InvitationReaction=>score>0?"warm":score<0?"displeased":"neutral";
/** Same semantic answer, different real profiles can yield opposite signed
 * consequences. No template controls a delta. Mood is contextual, not a rewrite. */
export function scoreInvitationAnswer(profile:Profile,answer:InvitationAnswer):number {
 const p=profile.traits.personality,affinity=invitationAffinities(profile.traits);
 const preferred=answer.values.reduce((sum,tag)=>sum+2*affinity[tag]-1,0)/answer.values.length;
 const mood=clamp(profile.mood.value,-1,1);
 const tone=answer.tone==="respectful"?.13:answer.tone==="dismissive"?-(.22+.30*p.temper):0;
 const duty=atDuty(profile.activity)&&answer.values.includes("duty")?.12:0;
 const context=profile.activity==="pray"&&answer.values.includes("piety")?.12:0;
 const score=preferred*.8+tone+mood*.12+duty+context;
 return Math.abs(score)<.13?0:clamp(Math.round(score*3),-3,3)||Math.sign(score);
}
export function scoreNoticedIgnore(profile:Profile):number {
 const {sociability,temper,curiosity}=profile.traits.personality;
 // A self-contained or currently duty-focused resident may shrug; a sociable,
 // curious and ill-tempered one is more likely to take a noticed snub poorly.
 const sensitivity=.5*sociability+.3*temper+.2*curiosity-.20*profile.mood.value-(atDuty(profile.activity)?.20:0);
 return sensitivity>=.82?-2:sensitivity>=.42?-1:0;
}
/** Only an authoritative same-campaign current actor and renderer can provide
 * this observation. snapshotTick is the *current* native projection tick, not
 * the old worker query, distance/LOS/reach are actual physical/frame checks.
 * A prompt acknowledgment means the exact question key was actually presented
 * in a foreground playable frame. DOM-only events cannot establish this proof. */
export type InvitationObservation=Readonly<{
 pair:InvitationPair;tick:number;snapshotTick:number;nowMs:number;sampleAtMs:number;
 playable:boolean;foreground:boolean;paused:boolean;rendered:boolean;visible:boolean;
 reachable:boolean;groundedPlayer:boolean;distanceM:number;levelGapM:number;
 presentedKey?:string;
 indoor?:import("./resident-home-dialogue.ts").HomeResidentDialogueProof;
}>;
type ResidentResolver=(code:string,tick:number)=>Resident|undefined;
export type InvitationAuthority=Readonly<{
 currentActor:(pair:InvitationPair,tick:number)=>boolean;
 /** Actual host-issued current observation authority. Required for a first-
  * class campaign player; raw DOM-supplied booleans never suffice. */
 currentObservation?:(observation:InvitationObservation)=>boolean;
 resident:ResidentResolver;
 relation:(pair:InvitationPair)=>DeltaRead<InvitationRelation>;
}>;
export type PendingInvitation=Readonly<{pair:InvitationPair;key:string;openedTick:number;question:InvitationQuestion;noticedMs:number;turn:0|1;promptKey:string;previous?:EncounterPrevious}>;
export type InvitationConsequence=Readonly<{pair:InvitationPair;key:string;tick:number;questionId:string;answerId?:string;kind:"answer"|"ignore";delta:number;reaction:InvitationReaction;reactionText?:string;firstAnswerId?:string}>;
const issued=new WeakSet<object>();
const frozenPair=(p:InvitationPair)=>Object.freeze({...p});
const relationKey=(pair:InvitationPair,tick:number,question:string)=>JSON.stringify([pair.campaign,pair.seed,pair.actor,pair.resident,tick,question]);
function keyFacts(key:string):{pair:InvitationPair;tick:number;question:string}|undefined{
 try{
  const x=JSON.parse(key);
  if(!Array.isArray(x)||x.length!==6||JSON.stringify(x)!==key)return;
  const pair:InvitationPair={campaign:x[0],seed:x[1],actor:x[2],resident:x[3],
   ...(x[2]===campaignPlayerActor(x[1],x[0])?{actorKind:"campaign-player" as const}:{})};
  if(!validPair(pair)||!validTick(x[4])||!id(x[5]))return;
  return {pair,tick:x[4],question:x[5]};
 }catch{return;}
}
export const invitationRelationCodec:DeltaCodec<InvitationRelation>={kind:"resident-pair-question-relation",decode(value){
 if(!value||typeof value!=="object")return;
 const r=value as InvitationRelation;
 if(Object.keys(r).length!==3||!Number.isInteger(r.score)||Math.abs(r.score)>RELATION_LIMIT||!validTick(r.lastTick)||typeof r.lastKey!=="string"||r.lastKey.length>KEY_LIMIT)return;
 const key=keyFacts(r.lastKey);if(!key||key.tick>r.lastTick||r.lastTick-key.tick>INVITATION_PAIR_COOLDOWN_TICKS)return;
 return {score:r.score,lastTick:r.lastTick,lastKey:r.lastKey};
}};
export function invitationRelationScope(pair:InvitationPair):WorldDeltaScope|undefined {
 if(!validPair(pair))return;
 return {campaign:pair.campaign,seed:pair.seed,owner:pair.actor,entity:JSON.stringify([pair.seed,pair.actor,pair.resident])};
}
/** No write here: Simulation must approve this exact issued consequence and
 * compare-and-commit via WorldDelta, then expose the accepted result. Replay
 * remains rejected after reload because the monotonic tick is retained even
 * when score is zero; don't erase the record as a default-relative zero. */
export function acceptedInvitationRelation(pair:InvitationPair,before:DeltaRead<InvitationRelation>,
 event:InvitationConsequence,accepted:boolean):InvitationRelation|undefined {
 if(!accepted||!issued.has(event)||!validPair(pair)||!equalPair(pair,event.pair)||before.state==="invalid")return;
 const prev=before.state==="present"?invitationRelationCodec.decode(before.value):undefined;
 if(before.state==="present"&&!prev)return;
 if(prev&&(!equalPair(pair,keyFacts(prev.lastKey)!.pair)||event.tick-prev.lastTick<INVITATION_PAIR_COOLDOWN_TICKS||event.key===prev.lastKey))return;
 return invitationRelationCodec.decode({score:clamp((prev?.score??0)+event.delta,-RELATION_LIMIT,RELATION_LIMIT),lastTick:event.tick,lastKey:event.key});
}
function validObservation(o:InvitationObservation):boolean {
 return validPair(o.pair)&&validTick(o.tick)&&o.snapshotTick===o.tick&&Number.isFinite(o.nowMs)&&o.nowMs>=0&&Number.isFinite(o.sampleAtMs)&&o.sampleAtMs<=o.nowMs&&o.nowMs-o.sampleAtMs<=INVITATION_MAX_SAMPLE_GAP_MS&&
  o.playable&&o.foreground&&!o.paused&&o.rendered&&o.visible&&o.reachable&&o.groundedPlayer&&Number.isFinite(o.distanceM)&&o.distanceM>=0&&o.distanceM<=INVITATION_REACH_M&&Number.isFinite(o.levelGapM)&&Math.abs(o.levelGapM)<=INVITATION_MAX_LEVEL_M;
}
type LivePending=PendingInvitation&{lastMs:number;lastSampleMs:number;lastTick:number;lastPresented:boolean;openedMs:number;lastAdvanceMs:number;unconfirmedMs:number;clockFrozen:boolean;firstDelta?:number;firstAnswerId?:string;rootQuestionId:string};
/** One instance per active campaign/player. Dispose on actor/campaign change,
 * or call cancel on lost visibility. Short samples do not bridge hidden gaps.
 * The pending key is pair-scoped; pair identity must match on every action. */
export class ResidentInvitations {
 private live?:LivePending;
 private cooldownUntil=0;
 private readonly authority:InvitationAuthority;
 constructor(authority:InvitationAuthority){this.authority=authority;}
 private current(o:InvitationObservation):Resident|undefined {
  if(!validObservation(o)||!this.authority.currentActor(o.pair,o.tick)||
    (actorKind(o.pair)==="campaign-player"?this.authority.currentObservation?.(o)!==true:this.authority.currentObservation?.(o)===false))return;
  const r=this.authority.resident(o.pair.resident,o.tick);
  // Indoor scope requires the actual current campaign host's independent
  // native home receipt. No legacy resident actor or DOM boolean grants it.
  if(!r||r.code!==o.pair.resident||!r.grounded||r.activity==="sleep"||
    (r.indoors?(actorKind(o.pair)!=="campaign-player"||!isHomeResidentDialogueProof(o.indoor,r.code,o.tick)||this.authority.currentObservation?.(o)!==true):o.indoor!==undefined))return;
  return r;
 }
 get pending():PendingInvitation|undefined {
  const p=this.live;
  return p&&Object.freeze({pair:p.pair,key:p.key,openedTick:p.openedTick,question:p.question,noticedMs:p.noticedMs,turn:p.turn,promptKey:p.promptKey,previous:p.previous});
 }
 cancel(nowMs:number){if(this.live&&Number.isFinite(nowMs))this.cooldownUntil=Math.max(this.cooldownUntil,nowMs+INVITATION_GLOBAL_COOLDOWN_MS);this.live=undefined;}
 offer(o:InvitationObservation,questions:readonly InvitationQuestion[]|((resident:Resident)=>readonly InvitationQuestion[])):PendingInvitation|undefined {
  if(this.live||o.nowMs<this.cooldownUntil)return;
  const r=this.current(o);if(!r)return;
  const previous=this.authority.relation(o.pair);
  if(previous.state==="invalid")return;
  if(previous.state==="present"&&(!invitationRelationCodec.decode(previous.value)||!equalPair(o.pair,keyFacts(previous.value.lastKey)!.pair)||o.tick-previous.value.lastTick<INVITATION_PAIR_COOLDOWN_TICKS))return;
  let candidates:readonly InvitationQuestion[];
  try{candidates=typeof questions==="function"?questions(r):questions;}catch{return;}
  const q=chooseEncounterQuestion(candidates,invitationAffinities(r.traits),atDuty(r.activity),JSON.stringify([o.pair.campaign,o.pair.seed,o.pair.actor,o.pair.resident,o.tick]));
  if(!q)return;
  const pair=frozenPair(o.pair),key=relationKey(pair,o.tick,q.id);
  this.live={key,pair,openedTick:o.tick,openedMs:o.nowMs,rootQuestionId:q.id,question:q,turn:0,promptKey:key,noticedMs:0,lastMs:o.nowMs,lastSampleMs:o.sampleAtMs,lastTick:o.tick,lastPresented:false,lastAdvanceMs:o.sampleAtMs,unconfirmedMs:0,clockFrozen:false};
  return this.pending;
 }
 private advance(o:InvitationObservation):Resident|undefined {
  const p=this.live;if(!p)return;
  const r=this.current(o),dt=o.sampleAtMs-p.lastSampleMs,frameGap=o.nowMs-p.lastMs;
  if(!r||!equalPair(p.pair,o.pair)||o.tick<p.lastTick||o.tick-p.lastTick>48||dt<0||dt>INVITATION_MAX_SAMPLE_GAP_MS||frameGap<0||frameGap>INVITATION_MAX_SAMPLE_GAP_MS||o.nowMs-p.openedMs>60_000){this.cancel(o.nowMs);return;}
  const shown=o.presentedKey===p.promptKey;
  if(!shown&&p.lastPresented){this.cancel(o.nowMs);return;}
  // Simulation can publish only once per real second. Count continuous exact
  // presented samples provisionally, confirmed only by a later real tick.
  // A frozen/paused clock or a larger gap never accumulates penalty time.
  let noticed=shown&&p.lastPresented?p.noticedMs:0,unconfirmedMs=0,lastAdvanceMs=p.lastAdvanceMs,clockFrozen=p.clockFrozen;
  if(!shown||!p.lastPresented){lastAdvanceMs=o.sampleAtMs;clockFrozen=false;}
  else if(o.tick>p.lastTick){
    if(!clockFrozen&&o.sampleAtMs-lastAdvanceMs<=1500)noticed=Math.min(INVITATION_OBSERVED_MS,noticed+p.unconfirmedMs+dt);
    else noticed=0;
    lastAdvanceMs=o.sampleAtMs;clockFrozen=false;
  }else if(!clockFrozen&&o.sampleAtMs-lastAdvanceMs<=1500)unconfirmedMs=p.unconfirmedMs+dt;
  else {noticed=0;clockFrozen=true;}
  this.live={...p,lastMs:o.nowMs,lastSampleMs:o.sampleAtMs,lastTick:o.tick,lastPresented:shown,noticedMs:noticed,lastAdvanceMs,unconfirmedMs,clockFrozen};
  return r;
 }
 private resolve(o:InvitationObservation,r:Resident,answer?:InvitationAnswer,valid?:((r:Resident,p:PendingInvitation)=>boolean)):InvitationConsequence|undefined {
  const p=this.live;if(!p||!p.lastPresented)return;
  if(valid){try{if(!valid(r,this.pending!)){this.cancel(o.nowMs);return;}}catch{this.cancel(o.nowMs);return;}}
  const delta=clamp((p.firstDelta??0)+(answer?scoreInvitationAnswer(r,answer):scoreNoticedIgnore(r)),-3,3),reaction=scoreBand(delta);
  const reactionText=(answer?.reactions??(!answer?p.question.ignored:undefined))?.[reaction];
  const event=Object.freeze({pair:p.pair,key:p.key,tick:o.tick,questionId:p.rootQuestionId,answerId:answer?.id,firstAnswerId:p.firstAnswerId,kind:answer?"answer" as const:"ignore" as const,delta,reaction,reactionText});
  issued.add(event);this.cancel(o.nowMs);return event;
 }
 observe(o:InvitationObservation,valid?:((r:Resident,p:PendingInvitation)=>boolean),allowTimeout=true):InvitationConsequence|undefined {
  const r=this.advance(o);if(!r||!this.live)return;
  if(allowTimeout&&this.live.noticedMs>=INVITATION_OBSERVED_MS)return this.resolve(o,r,undefined,valid);
 }
 answer(o:InvitationObservation,key:string,answerId:string,valid?:((r:Resident,p:PendingInvitation)=>boolean)):InvitationConsequence|undefined {
  if(this.live?.key!==key)return;
  const r=this.advance(o),p=this.live;if(!r||!p?.lastPresented)return;
  const a=p.question.answers.find(x=>x.id===answerId);if(a&&!a.nextId)return this.resolve(o,r,a,valid);
 }
 /** Only a valid exploratory first answer may continue its exact authored node.
  * No new relationship event yet. Lost/unseen continuation cancels without
  * fabricating a completed reply; a genuine final answer/ignore settles once. */
 continue(o:InvitationObservation,key:string,answerId:string,next:(r:Resident,q:InvitationQuestion,a:InvitationAnswer)=>InvitationQuestion|undefined):Readonly<{pending:PendingInvitation;reaction:InvitationReaction;reactionText?:string}>|undefined{
  if(this.live?.key!==key||this.live.turn!==0)return;
  const r=this.advance(o),p=this.live;if(!r||!p?.lastPresented)return;
  const a=p.question.answers.find(x=>x.id===answerId);
  if(!a?.nextId||!p.question.chainId)return;
  let q:InvitationQuestion|undefined;try{q=next(r,p.question,a);}catch{return;}
  if(!q||!validEncounterQuestion(q)||q.id!==a.nextId||q.chainId!==p.question.chainId||q.topic!==p.question.topic||q.answers.some(x=>x.nextId))return;
  const firstDelta=scoreInvitationAnswer(r,a),reaction=scoreBand(firstDelta);
  this.live={...p,question:freezeEncounterQuestion(q),turn:1,promptKey:JSON.stringify([p.key,q.id]),firstDelta,firstAnswerId:a.id,
    noticedMs:0,lastPresented:false,lastAdvanceMs:o.sampleAtMs,unconfirmedMs:0,clockFrozen:false,previous:Object.freeze({chainId:p.question.chainId,topic:p.question.topic,questionId:p.question.id,answerId:a.id,nextId:a.nextId})};
  return {pending:this.pending!,reaction,reactionText:a.reactions?.[reaction]};
 }
 ignore(o:InvitationObservation,key:string,valid?:((r:Resident,p:PendingInvitation)=>boolean)):InvitationConsequence|undefined {
  if(this.live?.key!==key)return;
  const r=this.advance(o);if(r&&this.live?.lastPresented)return this.resolve(o,r,undefined,valid);
 }
}
