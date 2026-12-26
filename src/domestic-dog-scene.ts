import * as pc from "playcanvas";
import { domesticDogModel, dogPoseForAction, type DogPose, type DogTier } from "./domestic-dog-model.ts";
import { domesticDogPresentationAt } from "./domestic-dog.ts";
import { TIME_SCALE } from "./clock.ts";
import { dogAlertVisualKey,dogAlertVisualMesh,DOG_ALERT_VISUAL_LIMIT,type DogAlertVisualKey } from "./dog-alert-visual.ts";
import { createAnimalAttention,ATTENTION_SAMPLE_MS,ATTENTION_TARGET_LIMIT,type AttentionActor,type AttentionLos,type AttentionResult,type AttentionTarget } from "./animal-attention.ts";
import { trackDogWalk } from "./domestic-dog-focus.ts";
import { createDogNativeAlertAuthority,nextNativeDogDepartureTick,dogAlertReserveTicks,type DogAlertAuthorityRead } from "./dog-native-alert-authority.ts";
import { inFocusAdmissionArea, type FocusFootprint } from "./focus-locomotion.ts";
import type { DogPresentationLane } from "./dog-owned-lane.ts";
import { CANONICAL_METRES_PER_SOURCE_UNIT, wrapSourceX, enuToPosition, greatCircleDistance, lonLatToSource, sourceToLonLat, type CanonicalPosition } from "./planet.ts";
import { elevationToRenderY, type LocalRenderFrame } from "./render-frame.ts";

export const DOG_SCENE_LIMIT=4,DOG_IDLE_VISUAL_RADIUS_M=20;
const maxInputs=32, detailRadiusM=62, strideDegrees=180/Math.PI;
type Observation = Readonly<{x:number;z:number;shape:Omit<FocusFootprint,"origin">}>;
type Carry = {origin:{x:number;z:number};walk:NonNullable<ReturnType<typeof trackDogWalk>>};
const projectFocus=(p:{x:number;z:number},o:{x:number;z:number})=>({
  eastM:wrapSourceX(p.x-o.x)*CANONICAL_METRES_PER_SOURCE_UNIT,northM:(o.z-p.z)*CANONICAL_METRES_PER_SOURCE_UNIT,
});
function areaFor(camera:Observation|undefined,carry:{origin:Carry["origin"];walk:Pick<Carry["walk"],"extentM">}) {
  if(!camera)return;
  const area={...camera.shape,origin:projectFocus(camera,carry.origin)};
  return inFocusAdmissionArea({eastM:0,northM:0},area,area.exitBufferM-area.entryBufferM+carry.walk.extentM)?area:undefined;
}
type Projection = ReturnType<LocalRenderFrame["sourceToRender"]>;
type DogNativeState=ReturnType<typeof domesticDogPresentationAt>["state"];
/** The main world supplies a bounded actual actor roster in dog-relative
 * local physical metres (+X east, +Z south, absolute +Y up), and current
 * installed-native LOS. Never derive a target from camera focus. */
export type DogAttentionQuery=Readonly<{code:string;ownerId:string;homeId:string;source:Readonly<{x:number;z:number}>;feetElevationM:number;eyeElevationM:number;bearingRad:number;rangeM:13}>;
export type DogAttentionSnapshot=Readonly<{targets:readonly AttentionTarget[];los:AttentionLos}>;
export type DogAttentionContext=Readonly<{nowMs:number;resolve:(query:DogAttentionQuery)=>DogAttentionSnapshot|undefined;onBark?:(event:Readonly<{dog:DogAttentionQuery;targetId:string;targetKind:"player"|"npc"}>)=>void;
 /** Exact currently installed native lane receipt, not CPU-prepared geometry.
  * Omit until viewport/native support owner can certify every required tile. */
 patrolInstalled?:(receipt:DogPresentationLane)=>boolean}>;
const emptyTargets:readonly AttentionTarget[]=[];
const noLos:AttentionLos=()=>false;
/** Bounded actual owner-local adapter. Attention survives camera selection
 * changes while the same native route is installed; no fabricated actors. */
export function createDogSceneAttention(code:string){
 const controller=createAnimalAttention(code,"dog");
 let sampled=-Infinity,last=-Infinity,alertStart=-Infinity,snapshot:DogAttentionSnapshot={targets:emptyTargets,los:noLos};
 return {step(query:DogAttentionQuery,context:DogAttentionContext){
  if(!Number.isFinite(context.nowMs)||context.nowMs<0||context.nowMs<last||query.code!==code)return undefined;
  last=context.nowMs;
  if(context.nowMs-sampled>=ATTENTION_SAMPLE_MS){
   sampled=context.nowMs;
   try{const q=context.resolve(query);snapshot=q&&q.targets.length<=ATTENTION_TARGET_LIMIT?{targets:q.targets,los:(a,b)=>{try{return q.los(a,b)===true;}catch{return false;}}}:{targets:emptyTargets,los:noLos};}catch{snapshot={targets:emptyTargets,los:noLos};}
  }
  const actor:AttentionActor={id:code,species:"dog",position:{x:0,y:query.eyeElevationM,z:0},headingRad:query.bearingRad};
  const attention=controller.step(context.nowMs,actor,snapshot.targets,snapshot.los);
  if(attention.bark&&attention.targetId!==null&&attention.targetKind!==null){alertStart=context.nowMs;try{context.onBark?.({dog:query,targetId:attention.targetId,targetKind:attention.targetKind});}catch{/* audio is optional; native motion must survive */}}
  return {attention,alertElapsedS:Number.isFinite(alertStart)?(context.nowMs-alertStart)/1000:undefined};
 },suspend(){sampled=-Infinity;snapshot={targets:emptyTargets,los:noLos};}};
}
type StockDogRead=ReturnType<typeof domesticDogPresentationAt>;
type PatrolEntry={receipt:DogPresentationLane;authority:NonNullable<ReturnType<typeof createDogNativeAlertAuthority>>;alert:boolean};
type PatrolBlock={safeAfterTick:number;homeId:string;ownerId:string;reason:string};
const sameStock=(a:StockDogRead,b:StockDogRead)=>a.state.code===b.state.code&&a.state.homeId===b.state.homeId&&a.state.ownerId===b.state.ownerId&&a.state.action===b.state.action&&a.state.atHome===b.state.atHome&&Math.abs(a.state.bearing-b.state.bearing)<1e-8&&Math.abs(a.travelM-b.travelM)<1e-8&&greatCircleDistance(a.state.position,b.state.position)<1e-7&&Math.abs(a.state.position.elevation-b.state.position.elevation)<1e-8;
function installedPatrolReceipt(receipt:DogPresentationLane,context:DogAttentionContext|undefined){
 if(!context?.patrolInstalled||!Number.isFinite(receipt.supportOffsetM)||receipt.supportOffsetM<0||receipt.supportOffsetM>.09)return false;
 try{return context.patrolInstalled(receipt)===true;}catch{return false;}
}
/** Persistent lifecycle for the extra native authority, not animation or a
 * viewport-local synthetic position. A stock cursor remains available for
 * exact handoff; owners with invalidated extra motion stay dark until the
 * reservation has elapsed and a real current receipt is re-admitted. */
export function createDogScenePatrols(){
 const active=new Map<string,PatrolEntry>(),blocked=new Map<string,PatrolBlock>(),consumed=new Set<string>();
 let lastTick=-1;
 function block(code:string,entry:PatrolEntry,tick:number,reason:string){
  const proof=entry.authority.evidence(),safeAfterTick=Math.max(tick,proof.startedAt===null?tick:proof.startedAt+proof.reserveTicks);
  entry.authority.invalidate(reason);active.delete(code);blocked.set(code,{safeAfterTick,homeId:entry.receipt.dog.homeId,ownerId:entry.receipt.dog.ownerId,reason});
 }
 function read(receipt:DogPresentationLane,stock:StockDogRead):DogAlertAuthorityRead|null{
  const id=receipt.dog.code;if(blocked.has(id))return null;
  const owned=active.get(id);
  if(!owned)return {...stock,mode:"native"};
  if(owned.receipt!==receipt)return null;
  const current=owned.authority.read();if(!current)return null;
  // Return to the original stock cursor only at actual state/feet parity.
  // A long hidden gap may let the base resume walking; keep it until aligned.
  if(current.mode==="native"&&sameStock(current,stock)){active.delete(id);return {...stock,mode:"native"};}
  return current;
 }
 return {
  advance(tick:number,routes:readonly DogPresentationLane[],context:DogAttentionContext|undefined,area:(receipt:DogPresentationLane,extentM:number)=>FocusFootprint|undefined){
   if(!Number.isSafeInteger(tick)||tick<0||tick<lastTick){for(const [id,a] of active)block(id,a,Math.max(0,lastTick),"native timeline invalid or rewound");return;}
   lastTick=tick;
   const current=new Map(routes.filter(r=>Number.isFinite(r.supportOffsetM)&&r.supportOffsetM>=0&&r.supportOffsetM<=.09).map(r=>[r.dog.code,r]));
   for(const [code,a] of active){const r=current.get(code);
    if(r!==a.receipt||!installedPatrolReceipt(a.receipt,context)){block(code,a,tick,"exact installed native lane receipt unavailable");continue;}
    const result=a.authority.step(tick,area(r,a.authority.extentM),{receipt:r,installed:true,alert:a.alert});
    if(!result)block(code,a,tick,a.authority.evidence().invalidReason??"extra native authority rejected");
   }
   for(const [code,b] of blocked){const r=current.get(code);if(tick>=b.safeAfterTick){
    // With no visible route after the reservation, the owner is absent and
    // may be admitted later by the unchanged normal native feed. A current
    // visible receipt must positively prove its installed support first.
    if(!r||r.dog.ownerId===b.ownerId&&r.dog.homeId===b.homeId&&installedPatrolReceipt(r,context))blocked.delete(code);
   }}
   // Keep an encounter latch across camera culling, but bound expired owner
   // identities by the current installed route registry. Never erase a live
   // or dark reservation merely because the camera turned away.
   for(const code of consumed)if(!current.has(code)&&!active.has(code)&&!blocked.has(code))consumed.delete(code);
  },
  read,
  observe(receipt:DogPresentationLane,tick:number,stock:StockDogRead,alert:boolean|undefined,context:DogAttentionContext|undefined,area:FocusFootprint|undefined,stockMatchesNative:boolean){
   const code=receipt.dog.code;
   if(blocked.has(code))return null;
   const existing=active.get(code);
   if(alert===undefined)return read(receipt,stock);
   if(!alert)consumed.delete(code);
   if(existing){
    if(existing.receipt!==receipt||!installedPatrolReceipt(receipt,context)){block(code,existing,tick,"exact installed native lane receipt unavailable");return null;}
    existing.alert=alert&&(!consumed.has(code)||existing.authority.evidence().active);
    const r=existing.authority.step(tick,area,{receipt,installed:true,alert:existing.alert});
    if(!r){block(code,existing,tick,existing.authority.evidence().invalidReason??"extra native authority rejected");return null;}
    if(r.mode==="alert")consumed.add(code);
    return read(receipt,stock);
   }
   if(!alert||consumed.has(code)||!stockMatchesNative||stock.state.action!=="home"||!stock.state.atHome||!installedPatrolReceipt(receipt,context)||active.size+blocked.size>=maxInputs)return {...stock,mode:"native"} as const;
   if(nextNativeDogDepartureTick(receipt.dog,tick)-tick<dogAlertReserveTicks(receipt.dog))return {...stock,mode:"native"} as const;
   const origin=receipt.dog.lane[0],authority=createDogNativeAlertAuthority(receipt,tick,p=>projectFocus(p,origin));
   if(!authority||!authority.matchesNative())return {...stock,mode:"native"} as const;
   const initial=authority.read();if(!initial||!sameStock(initial,stock))return {...stock,mode:"native"} as const;
   const r=authority.step(tick,area,{receipt,installed:true,alert:true});
   if(!r||r.mode!=="alert")return {...stock,mode:"native"} as const;
   active.set(code,{receipt,authority,alert:true});consumed.add(code);return r;
  },
  hasReservations:()=>active.size>0||blocked.size>0,
  evidence:()=>({active:[...active.values()].map(a=>{const r=a.authority.read(),len=a.receipt.dog.lane.at(-1)!.distance;return {...a.authority.evidence(),mode:r?.mode??"hidden",action:r?.state.action??null,travelM:r?.travelM??null,cursorM:r?(r.state.action==="returning"?len-r.travelM:r.travelM):null};}),blocked:[...blocked].map(([code,b])=>({code,...b})),consumed:consumed.size}),
  clear(){active.clear();blocked.clear();consumed.clear();lastTick=-1;},
 };
}
export function dogSceneVisualPose(tier:DogTier,state:DogNativeState,travelM:number,tick:number,fraction:number,attention?:AttentionResult,alertElapsedS?:number,near=true){
 const pose=dogPoseForAction(state.action,travelM);
 // The exact native pose stays authoritative; stationary stand is the sole
 // admission to this visual-only cache. Fantasy tick/24 is real elapsed
 // campaign time, so camera culling never restarts the stable SEED phase.
 const visual=near?dogAlertVisualKey(tier,pose,state.code,(tick+fraction)/TIME_SCALE,pose==="stand"?0:1.25,pose==="stand",attention?.headYawRad??0,0,alertElapsedS):null;
 return {pose,visual};
}
type PresentedDog = ReturnType<typeof domesticDogPresentationAt>["state"] & {
  pose:DogPose; visualPoseKey:DogAlertVisualKey|null; yaw:number; projected:Projection; travelM:number; patrolMode:"native"|"alert"; attention?:AttentionResult;
};

/** Present already certified Simulation routes. This module has no access to
 * workers, actor creation, campaign receipts or terrain geometry requests. */
export function createDomesticDogScene(app:pc.AppBase,parent:pc.Entity,frame:LocalRenderFrame) {
  const root=new pc.Entity("Owned domestic dogs"), device=app.graphicsDevice, material=new pc.StandardMaterial();
  root.enabled=false;parent.addChild(root);
  material.diffuseVertexColor=true;
  (material as pc.StandardMaterial & {vertexColorGamma:boolean}).vertexColorGamma=true;
  material.specular=new pc.Color(.025,.02,.015);material.update();
  function createBatch(tier:DogTier,pose:DogPose,visual:DogAlertVisualKey|null) {
    const data=visual?dogAlertVisualMesh(visual):domesticDogModel(tier,pose), mesh=new pc.Mesh(device);
    mesh.setPositions(data.positions);
    mesh.setNormals(pc.calculateNormals(data.positions,Uint16Array.from({length:data.positions.length/3},(_,i)=>i)));
    mesh.setColors32(data.colors);mesh.update(pc.PRIMITIVE_TRIANGLES);
    const storage=new Float32Array(DOG_SCENE_LIMIT*16), buffer=new pc.VertexBuffer(device,
      pc.VertexFormat.getDefaultInstancingFormat(device),DOG_SCENE_LIMIT,{data:storage,usage:pc.BUFFER_DYNAMIC});
    const entity=new pc.Entity(`Dog ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â¢ ${tier} ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â¢ ${pose}`), instance=new pc.MeshInstance(mesh,material);
    instance.setInstancing(buffer,false);
    entity.addComponent("render",{meshInstances:[instance],layers:[pc.LAYERID_WORLD],castShadows:false,receiveShadows:true});
    entity.enabled=false;root.addChild(entity);
    return {entity,instance,mesh,buffer,storage,triangles:data.triangles,count:0};
  }
  const batches=new Map<string,ReturnType<typeof createBatch>>(), matrix=new pc.Mat4(), orientation=new pc.Quat(), p=new pc.Vec3(),
    unit=elevationToRenderY(1),scale=new pc.Vec3(unit,unit,unit);
  let visible:PresentedDog[]=[], tier:DogTier="hero", previous:readonly DogPresentationLane[]|null=null, tick=-1,
    x0=NaN,z0=NaN,phase=-1,revision=-1,disposed=false;
  let previousCamera:Observation|undefined, movementTick=-1;
  const movement=new Map<string,Carry>();
  const patrols=createDogScenePatrols();
  const attentionOwners=new Map<string,{homeId:string;ownerId:string;controller:ReturnType<typeof createDogSceneAttention>}>();
  let attentionContextBefore:DogAttentionContext|undefined,attentionMsBefore=NaN,barkPulses=0;
  function retainAttentionOwners(routes:readonly DogPresentationLane[]){
    for(const [code,current] of attentionOwners)if(!routes.some(r=>r.dog.code===code&&r.dog.homeId===current.homeId&&r.dog.ownerId===current.ownerId&&Number.isFinite(r.supportOffsetM)&&r.supportOffsetM>=0&&r.supportOffsetM<=.09))attentionOwners.delete(code);
  }
  function attentionFor(state:DogNativeState,supportOffsetM:number,context:DogAttentionContext|undefined){
    if(!context||tier!=="hero")return undefined;
    const source=lonLatToSource(state.position.lon,state.position.lat),feetElevationM=state.position.elevation+supportOffsetM;
    const query:DogAttentionQuery={code:state.code,ownerId:state.ownerId,homeId:state.homeId,source,feetElevationM,eyeElevationM:feetElevationM+.55,bearingRad:state.bearing,rangeM:13};
    let current=attentionOwners.get(state.code);
    if(!current){if(attentionOwners.size>=maxInputs)return undefined;current={homeId:state.homeId,ownerId:state.ownerId,controller:createDogSceneAttention(state.code)};attentionOwners.set(state.code,current);}
    return current.controller.step(query,{...context,onBark:event=>{barkPulses++;context.onBark?.(event);}});
  }
  function advance(nextTick:number,focus?:Observation) {
    if(nextTick<movementTick){movement.clear();attentionOwners.clear();previousCamera=undefined;}
    movementTick=nextTick;
    for(const [code,carry] of movement){
      carry.walk.step(nextTick,areaFor(previousCamera,carry));
      if(!areaFor(focus,carry)&&carry.walk.matchesNative())movement.delete(code);
    }
    previousCamera=focus;
  }
  function clear(){root.enabled=false;visible=[];previous=null;for(const a of attentionOwners.values())a.controller.suspend();}
  const project=(state:CanonicalPosition)=>{
    const q=lonLatToSource(state.lon,state.lat);
    return frame.sourceToRender(q.x,q.z,state.elevation);
  };
  function destroy() {
    if(disposed)return;
    disposed=true;app.off("destroy",destroy);clear();movement.clear();patrols.clear();attentionOwners.clear();root.destroy();
    for(const b of batches.values()){b.mesh.destroy();b.buffer.destroy();}
    batches.clear();material.destroy();
  }
  app.once("destroy",destroy);
  return {
    clearFocus(fantasyTick:number){if(!disposed)advance(fantasyTick);},
    update(routes:readonly DogPresentationLane[],focusX:number,focusZ:number,halfHeightM:number,fantasyTick:number,fraction=0,
      focusArea?:Observation,enabled=true,attentionContext?:DogAttentionContext) {
      if(disposed)return;
      if(!Number.isSafeInteger(fantasyTick)||fantasyTick<0){clear();return;}
      const priorFocus=previousCamera;
      advance(fantasyTick,focusArea);
      // The extra route cursor uses the previous actual focus interval just
      // like the stock walk, even if current camera/tier changes. Without
      // the exact installed receipt it is dark, never a fallback position.
      patrols.advance(fantasyTick,routes.length<=maxInputs?routes:[],attentionContext,(receipt,extentM)=>areaFor(priorFocus,{origin:receipt.dog.lane[0],walk:{extentM}}));
      if(![focusX,focusZ,halfHeightM,fraction].every(Number.isFinite)||halfHeightM<=0||halfHeightM>=70||routes.length>maxInputs
        ||fraction<0||fraction>=1){clear();return;}
      retainAttentionOwners(routes);
      if(focusArea)for(const {dog,supportOffsetM} of routes){
        if(movement.has(dog.code)||!Number.isFinite(supportOffsetM)||supportOffsetM<0||supportOffsetM>.09)continue;
        const origin=dog.lane[0],walk=trackDogWalk(dog,fantasyTick,p=>projectFocus(p,origin));
        if(walk&&areaFor(focusArea,{origin,walk}))movement.set(dog.code,{origin,walk});
      }
      if(!enabled||!routes.length){if(previous)clear();return;}
      const wanted=halfHeightM<20?"hero":"close", rev=frame.stats.rebases;
      if(!attentionContext||wanted!=="hero")for(const a of attentionOwners.values())a.controller.suspend();
      // Normal legacy early-out is unchanged without actual-attention input.
      // Explicit monotonic context may advance target/alert even at pinned tick.
      if(previous===routes&&x0===focusX&&z0===focusZ&&tick===fantasyTick&&phase===fraction&&tier===wanted&&revision===rev&&attentionContext===attentionContextBefore&&(!attentionContext||attentionContext.nowMs===attentionMsBefore)&&!patrols.hasReservations())return;
      attentionContextBefore=attentionContext;attentionMsBefore=attentionContext?.nowMs??NaN;
      const focus=sourceToLonLat(focusX,focusZ), codes=new Set<string>();
      x0=focusX;z0=focusZ;revision=rev;tick=fantasyTick;phase=fraction;tier=wanted;previous=routes;
      const gathered=routes.flatMap(receipt=>{
        const {dog:route,supportOffsetM}=receipt;
        if(!Number.isFinite(supportOffsetM)||supportOffsetM<0||supportOffsetM>.09)return [];
        if(codes.has(route.code))return [];
        codes.add(route.code);
        const walk=movement.get(route.code)?.walk,stock=walk?.read()??domesticDogPresentationAt(route,tick,phase),current=patrols.read(receipt,stock);
        if(!current)return [];
        const {state,travelM,mode}=current,distance=greatCircleDistance(focus,state.position);
        return distance<=detailRadiusM?[{receipt,stock,stockMatchesNative:walk?.matchesNative()??true,state,distance,supportOffsetM,travelM,mode}]:[];
      }).sort((a,b)=>a.distance-b.distance||(a.state.code<b.state.code?-1:a.state.code>b.state.code?1:0)).slice(0,DOG_SCENE_LIMIT);
      for(const b of batches.values())b.count=0;
      visible=gathered.flatMap(({receipt,stock,stockMatchesNative,state,distance,supportOffsetM})=>{
        const observed=attentionFor(state,supportOffsetM,attentionContext),carry=movement.get(state.code),current=patrols.observe(receipt,tick,stock,observed?.attention.alert,attentionContext,carry?areaFor(focusArea,carry):undefined,stockMatchesNative);
        if(!current)return [];
        const {state:presented,travelM,mode:patrolMode}=current;
        const projected=project(presented.position),next=project(enuToPosition({east:Math.sin(presented.bearing),
          north:Math.cos(presented.bearing),up:0},presented.position)),
          yaw=Math.atan2(next.x-projected.x,next.z-projected.z)*strideDegrees;
        const {pose,visual}=dogSceneVisualPose(tier,presented,travelM,tick,phase,observed?.attention,observed?.alertElapsedS,distance<=DOG_IDLE_VISUAL_RADIUS_M),key=visual?`${tier}/visual/${visual}`:`${tier}/${pose}`;
        let b=batches.get(key);
        if(!b){b=createBatch(tier,pose,visual);batches.set(key,b);}
        orientation.setFromEulerAngles(0,yaw,0);
        projected.y+=elevationToRenderY(supportOffsetM);
        p.set(projected.x,projected.y,projected.z);
        b.storage.set(matrix.setTRS(p,orientation,scale).data,b.count++*16);
        return [{ ...presented,pose,visualPoseKey:visual,yaw,projected,travelM,patrolMode,...(observed?{attention:observed.attention}:{}) }];
      });
      for(const b of batches.values()){
        b.instance.instancingCount=b.count;b.entity.enabled=b.count>0;
        if(b.count)b.buffer.setData(b.storage);
      }
      root.enabled=visible.length>0;
    },
    evidence:()=>({tier,visible,barkPulses,patrols:patrols.evidence(),visualCacheLimit:DOG_ALERT_VISUAL_LIMIT,visualBatches:[...batches.keys()].filter(k=>k.startsWith("hero/visual/")).length,drawBatches:root.enabled?[...batches.values()].filter(b=>b.count).length:0,
      triangles:root.enabled?[...batches.values()].reduce((n,b)=>n+b.count*b.triangles,0):0}),
    destroy,
  };
}
