/** Actor-relative attention. Coordinates are local physical metres: +X east,
 * +Z south, +Y up. No camera or rendering state is accepted by this API.
 * Caller supplies bounded actual nearby actor roster and authoritative LOS. */
export type AttentionSpecies="dog"|"wolf"|"rabbit"|"gazelle"|"deer"|"boar"|"bear"|"bird"|"other";
export type AttentionProfile=Readonly<{rangeM:number;retainM:number;fovRad:number;maxGazeRad:number;turnRadPerSecond:number;maxHeightDeltaM:number;barkCooldownMs?:number}>;
const rad=(d:number)=>d*Math.PI/180;
const profile=(rangeM:number,retainM:number,fov:number,gaze:number,height:number,barkCooldownMs?:number):AttentionProfile=>Object.freeze({rangeM,retainM,fovRad:rad(fov),maxGazeRad:rad(gaze),turnRadPerSecond:rad(150),maxHeightDeltaM:height,...(barkCooldownMs===undefined?{}:{barkCooldownMs})});
export const ANIMAL_ATTENTION_PROFILES:Readonly<Record<AttentionSpecies,AttentionProfile>>=Object.freeze({dog:profile(10,13,150,65,3,5000),wolf:profile(14,17,145,60,3),rabbit:profile(7,9,220,65,3),gazelle:profile(12,15,210,70,3),deer:profile(12,15,210,70,3),boar:profile(10,13,155,55,3),bear:profile(13,16,155,60,4),bird:profile(9,11,220,75,5),other:profile(8,10,150,50,3)});
export type AttentionPoint=Readonly<{x:number;y:number;z:number}>;
export type AttentionActor=Readonly<{id:string;species:AttentionSpecies;position:AttentionPoint;headingRad:number}>;
export type AttentionTarget=Readonly<{id:string;kind:"player"|"npc";position:AttentionPoint}>;
export type AttentionLos=(actor:AttentionActor,target:AttentionTarget)=>boolean;
export type AttentionResult=Readonly<{targetId:string|null;targetKind:AttentionTarget["kind"]|null;headYawRad:number;alert:boolean;bark:boolean}>;
export const ATTENTION_SAMPLE_MS=200,ATTENTION_TARGET_LIMIT=32;
const finite=(v:AttentionPoint)=>[v.x,v.y,v.z].every(Number.isFinite);
const wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
const clamp=(a:number,n:number)=>Math.max(-n,Math.min(n,a));
/** A distinct controller belongs to one stable native actor and owner epoch.
 * Dispose it when that owner is evicted; never create a target from the view.
 * Unknown LOS, invalid roster/position or epoch mismatch fails closed. */
export function createAnimalAttention(id:string,species:AttentionSpecies){
 if(!id)throw new RangeError("native actor id required");
 const p=ANIMAL_ATTENTION_PROFILES[species];if(!p)throw new RangeError("unknown species");
 let sampled=-Infinity,last=-Infinity,lastBark=-Infinity,targetId:string|null=null,targetKind:AttentionTarget["kind"]|null=null,wanted=0,headYawRad=0;
 function clear(){targetId=null;targetKind=null;wanted=0;}
 function result(bark=false):AttentionResult{return {targetId,targetKind,headYawRad,alert:targetId!==null,bark};}
 return {step(nowMs:number,actor:AttentionActor,targets:readonly AttentionTarget[],los:AttentionLos):AttentionResult{
  if(!Number.isFinite(nowMs)||nowMs<0||nowMs<last)throw new RangeError("monotonic attention time required");
  const elapsed=Number.isFinite(last)?Math.min(ATTENTION_SAMPLE_MS,nowMs-last)/1000:0;last=nowMs;
  let bark=false;
  if(actor.id!==id||actor.species!==species||!finite(actor.position)||!Number.isFinite(actor.headingRad)||targets.length>ATTENTION_TARGET_LIMIT){clear();sampled=nowMs;}
  else if(nowMs-sampled>=ATTENTION_SAMPLE_MS){
   sampled=nowMs;const before=targetId;
   let selected:{id:string;kind:AttentionTarget["kind"];d:number;yaw:number}|undefined;
   const seen=new Set<string>();
   for(const t of targets){
    if(!t.id||t.id===id||seen.has(t.id)||!finite(t.position)||(t.kind!=="npc"&&t.kind!=="player"))continue;seen.add(t.id);
    const dx=t.position.x-actor.position.x,dz=t.position.z-actor.position.z,dy=t.position.y-actor.position.y,d=Math.hypot(dx,dz);
    const retained=t.id===before;if(d<.02||d>(retained?p.retainM:p.rangeM)||Math.abs(dy)>p.maxHeightDeltaM)continue;
    const yaw=wrap(Math.atan2(dx,-dz)-actor.headingRad);
    // The retention cone never exceeds the animal's true FOV. Initial
    // admission is inset 5 degrees so boundary jitter cannot reacquire.
    if(Math.abs(yaw)>p.fovRad*.5-(retained?0:rad(5)))continue;
    if(!los(actor,t))continue;
    const q={id:t.id,kind:t.kind,d,yaw};
    if(retained){selected=q;break;}
    if(!selected||q.d<selected.d||q.d===selected.d&&q.id<selected.id)selected=q;
   }
   if(selected){targetId=selected.id;targetKind=selected.kind;wanted=clamp(selected.yaw,p.maxGazeRad);
    if(before===null&&p.barkCooldownMs!==undefined&&nowMs-lastBark>=p.barkCooldownMs){lastBark=nowMs;bark=true;}
   }else clear();
  }
  headYawRad=clamp(headYawRad+clamp(wanted-headYawRad,p.turnRadPerSecond*elapsed),p.maxGazeRad);
  return result(bark);
 },read:()=>result()};
}
