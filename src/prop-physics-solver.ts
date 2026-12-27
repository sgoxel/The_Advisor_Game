import {type PropPhysicsProfile,type PropVec3,validPropProfile} from "./prop-physics-profile.ts";
import {circularUprightProfile} from "./prop-upright-yaw.ts";

type V = {x():number;y():number;z():number};
type Q = V & {w():number};
type Transform = {setIdentity():void;setOrigin(v:V):void;getOrigin():V;getRotation():Q;setRotation?(q:Q):void};
type Shape = {calculateLocalInertia(mass:number,inertia:V):void};
type Compound = Shape & {addChildShape(t:Transform,shape:Shape):void};
type Body = {
  getWorldTransform():Transform;getLinearVelocity():V;getAngularVelocity():V;
  activate(force:boolean):void;isActive():boolean;
  setFriction(v:number):void;setRestitution(v:number):void;applyCentralImpulse(v:V):void;applyImpulse(v:V,origin:V):void;
  setCcdMotionThreshold(v:number):void;setCcdSweptSphereRadius(v:number):void;
};
type SolverWorld = {setGravity(v:V):void;addRigidBody(body:Body):void;removeRigidBody(body:Body):void;stepSimulation(seconds:number,maxSteps:number,fixed:number):number};
type ContactPoint={getDistance():number;getAppliedImpulse():number};
type Manifold={getBody0():unknown;getBody1():unknown;getNumContacts():number;getContactPoint(i:number):ContactPoint};
type Dispatcher={getNumManifolds():number;getManifoldByIndexInternal(i:number):Manifold};
type Handle=object;
export type PropAmmoBackend={
 btVector3:new(x:number,y:number,z:number)=>V;
 btTransform:new()=>Transform;btQuaternion?:new(x:number,y:number,z:number,w:number)=>Q;
 btBoxShape:new(v:V)=>Shape;btCylinderShape:new(v:V)=>Shape;btCompoundShape:new()=>Compound;
 btDefaultMotionState:new(t:Transform)=>Handle;
 btRigidBodyConstructionInfo:new(mass:number,motion:Handle,shape:Shape,inertia:V)=>Handle;
 btRigidBody:new(definition:Handle)=>Body;
 btDefaultCollisionConfiguration:new()=>Handle;
 btCollisionDispatcher:new(configuration:Handle)=>Dispatcher;
 btDbvtBroadphase:new()=>Handle;btSequentialImpulseConstraintSolver:new()=>Handle;
 btDiscreteDynamicsWorld:new(d:Dispatcher,b:Handle,s:Handle,c:Handle)=>SolverWorld;
 destroy(v:unknown):void;getPointer(v:unknown):number;
};
type Instance={p:PropPhysicsProfile;primitive:Shape;shape:Shape;motion:Handle;body:Body;pointer:number;passive:boolean;yawRad?:number};
const DT=1/120,MAX_SUBSTEPS=4;
const finite3=(v:PropVec3)=>v.length===3&&v.every(Number.isFinite);
const readV=(v:V):PropVec3=>[v.x(),v.y(),v.z()];
const offsetByQ=(a:PropVec3,q:readonly[number,number,number,number]):PropVec3=>{
 const [x,y,z]=a,[qx,qy,qz,qw]=q;
 const tx=2*(qy*z-qz*y),ty=2*(qz*x-qx*z),tz=2*(qx*y-qy*x);
 return [x+qw*tx+qy*tz-qz*ty,y+qw*ty+qz*tx-qx*tz,z+qw*tz+qx*ty-qy*tx];
};

/** Bounded adapter from the profiled gameplay contract to the one Ammo world.
 * The caller owns script/WASM loading, admission, visible/collision handoff,
 * authority and persistence. Coordinates here are in a fixed local sector. */
export function createPropSolver(A:PropAmmoBackend,awakeBudget:number,passiveBudget=0){
 if(!Number.isSafeInteger(awakeBudget)||awakeBudget<1||!Number.isSafeInteger(passiveBudget)||passiveBudget<0)
  throw new RangeError("Invalid local physics budget");
 const config=new A.btDefaultCollisionConfiguration(),dispatcher=new A.btCollisionDispatcher(config),
  broad=new A.btDbvtBroadphase(),solver=new A.btSequentialImpulseConstraintSolver(),
  world=new A.btDiscreteDynamicsWorld(dispatcher,broad,solver,config);
 const gravity=new A.btVector3(0,-9.81,0);world.setGravity(gravity);A.destroy(gravity);
 const active=new Map<string,Instance>(),byPointer=new Map<number,string>(),peaks=new Map<string,number>();
 let elapsed=0,dynamics=0,passives=0,destroyed=false;
 function startTransform(x:number,y:number,z:number){
  const p=new A.btVector3(x,y,z),tr=new A.btTransform();
  tr.setIdentity();tr.setOrigin(p);A.destroy(p);return tr;
 }
 function makeInstance(p:PropPhysicsProfile,centreM:PropVec3,passive:boolean,continuous:boolean,yawRad?:number):Instance{
  const [x,y,z]=p.sizeM,[cx,cy,cz]=passive?[0,0,0]:p.centerOfMassM,[px,py,pz]=centreM;
  const half=new A.btVector3(x/2,y/2,z/2);
  const primitive=p.shape==="cylinder"?new A.btCylinderShape(half):new A.btBoxShape(half);
  A.destroy(half);
  let shape=primitive;
  if(cx||cy||cz){const c=new A.btCompoundShape(),tr=startTransform(-cx,-cy,-cz);
    c.addChildShape(tr,primitive);A.destroy(tr);shape=c;}
  const t=startTransform(px+cx,py+cy,pz+cz);
  // The admitted circular shape has no horizontal COM offset. The real
  // passive and promoted poses therefore share the same upright yaw.
  if(yawRad!==undefined){
   const Rotation=A.btQuaternion;
   if(!Rotation||!t.setRotation){A.destroy(t);if(shape!==primitive)A.destroy(shape);A.destroy(primitive);throw new Error("Upright yaw unavailable");}
   const rotation=new Rotation(0,Math.sin(yawRad/2),0,Math.cos(yawRad/2));
   t.setRotation(rotation);A.destroy(rotation);
  }
  const motion=new A.btDefaultMotionState(t);
  A.destroy(t);
  const mass=p.body==="dynamic"&&!passive?p.massKg:0,inertia=new A.btVector3(0,0,0);
  if(mass>0)shape.calculateLocalInertia(mass,inertia);
  const ci=new A.btRigidBodyConstructionInfo(mass,motion,shape,inertia),body=new A.btRigidBody(ci);
  A.destroy(ci);A.destroy(inertia);
  body.setFriction(p.friction);body.setRestitution(p.restitution);
  if(mass&&continuous&&shape===primitive){
    body.setCcdMotionThreshold(Math.min(x,y,z)*.3);
    body.setCcdSweptSphereRadius(Math.min(x,y,z)*.22);
  }
  return {p,primitive,shape,motion,body,pointer:A.getPointer(body),passive,yawRad};
 }
 function free(hit:Instance){
  A.destroy(hit.body);A.destroy(hit.motion);
  if(hit.shape!==hit.primitive)A.destroy(hit.shape);
  A.destroy(hit.primitive);
 }
 function attach(hit:Instance){
  try{world.addRigidBody(hit.body);}
  catch(e){free(hit);throw e;}
 }
 function remember(id:string,hit:Instance){
  active.set(id,hit);byPointer.set(hit.pointer,id);
  if(hit.passive)passives++;else if(hit.p.body==="dynamic")dynamics++;
 }
 function addImpl(id:string,p:PropPhysicsProfile,centreM:PropVec3,passive:boolean,continuous:boolean,yawRad?:number){
  if(destroyed||!id||active.has(id)||!validPropProfile(p)||!finite3(centreM)||p.body==="hinged"||
    (passive?(p.body!=="dynamic"||passives>=passiveBudget):(p.body==="dynamic"&&dynamics>=awakeBudget)))return false;
  if(yawRad!==undefined&&(!passive||!circularUprightProfile(p)||!Number.isFinite(yawRad)||yawRad< -Math.PI||yawRad>=Math.PI||!A.btQuaternion))return false;
  if(yawRad!==undefined){const t=new A.btTransform();const supported=typeof t.setRotation==="function";A.destroy(t);if(!supported)return false;}
  const hit=makeInstance(p,centreM,passive,continuous,yawRad);
  attach(hit);remember(id,hit);return true;
 }
 function add(id:string,p:PropPhysicsProfile,centreM:PropVec3,continuous=false){
  return addImpl(id,p,centreM,false,continuous);
 }
 function addPassive(id:string,p:PropPhysicsProfile,centreM:PropVec3,yawRad?:number){
  return addImpl(id,p,centreM,true,false,yawRad);
 }
 function promote(id:string,continuous=false){
  const old=active.get(id);
  if(!old?.passive||dynamics>=awakeBudget)return false;
  const staged=makeInstance(old.p,readV(old.body.getWorldTransform().getOrigin()),false,continuous,old.yawRad);
  // Attach first: if construction or attach fails the old blocker is retained.
  // No physics step or caller-observable state sits between attach and removal.
  attach(staged);
  remove(id);remember(id,staged);return true;
 }
 function remove(id:string){
  const hit=active.get(id);if(!hit)return false;
  world.removeRigidBody(hit.body);active.delete(id);byPointer.delete(hit.pointer);peaks.delete(id);
  if(hit.passive)passives--;else if(hit.p.body==="dynamic")dynamics--;
  free(hit);return true;
 }
 function impulse(id:string,delta:PropVec3,localOffsetFromCom?:PropVec3){
  const hit=active.get(id);
  if(!hit||hit.passive||hit.p.body!=="dynamic"||!finite3(delta)||localOffsetFromCom&&!finite3(localOffsetFromCom))return false;
  const v=new A.btVector3(...delta);hit.body.activate(true);
  if(localOffsetFromCom){const point=new A.btVector3(...localOffsetFromCom);hit.body.applyImpulse(v,point);A.destroy(point);}
  else hit.body.applyCentralImpulse(v);
  A.destroy(v);return true;
 }
 function snapshot(id:string){
  const hit=active.get(id);if(!hit)return;
  const t=hit.body.getWorldTransform(),at=t.getOrigin(),q=t.getRotation();
  const orientation=[q.x(),q.y(),q.z(),q.w()] as const;
  const [ox,oy,oz]=hit.passive?[0,0,0]:offsetByQ(hit.p.centerOfMassM,orientation);
  return {centreM:[at.x()-ox,at.y()-oy,at.z()-oz] as PropVec3,orientation,
    velocityMps:readV(hit.body.getLinearVelocity()),angularRadps:readV(hit.body.getAngularVelocity()),awake:!hit.passive&&hit.body.isActive()};
 }
 function dynamic(id:string|undefined){
  const hit=id===undefined?undefined:active.get(id);
  return !!hit&&!hit.passive&&hit.p.body==="dynamic";
 }
 function step(seconds:number){
  peaks.clear();
  if(destroyed||!Number.isFinite(seconds)||seconds<=0)return 0;
  elapsed=Math.min(elapsed+seconds,DT*MAX_SUBSTEPS);
  let count=0;
  while(elapsed>=DT&&count<MAX_SUBSTEPS){
    elapsed-=DT;world.stepSimulation(DT,0,DT);count++;
    for(let i=0;i<dispatcher.getNumManifolds();i++){
      const m=dispatcher.getManifoldByIndexInternal(i),a=byPointer.get(A.getPointer(m.getBody0())),b=byPointer.get(A.getPointer(m.getBody1()));
      if(!a&&!b)continue;

      if(!dynamic(a)&&!dynamic(b))continue;
      let peak=0;
      for(let j=0;j<m.getNumContacts();j++){const c=m.getContactPoint(j);if(c.getDistance()<=0)peak=Math.max(peak,c.getAppliedImpulse());}
      if(peak>0)for(const id of [a,b])if(id&&dynamic(id))peaks.set(id,Math.max(peaks.get(id)??0,peak));
    }
  }
  return count;
 }
 function dispose(){
  if(destroyed)return;
  for(const id of active.keys())remove(id);
  destroyed=true;
  for(const handle of [world,solver,broad,dispatcher,config])A.destroy(handle);
 }
 return {add,addPassive,promote,remove,impulse,snapshot,step,dispose,passiveCount:()=>passives,peakContactImpulse:(id:string)=>peaks.get(id)??0,
  counts:()=>({dynamic:dynamics,total:active.size})};
}
