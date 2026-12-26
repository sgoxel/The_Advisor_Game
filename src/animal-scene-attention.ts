import {createAnimalAttention,ATTENTION_TARGET_LIMIT,type AttentionSpecies,type AttentionTarget,type AttentionLos} from "./animal-attention.ts";
import {positionToEnu,greatCircleDistance,type CanonicalPosition} from "./planet.ts";

export type SceneAttentionTarget=Readonly<{id:string;kind:"player"|"npc";position:CanonicalPosition}>;
type Visibility=(from:CanonicalPosition,to:CanonicalPosition,eyeM:number)=>boolean;
type Entry={controller:ReturnType<typeof createAnimalAttention>;seen:number;sampled:number;value:number|undefined};

/** Actual ground-state roster only; never screen/frustum/camera heading. */
export function createSceneAnimalAttention(){
 let epoch:object|undefined,roster:readonly SceneAttentionTarget[]=[],stamp=-Infinity,visibility:Visibility|undefined;
 const controllers=new Map<string,Entry>();
 function update(owner:object|undefined,nowMs:number,targets:readonly SceneAttentionTarget[],canSee?:Visibility){
   if(owner!==epoch){controllers.clear();epoch=owner;}
   stamp=nowMs;roster=owner?targets.slice(0,ATTENTION_TARGET_LIMIT):[];visibility=owner?canSee:undefined;
   for(const [key,e] of controllers)if(nowMs-e.seen>1000)controllers.delete(key);
 }
 function prepare(owner:object|undefined,nowMs:number,base:CanonicalPosition,eyeM:number,rangeM:number){
   if(!owner||owner!==epoch||!visibility||nowMs-stamp>450||nowMs<stamp||!Number.isFinite(eyeM))return;
   const map=new Map<string,SceneAttentionTarget>();
   const targets:AttentionTarget[]=[];
   for(const r of roster){
     if(!r.id||map.has(r.id)||greatCircleDistance(base,r.position)>rangeM)continue;
     const d=positionToEnu(r.position,base);
     if(![d.east,d.north].every(Number.isFinite))continue;
     map.set(r.id,r);targets.push({id:r.id,kind:r.kind,position:{x:d.east,z:-d.north,y:r.position.elevation+1.2}});
   }
   const los:AttentionLos=(_from,to)=>{
     const target=map.get(to.id);return !!target&&visibility?.(base,target.position,eyeM)===true;
   };
   return {targets,los};
 }
 function resolve(owner:object|undefined,nowMs:number,species:AttentionSpecies,code:string,base:CanonicalPosition,bearingRad:number,eyeM:number,rangeM:number){
   if(!owner||owner!==epoch||!visibility||nowMs-stamp>450||nowMs<stamp||!code)return;
   const key=species+"/"+code;
   let e=controllers.get(key);
   if(!e){if(controllers.size>=64)return;e={controller:createAnimalAttention(code,species),seen:nowMs,sampled:-Infinity,value:undefined};controllers.set(key,e);}
   e.seen=nowMs;
   if(nowMs-e.sampled<200)return e.value;
   const prepared=prepare(owner,nowMs,base,eyeM,rangeM);
   if(!prepared)return;
   e.sampled=nowMs;
   const r=e.controller.step(nowMs,{id:code,species,position:{x:0,z:0,y:base.elevation+eyeM},headingRad:bearingRad},prepared.targets,prepared.los);
   return e.value=r.targetId!==null?r.headYawRad:undefined;
 }
 return {update,prepare,resolve};
}
