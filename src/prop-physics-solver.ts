import {type PropPhysicsProfile,type PropVec3,validPropProfile} from "./prop-physics-profile.ts";

type V = {x():number;y():number;z():number};
type Q = V & {w():number};
type Transform = {setIdentity():void;setOrigin(v:V):void;getOrigin():V;getRotation():Q};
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
 btTransform:new()=>Transform;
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
type Instance={p:PropPhysicsProfile;primitive:Shape;shape:Shape;motion:Handle;body:Body;pointer:number};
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
export function createPropSolver(A:PropAmmoBackend,awakeBudget:number){
 if(!Number.isSafeInteger(awakeBudget)||awakeBudget<1)throw new RangeError("Invalid local physics budget");
 const config=new A.btDefaultCollisionConfiguration(),dispatcher=new A.btCollisionDispatcher(config),
  broad=new A.btDbvtBroadphase(),solver=new A.btSequentialImpulseConstraintSolver(),
  world=new A.btDiscreteDynamicsWorld(dispatcher,broad,solver,config);
 const gravity=new A.btVector3(0,-9.81,0);world.setGravity(gravity);A.destroy(gravity);
 const active=new Map<string,Instance>(),byPointer=new Map<number,string>(),peaks=new Map<string,number>();
 let elapsed=0,dynamics=0,destroyed=false;
 function startTransform(x:number,y:number,z:number){
  const p=new A.btVector3(x,y,z),tr=new A.btTransform();
  tr.setIdentity();tr.setOrigin(p);A.destroy(p);return tr;
 }
 function add(id:string,p:PropPhysicsProfile,centreM:PropVec3,continuous=false){
  if(destroyed||!id||active.has(id)||!validPropProfile(p)||!finite3(centreM)||p.body==="hinged"||
    (p.body==="dynamic"&&dynamics>=awakeBudget))return false;
  const [x,y,z]=p.sizeM,[cx,cy,cz]=p.centerOfMassM,[px,py,pz]=centreM;
  const half=new A.btVector3(x/2,y/2,z/2);
  const primitive=p.shape==="cylinder"?new A.btCylinderShape(half):new A.btBoxShape(half);
  A.destroy(half);
  let shape=primitive;
  if(cx||cy||cz){const c=new A.btCompoundShape(),tr=startTransform(-cx,-cy,-cz);
    c.addChildShape(tr,primitive);A.destroy(tr);shape=c;}
  const t=startTransform(px+cx,py+cy,pz+cz),motion=new A.btDefaultMotionState(t);
  A.destroy(t);
  const mass=p.body==="dynamic"?p.massKg:0,inertia=new A.btVector3(0,0,0);
  if(mass>0)shape.calculateLocalInertia(mass,inertia);
  const ci=new A.btRigidBodyConstructionInfo(mass,motion,shape,inertia),body=new A.btRigidBody(ci);
  A.destroy(ci);A.destroy(inertia);
  body.setFriction(p.friction);body.setRestitution(p.restitution);
  if(mass&&continuous&&shape===primitive){
    body.setCcdMotionThreshold(Math.min(x,y,z)*.3);
    body.setCcdSweptSphereRadius(Math.min(x,y,z)*.22);
  }
  world.addRigidBody(body);
  const pointer=A.getPointer(body);
  active.set(id,{p,primitive,shape,motion,body,pointer});byPointer.set(pointer,id);
  if(mass)dynamics++;
  return true;
 }
 function remove(id:string){
  const hit=active.get(id);if(!hit)return false;
  world.removeRigidBody(hit.body);active.delete(id);byPointer.delete(hit.pointer);peaks.delete(id);
  if(hit.p.body==="dynamic")dynamics--;
  A.destroy(hit.body);A.destroy(hit.motion);if(hit.shape!==hit.primitive)A.destroy(hit.shape);A.destroy(hit.primitive);return true;
 }
 function impulse(id:string,delta:PropVec3,localOffsetFromCom?:PropVec3){
  const hit=active.get(id);
  if(!hit||hit.p.body!=="dynamic"||!finite3(delta)||localOffsetFromCom&&!finite3(localOffsetFromCom))return false;
  const v=new A.btVector3(...delta);hit.body.activate(true);
  if(localOffsetFromCom){const point=new A.btVector3(...localOffsetFromCom);hit.body.applyImpulse(v,point);A.destroy(point);}
  else hit.body.applyCentralImpulse(v);
  A.destroy(v);return true;
 }
 function snapshot(id:string){
  const hit=active.get(id);if(!hit)return;
  const t=hit.body.getWorldTransform(),at=t.getOrigin(),q=t.getRotation();
  const orientation=[q.x(),q.y(),q.z(),q.w()] as const;
  const [ox,oy,oz]=offsetByQ(hit.p.centerOfMassM,orientation);
  return {centreM:[at.x()-ox,at.y()-oy,at.z()-oz] as PropVec3,orientation,
    velocityMps:readV(hit.body.getLinearVelocity()),angularRadps:readV(hit.body.getAngularVelocity()),awake:hit.body.isActive()};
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
      let peak=0;
      for(let j=0;j<m.getNumContacts();j++){const c=m.getContactPoint(j);if(c.getDistance()<=0)peak=Math.max(peak,c.getAppliedImpulse());}
      if(peak>0)for(const id of [a,b])if(id&&active.get(id)?.p.body==="dynamic")peaks.set(id,Math.max(peaks.get(id)??0,peak));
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
 return {add,remove,impulse,snapshot,step,dispose,peakContactImpulse:(id:string)=>peaks.get(id)??0,
  counts:()=>({dynamic:dynamics,total:active.size})};
}
