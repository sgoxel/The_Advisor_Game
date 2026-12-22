import * as pc from "playcanvas";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE} from "./planet.ts";
import {type PropVec3,PROP_PHYSICS_PROFILES as profiles} from "./prop-physics-profile.ts";
import {type ResidencePhysicsProp} from "./prop-physics-pilot.ts";
import {createPropSolver,type PropAmmoBackend} from "./prop-physics-solver.ts";

type Factory=(config:{locateFile:(name:string)=>string})=>Promise<PropAmmoBackend>;
let backend:Promise<PropAmmoBackend>|undefined;
function loadOfficialPilotAmmo(){
 if(backend)return backend;
 backend=new Promise<PropAmmoBackend>((resolve,reject)=>{
   const script=document.createElement("script");
   script.src=new URL("./advisor-physics/ammo.js",document.baseURI).href;
   script.onload=()=>{
     try{
       const ammo=(window as typeof window & {Ammo?:Factory}).Ammo;
       if(typeof ammo!=="function"){reject(new Error("Lab Ammo initializer unavailable"));return;}
       ammo({locateFile:()=>new URL("./advisor-physics/ammo.wasm",document.baseURI).href}).then(resolve,reject);
     }catch(e){reject(e);}
     finally{script.remove();}
   };
   script.onerror=()=>{script.remove();reject(new Error("Local physics pilot assets unavailable"));};
   document.head.append(script);
 }).catch(e=>{backend=undefined;throw e;});
 return backend;
}
type Point=Readonly<{x:number;y:number;z:number}>;
type Visual={spec:ResidencePhysicsProp;entity:pc.Entity;centreM:PropVec3;radiusM:number};
const colours={crate:"#b17a44",loadedCrate:"#795133",barrel:"#91634d",vase:"#6ba095"} as const;
type PropsInput=Readonly<{
 parent:pc.Entity; specs:readonly ResidencePhysicsProp[];
 project(a:number,z:number,y:number):Point;halfWidthM:number;nearM:number;farM:number;
 table:readonly[number,number,number,number,number];
}>;

/** Internal preview only: one prepared room, no boot dependency or public
 * gameplay entry. Physics uses the existing PlayCanvas-compatible backend,
 * author-space metres, and one short-lived sector. */
export function mountResidencePropPilot(input:PropsInput){
 const visual=new Map<string,Visual>(),materials=new Map<string,pc.StandardMaterial>();
 const base=input.project(0,0,0),axis=input.project(1,0,0);
 const baseRotation=new pc.Quat().setFromEulerAngles(0,Math.atan2(base.z-axis.z,axis.x-base.x)*180/Math.PI,0),localRotation=new pc.Quat(),outRotation=new pc.Quat();
 let alive=true,error:string|undefined,pending=false,solver:ReturnType<typeof createPropSolver>|undefined,pushes=0,tosses=0,lastPushed:string|undefined,lastTossed:string|undefined;
 let maxTossContact=0;
 for(const spec of input.specs){
  if(!(spec.profile in colours))continue;
  const p=profiles[spec.profile],entity=new pc.Entity("Physics "+spec.slot);
  let m=materials.get(spec.profile);
  if(!m){m=new pc.StandardMaterial();m.diffuse.fromString(colours[spec.profile as keyof typeof colours]);m.update();materials.set(spec.profile,m);}
  entity.addComponent("render",{type:p.shape,castShadows:false,receiveShadows:true});
  entity.render!.meshInstances[0].material=m;
  const [w,h,d]=p.sizeM;entity.setLocalScale(w/SCALE,h/SCALE,d/SCALE);input.parent.addChild(entity);
  const at=input.project(spec.centreM[0],spec.centreM[2],spec.centreM[1]);
  entity.setLocalPosition(at.x,at.y,at.z);entity.setLocalRotation(baseRotation);
  visual.set(spec.id,{spec,entity,centreM:spec.centreM,radiusM:Math.hypot(w*.5,d*.5)});
 }
 const born=new Set<string>();
 async function interact(id:string,dx:number,dz:number,action:"push"|"toss"){
  const item=visual.get(id),length=Math.hypot(dx,dz);
  if(!item||!alive||pending||!Number.isFinite(length)||length<.08)return false;
  pending=true;
  try{
   if(!solver){
    const ammo=await loadOfficialPilotAmmo();
    if(!alive)return false;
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
      if(!local.addPassive(key,profiles[v.spec.profile],v.centreM))throw new Error("Pilot passive collider could not be installed");
     }
     solver=local;
    }catch(e){local.dispose();throw e;}
   }
   const before=solver.snapshot(id);
   // A toss starts at the actual collider, not at a teleported hand position.
   // Only accept a resting object; repeated input never stacks throw speed.
   if(action==="toss"&&(!before||Math.hypot(...before.velocityMps)>.1||Math.hypot(...before.angularRadps)>.25))return false;
   if(!born.has(id)){
     if(!solver.promote(id))return false;
     born.add(id);
     // Only this ID moves into the dynamic budget, with no mesh replacement.
   }
   const mass=profiles[item.spec.profile].massKg;
   const delta:PropVec3=action==="toss"
    ?[dx/length*mass*4.2,mass*2.35,dz/length*mass*4.2]
    :[dx/length*6,0,dz/length*6];
   if(!solver.impulse(id,delta))return false;
   if(action==="toss"){lastTossed=id;tosses++;maxTossContact=0;}
   else{lastPushed=id;pushes++;}
   return true;
  }catch(e){error=String(e);return false;}
  finally{pending=false;}
 }
 function advance(dt:number){
  if(!alive||!solver)return;
  solver.step(dt);
  if(lastTossed)maxTossContact=Math.max(maxTossContact,solver.peakContactImpulse(lastTossed));
  for(const id of born){
   const v=visual.get(id),s=solver.snapshot(id);
   if(!s||!v)continue;
   v.centreM=s.centreM;
   const [x,y,z]=s.centreM,t=input.project(x,z,y),[qx,qy,qz,qw]=s.orientation;
   localRotation.set(-qx,-qy,qz,qw);outRotation.mul2(baseRotation,localRotation);
   v.entity.setLocalPosition(t.x,t.y,t.z);v.entity.setLocalRotation(outRotation);
  }
 }
 function dispose(){
  if(!alive)return;alive=false;solver?.dispose();solver=undefined;
  for(const v of visual.values())v.entity.destroy();for(const m of materials.values())m.destroy();
  visual.clear();materials.clear();born.clear();
 }
 return {visual,interact,advance,dispose,report:()=>({ready:Boolean(solver),pending,error,pushes,lastPushed,tosses,lastTossed,maxTossContact,
  halfWidthM:input.halfWidthM,
  active:solver?.counts().dynamic??0,passive:solver?.passiveCount()??0,props:[...visual.values()].map(v=>({id:v.spec.id,slot:v.spec.slot,centreM:v.centreM}))})};
}
