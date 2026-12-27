import * as pc from "playcanvas";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE} from "./planet.ts";
import {type PropVec3,type PropDamageState,propDamageFromImpact,PROP_PHYSICS_PROFILES as profiles} from "./prop-physics-profile.ts";
import {type ResidencePhysicsProp} from "./prop-physics-pilot.ts";
import {createPropSolver,type PropAmmoBackend} from "./prop-physics-solver.ts";

import {createMedievalPropMesh,createMedievalPropSurface,type MedievalPropKind} from "./medieval-prop-art.ts";

type Factory=(config:{locateFile:(name:string)=>string})=>Promise<PropAmmoBackend>;
let backend:Promise<PropAmmoBackend>|undefined;
export function loadOfficialPilotAmmo(){
 if(backend)return backend;
 backend=new Promise<PropAmmoBackend>((resolve,reject)=>{
   const script=document.createElement("script");
   script.src=new URL("./advisor-physics/ammo.js",document.baseURI).href;
   script.onload=()=>{
     try{
       const ammo=(window as typeof window & {Ammo?:Factory}).Ammo;
       if(typeof ammo!=="function"){reject(new Error("Ammo initializer unavailable"));return;}
       ammo({locateFile:()=>new URL("./advisor-physics/ammo.wasm",document.baseURI).href}).then(resolve,reject);
     }catch(e){reject(e);}
     finally{script.remove();}
   };
   script.onerror=()=>{script.remove();reject(new Error("Object physics assets unavailable"));};
   document.head.append(script);
 }).catch(e=>{backend=undefined;throw e;});
 return backend;
}
type Point=Readonly<{x:number;y:number;z:number}>;
type Visual={spec:ResidencePhysicsProp;entity:pc.Entity;centreM:PropVec3;yawRad?:number;radiusM:number;damage:PropDamageState};
import type {PilotFracture} from "./residence-prop-save.ts";
import {eligiblePilotMove,settledPilotMove,pilotMoveYaw,type PilotMove,type PilotMovePeer,type PilotMoveSnapshot} from "./residence-prop-move.ts";
export {readSavedPilotMoves,saveAcceptedPilotMove,pilotMoveIsDefault} from "./residence-prop-move.ts";
export {readSavedPilotBreaks,saveAcceptedPilotBreak} from "./residence-prop-save.ts";
const SHARD_PLACEMENTS=[[-.115,-.045,.033,26],[.072,.085,.039,-31],[.091,-.093,.025,71],[-.075,.109,.022,-55]] as const;
// The profile uses game severity, not a literal solver impulse. Calibrated
// on the unchanged Millwell tabletop: soft .30, hard 5.72 in this solver.
const PILOT_DAMAGE_SCALE=2.2;
const colours={crate:"#b17a44",loadedCrate:"#795133",barrel:"#91634d",vase:"#6ba095"} as const;
type PropsInput=Readonly<{
 parent:pc.Entity; device:pc.GraphicsDevice; specs:readonly ResidencePhysicsProp[];
 project(a:number,z:number,y:number):Point;halfWidthM:number;nearM:number;farM:number;
 table:readonly[number,number,number,number,number];
 savedFracture(id:string):PilotFracture|undefined;
 saveFracture(id:string,value:PilotFracture):void;
 savedMove?(id:string):PilotMove|undefined;
 saveMove?(id:string,value:PilotMove,peers:readonly PilotMovePeer[]):void;
}>;

/** Bounded field pilot: one prepared room, no boot dependency or unrestricted
 * gameplay entry. Physics uses the existing PlayCanvas-compatible backend,
 * author-space metres, and one short-lived sector. */
export function mountResidencePropPilot(input:PropsInput){
 const visual=new Map<string,Visual>(),meshes=new Map<string,pc.Mesh>(),shards:pc.Entity[]=[];
 const surface=createMedievalPropSurface(input.device);
 const base=input.project(0,0,0),axis=input.project(1,0,0);
 const baseRotation=new pc.Quat().setFromEulerAngles(0,Math.atan2(base.z-axis.z,axis.x-base.x)*180/Math.PI,0),localRotation=new pc.Quat(),outRotation=new pc.Quat();
 let alive=true,error:string|undefined,pending=false,solver:ReturnType<typeof createPropSolver>|undefined,pushes=0,tosses=0,lastPushed:string|undefined,lastTossed:string|undefined;
 let maxTossContact=0,breakEvents=0,restoredBreaks=0;
 function addBrokenVisual(v:Visual,value:PilotFracture){
  const fragmentMesh=meshes.get("fragment")??createMedievalPropMesh(input.device,"plate");
  meshes.set("fragment",fragmentMesh);
  if(!Number.isInteger(value.pieces)||value.pieces<2||value.pieces>4||shards.length+value.pieces>4)return false;
  const {halfWidthM:w,nearM:n,farM:f,table}=input;
  const [l,N,r,F,h]=table;
  const [x,y,z]=value.centreM;
  const clip=(x:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,x));
  const support=y>h&&x>=l&&x<=r&&z>=N&&z<=F;
  for(let i=0;i<value.pieces;i++){
   const [dx,dz,pad,angle]=SHARD_PLACEMENTS[i];
   const a=clip(x+dx,support?l+.08:-w+.08,support?r-.08:w-.08);
   const b=clip(z+dz,support?N+.08:n+.08,support?F-.08:f-.08);
   const q=input.project(a,b,(support?h:0)+pad*.45);
   const shard=new pc.Entity("Ceramic shard");
   shard.addComponent("render",{meshInstances:[new pc.MeshInstance(fragmentMesh,surface.material)],castShadows:false,receiveShadows:true});

   input.parent.addChild(shard);
   shard.setLocalScale((.10-i*.011)/SCALE,pad/SCALE,(.08+i*.007)/SCALE);
   shard.setLocalPosition(q.x,q.y,q.z);
   localRotation.setFromEulerAngles(2*i,angle,3*i);
   shard.setLocalRotation(outRotation.mul2(baseRotation,localRotation));
   shards.push(shard);
  }
  v.damage="broken";v.centreM=value.centreM;v.entity.enabled=false;
  return true;
 }
 for(const spec of input.specs){
  if(!(spec.profile in colours))continue;
  const p=profiles[spec.profile],entity=new pc.Entity("Physics "+spec.slot);
  const mesh=meshes.get(spec.profile)??createMedievalPropMesh(input.device,spec.profile as MedievalPropKind,0);
  meshes.set(spec.profile,mesh);
  entity.addComponent("render",{meshInstances:[new pc.MeshInstance(mesh,surface.material)],castShadows:false,receiveShadows:true});
  const [w,h,d]=p.sizeM;entity.setLocalScale(w/SCALE,h/SCALE,d/SCALE);input.parent.addChild(entity);
  const saved=input.savedFracture(spec.id);
  const move=!saved?input.savedMove?.(spec.id):undefined;
  const centreM=move?.centreM??spec.centreM,yawRad=pilotMoveYaw(move);
  const at=input.project(centreM[0],centreM[2],centreM[1]);
  entity.setLocalPosition(at.x,at.y,at.z);
  if(yawRad!==undefined){localRotation.set(0,-Math.sin(yawRad/2),0,Math.cos(yawRad/2));entity.setLocalRotation(outRotation.mul2(baseRotation,localRotation));}
  else entity.setLocalRotation(baseRotation);
  const v:Visual={spec,entity,centreM,yawRad,radiusM:Math.hypot(w*.5,d*.5),damage:"intact"};
  visual.set(spec.id,v);
  if(saved&&p.durability&&addBrokenVisual(v,saved))restoredBreaks++;
 }
 const born=new Set<string>(),playerAffected=new Set<string>(),pendingPush=new Map<string,PilotMoveSnapshot>();
 async function interact(id:string,dx:number,dz:number,action:"push"|"toss",stillAllowed?:()=>boolean){
  const item=visual.get(id),length=Math.hypot(dx,dz);
  if(!item||item.damage==="broken"||!alive||pending||!Number.isFinite(length)||length<.08||stillAllowed&&!stillAllowed())return false;
  pending=true;
  try{
   if(!solver){
    const ammo=await loadOfficialPilotAmmo();
    if(!alive||stillAllowed&&!stillAllowed())return false;
    const local=createPropSolver(ammo,4,4);
    const book=profiles.bearingWall,{nearM:n,farM:f,halfWidthM:w,table}=input;
    const L=f-n,mid=(n+f)*.5,W=w*2;
    const addFixed=(id:string,sizeM:PropVec3,at:PropVec3)=>local.add(id,{...book,sizeM},at);
    try{
     addFixed("floor",[W,.20,L],[0,-.10,mid]);
     addFixed("left",[.16,2.55,L],[-w-.08,1.275,mid]);addFixed("right",[.16,2.55,L],[w+.08,1.275,mid]);
     addFixed("back",[W,2.55,.16],[0,1.275,f+.08]);addFixed("front",[W,2.55,.16],[0,1.275,n-.08]);
     const [l,N,r,F,h]=table;
     addFixed("table",[r-l,h,F-N],[(l+r)*.5,h*.5,(N+F)*.5]);
     for(const [key,v] of visual){
      if(v.damage==="broken")continue;
      if(!local.addPassive(key,profiles[v.spec.profile],v.centreM,v.yawRad))throw new Error("Pilot passive collider could not be installed");
     }
     solver=local;
    }catch(e){local.dispose();throw e;}
   }
   if(stillAllowed&&!stillAllowed())return false;
   const before=solver.snapshot(id);
   // A toss starts at the actual collider, not at a teleported hand position.
   // Only accept a resting object; repeated input never stacks throw speed.
   if(action==="toss"&&(!before||Math.hypot(...before.velocityMps)>.1||Math.hypot(...before.angularRadps)>.25))return false;
   if(!born.has(id)){
     if(!solver.promote(id))return false;
     born.add(id);
     // Only this ID moves into the dynamic budget, with no mesh replacement.
   }
   const profile=profiles[item.spec.profile],mass=profile.massKg,soft=profile.durability?Math.min(6,mass*.65):6;
   const delta:PropVec3=action==="toss"
    ?[dx/length*mass*4.2,mass*2.35,dz/length*mass*4.2]
    :[dx/length*soft,0,dz/length*soft];
   if(!solver.impulse(id,delta))return false;
   playerAffected.add(id);
   if(action==="toss")pendingPush.delete(id);
   else if(input.saveMove&&before&&eligiblePilotMove(item.spec)&&!pendingPush.has(id))pendingPush.set(id,before);
   if(action==="toss"){lastTossed=id;tosses++;maxTossContact=0;}
   else{lastPushed=id;pushes++;}
   return true;
  }catch(e){error=String(e);return false;}
  finally{pending=false;}
 }
 function advance(dt:number){
  if(!alive||!solver)return;
  const steps=solver.step(dt);
  if(lastTossed)maxTossContact=Math.max(maxTossContact,solver.peakContactImpulse(lastTossed));
  for(const id of born){
   const v=visual.get(id),s=solver.snapshot(id);
   if(!s||!v)continue;
   v.centreM=s.centreM;
   const p=profiles[v.spec.profile];
   if(p.durability){
    const damage=propDamageFromImpact(p,v.damage,solver.peakContactImpulse(id)*PILOT_DAMAGE_SCALE);
    if(damage.state==="broken"){
     const value={centreM:s.centreM,pieces:damage.pieces};
     if(addBrokenVisual(v,value)){
      solver.remove(id);born.delete(id);pendingPush.delete(id);breakEvents++;
      if(playerAffected.delete(id))input.saveFracture(id,value);
      continue;
     }
    }else v.damage=damage.state;
   }
   const [x,y,z]=s.centreM,t=input.project(x,z,y),[qx,qy,qz,qw]=s.orientation;
   localRotation.set(-qx,-qy,qz,qw);outRotation.mul2(baseRotation,localRotation);
   v.entity.setLocalPosition(t.x,t.y,t.z);v.entity.setLocalRotation(outRotation);
  }
  // Consume each directly accepted push once, on a real solver substep when
  // all currently promoted bodies have slept. No frame-by-frame storage.
  if(steps>0&&pendingPush.size&&[...born].every(id=>solver!.snapshot(id)?.awake===false)){
   for(const [id,before] of pendingPush){
    const v=visual.get(id),actual=solver.snapshot(id);
    pendingPush.delete(id);
    if(!v||v.damage==="broken"||!actual)continue;
    const value=settledPilotMove(v.spec,actual,before);
    if(!value)continue;
    const peers=[...visual].filter(([other])=>other!==id).map(([other,p])=>({id:other,
      centreM:solver!.snapshot(other)?.centreM??p.centreM,broken:p.damage==="broken"}));
    input.saveMove?.(id,value,peers);
   }
  }
 }
 function dispose(){
  if(!alive)return;alive=false;solver?.dispose();solver=undefined;
  for(const v of visual.values())v.entity.destroy();for(const shard of shards)shard.destroy();shards.length=0;
  for(const mesh of meshes.values())mesh.destroy();surface.dispose();
  visual.clear();meshes.clear();born.clear();playerAffected.clear();pendingPush.clear();
 }
 return {visual,interact,advance,dispose,report:()=>({ready:Boolean(solver),pending,error,pushes,lastPushed,tosses,lastTossed,maxTossContact,
  halfWidthM:input.halfWidthM,breakEvents,restoredBreaks,fragmentCount:shards.length,
  active:solver?.counts().dynamic??0,passive:solver?.passiveCount()??0,props:[...visual.values()].map(v=>({id:v.spec.id,slot:v.spec.slot,centreM:v.centreM,damage:v.damage}))})};
}
