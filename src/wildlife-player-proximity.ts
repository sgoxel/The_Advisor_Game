import {TIME_SCALE} from "./clock.ts";
import {enuToPosition,greatCircleDistance,normalizeLongitude,type CanonicalPosition} from "./planet.ts";
export type WildlifeSpecies="wolf"|"rabbit"|"gazelle";
export type WildlifeReaction="chase"|"attack"|"cooldown"|"flee"|"recover";
export const WILDLIFE_REACTION_PROFILES=Object.freeze({
 wolf:{enterM:8,exitM:13,speedMps:4.2,returnMps:1.65,radiusM:.65,heightM:.85,reachM:1.15,maxRangeM:20,grade:.40},
 rabbit:{enterM:5,exitM:9,speedMps:3.8,returnMps:.45,radiusM:.20,heightM:.32,reachM:0,maxRangeM:16,grade:.46},
 gazelle:{enterM:7,exitM:12,speedMps:5.0,returnMps:1.2,radiusM:.90,heightM:1.25,reachM:0,maxRangeM:20,grade:.36},
} as const);
export type WildlifeProfile=typeof WILDLIFE_REACTION_PROFILES[WildlifeSpecies];
export type WildlifeReactionContext=Readonly<{player:CanonicalPosition;
  step:(species:WildlifeSpecies,from:CanonicalPosition,to:CanonicalPosition)=>CanonicalPosition|undefined;
  contact:(species:WildlifeSpecies,from:CanonicalPosition,to:CanonicalPosition)=>boolean}>;
export type WildlifeReactionState=Readonly<{code:string;species:WildlifeSpecies;position:CanonicalPosition;bearing:number;reaction:WildlifeReaction;travelledM:number;moving:boolean;attackStartedTick?:number}>;
type Track={state:WildlifeReactionState;anchor:CanonicalPosition;tick:number;attackUntil:number;cooldownUntil:number;flankSide:number;flankM:number};
export const WOLF_ATTACK_WINDOW_TICKS=Math.ceil(.45*TIME_SCALE), WOLF_ATTACK_COOLDOWN_TICKS=Math.ceil(2.4*TIME_SCALE);
const MAX_TRACKS=64, MAX_STEP_M=.20, ATTACK_TICKS=WOLF_ATTACK_WINDOW_TICKS, COOLDOWN_TICKS=WOLF_ATTACK_COOLDOWN_TICKS;
const finite=(p:CanonicalPosition)=>[p.lon,p.lat,p.elevation].every(Number.isFinite)&&Math.abs(p.lat)<=Math.PI/2;
function bearing(a:CanonicalPosition,b:CanonicalPosition){const lon=normalizeLongitude(b.lon-a.lon);return Math.atan2(Math.sin(lon)*Math.cos(b.lat),Math.cos(a.lat)*Math.sin(b.lat)-Math.sin(a.lat)*Math.cos(b.lat)*Math.cos(lon));}
const towards=(p:CanonicalPosition,yaw:number,d:number)=>enuToPosition({east:Math.sin(yaw)*d,north:Math.cos(yaw)*d,up:0},p);
/** Shared campaign-session reaction authority. Native schedules remain the base;
 * acquired identities retain their physical position until checked reunion.
 * No camera vector, drawing tier, model availability or random draw is input. */
export function createWildlifePlayerProximity(onAttack:(event:Readonly<{code:string;tick:number;position:CanonicalPosition}>)=>void=()=>{}){
 const tracks=new Map<string,Track>();let attacks=0;
 const groupClear=(code:string,species:WildlifeSpecies,p:CanonicalPosition)=>{
   for(const [other,t] of tracks)if(other!==code&&Math.abs(t.state.position.elevation-p.elevation)<1&&greatCircleDistance(t.state.position,p)<(WILDLIFE_REACTION_PROFILES[species].radiusM+WILDLIFE_REACTION_PROFILES[t.state.species].radiusM))return false;
   return true;
 };
 function resolve(species:WildlifeSpecies,code:string,base:CanonicalPosition,tick:number,context?:WildlifeReactionContext):WildlifeReactionState|undefined{
  if(!code||!finite(base)||!Number.isSafeInteger(tick)||tick<0)return;
  const cfg=WILDLIFE_REACTION_PROFILES[species],predator=species==="wolf",target=context?.player;
  let t=tracks.get(code);if(t&&t.state.species!==species)return;
  const range=(p:CanonicalPosition)=>target&&finite(target)&&Math.abs(target.elevation-p.elevation)<1.4?greatCircleDistance(p,target):Infinity;
  if(!t){if(!context||range(base)>cfg.enterM||tracks.size>=MAX_TRACKS)return;
   const yaw=bearing(base,target!)+(predator?0:Math.PI);
   // Native evidence must certify a first small lawful movement or contact.
   // Permit deterministic oblique progress around an obstruction, never a jump.
   const initialRange=range(base),possible=[0,Math.PI/4,-Math.PI/4].some(offset=>{
    const candidate=towards(base,yaw+offset,MAX_STEP_M),d=range(candidate);
    return (predator?d<initialRange:d>initialRange)&&groupClear(code,species,candidate)&&!!context.step(species,base,candidate);
   });
   if(!possible&&!(predator&&initialRange<=cfg.reachM&&context.contact(species,base,target!)))return;
   t={state:{code,species,position:base,bearing:yaw,reaction:predator?"chase":"flee",travelledM:0,moving:false},anchor:base,tick,attackUntil:0,cooldownUntil:0,flankSide:0,flankM:0};tracks.set(code,t);return t.state;
  }
  if(tick<t.tick){t.tick=tick;t.attackUntil=0;t.cooldownUntil=0;t.flankSide=0;t.flankM=0;t.state={...t.state,reaction:"recover",moving:false,attackStartedTick:undefined};return t.state;}
  const ticks=Math.min(4,tick-t.tick);if(!ticks)return t.state;t.tick=tick;
  let {position,bearing:yaw,reaction,travelledM}=t.state;let moving=false;
  if(!context){t.state={...t.state,reaction:"recover",moving:false,attackStartedTick:undefined};return t.state;}
  const d=range(position), toAnchor=greatCircleDistance(position,t.anchor);
  if(reaction==="attack"&&tick<t.attackUntil){t.state={...t.state,moving:false};return t.state;}
  if(reaction==="attack"||reaction==="cooldown")reaction=tick<t.cooldownUntil?"cooldown":d<cfg.exitM?"chase":"recover";
  if(reaction==="recover"&&d<=cfg.enterM&&toAnchor<cfg.maxRangeM){reaction=predator?"chase":"flee";t.flankSide=0;t.flankM=0;}
  // A prey that has reached safe separation waits there while the player
  // remains near its original range; do not repeatedly run back toward danger.
  if(!predator&&reaction==="flee"&&(d>=cfg.exitM||toAnchor>=cfg.maxRangeM)&&range(t.anchor)<cfg.exitM){t.state={...t.state,moving:false};return t.state;}
  if(d>=cfg.exitM||toAnchor>=cfg.maxRangeM)reaction="recover";
  if(predator&&reaction==="chase"&&d<=cfg.reachM&&tick>=t.cooldownUntil&&target&&context.contact(species,position,target)){
   yaw=bearing(position,target);
   // A short genuine lunge, never a renderer-only root motion. Keep at least
   // .86 m separation and recheck the same native swept body and group lane.
   const lunge=Math.min(.16,Math.max(0,d-.86));
   if(lunge>.002){const candidate=towards(position,yaw,lunge),hit=groupClear(code,species,candidate)?context.step(species,position,candidate):undefined;
    if(hit&&finite(hit)&&greatCircleDistance(position,hit)<=lunge+.002){travelledM+=greatCircleDistance(position,hit);position=hit;}}
   t.flankSide=0;t.flankM=0;t.attackUntil=tick+ATTACK_TICKS;t.cooldownUntil=t.attackUntil+COOLDOWN_TICKS;reaction="attack";
   t.state={...t.state,position,bearing:yaw,travelledM,reaction,moving:false,attackStartedTick:tick};attacks++;onAttack({code,tick,position});return t.state;
  }
  if(reaction==="cooldown"){t.state={...t.state,reaction,moving:false,attackStartedTick:undefined};return t.state;}
  const recovering=reaction==="recover",goal=recovering?base:target;
  if(!goal||!finite(goal))return t.state;
  let remaining=(recovering?cfg.returnMps:cfg.speedMps)*ticks/TIME_SCALE;
  while(remaining>1e-6){
   const dist=greatCircleDistance(position,goal);
   if(recovering&&dist<.0001){tracks.delete(code);return;}
   const step=Math.min(MAX_STEP_M,remaining,recovering?dist:predator?Math.max(0,dist-cfg.reachM+.02):remaining);if(step<=1e-6)break;
   const direct=bearing(position,goal)+(reaction==="flee"?Math.PI:0);let next:CanonicalPosition|undefined;let packBlocked=false;
   for(const offset of [0,Math.PI/4,-Math.PI/4,Math.PI/2,-Math.PI/2]){
    const candidate=towards(position,direct+offset,step),nextDistance=greatCircleDistance(candidate,goal);
    if(!recovering&&greatCircleDistance(candidate,t.anchor)>cfg.maxRangeM+.001)continue;
    if(reaction==="flee"?nextDistance<=dist+1e-4:nextDistance>=dist-1e-4)continue;
    if(!groupClear(code,species,candidate)){packBlocked=true;continue;}
    const lawful=context.step(species,position,candidate);if(!lawful||!finite(lawful))continue;
    const moved=greatCircleDistance(position,lawful);if(moved>step+.002||moved<1e-5)continue;
    next=lawful;yaw=bearing(position,next);travelledM+=moved;moving=true;break;
   }
   // A pack member can be physically boxed out by an ally in front even
   // when a lawful lateral lane exists. A short, stable-sided flank is
   // permitted only when the ordinary progress choices were pack-blocked.
   // Bound the detour per chase and certify the same native body sweep;
   // check the intermediate group radius too. No wider contact distance.
   if(!next&&predator&&reaction==="chase"&&packBlocked&&dist>cfg.reachM&&t.flankM<4){
    for(const side of t.flankSide?[t.flankSide]:[1,-1]){
     const flankStep=Math.min(step,4-t.flankM),angle=direct+side*Math.PI/2;
     const candidate=towards(position,angle,flankStep),mid=towards(position,angle,flankStep/2);
     if(greatCircleDistance(candidate,t.anchor)>cfg.maxRangeM+.001||!groupClear(code,species,mid)||!groupClear(code,species,candidate))continue;
     const lawful=context.step(species,position,candidate);if(!lawful||!finite(lawful)||!groupClear(code,species,lawful))continue;
     const moved=greatCircleDistance(position,lawful);if(moved>flankStep+.002||moved<1e-5)continue;
     t.flankSide=side;t.flankM+=moved;next=lawful;yaw=bearing(position,next);travelledM+=moved;moving=true;break;
    }
   }
   if(!next)break;position=next;remaining-=step;
  }
  t.state={code,species,position,bearing:yaw,reaction,travelledM,moving};return t.state;
 }
 return {resolve,current:(code:string)=>tracks.get(code)?.state,evidence:()=>({attacks,tracks:[...tracks.values()].map(t=>t.state)})};
}
export type WildlifePlayerProximity=ReturnType<typeof createWildlifePlayerProximity>;
export type WildlifeReactionResolver=(species:WildlifeSpecies,code:string,base:CanonicalPosition)=>WildlifeReactionState|undefined;
