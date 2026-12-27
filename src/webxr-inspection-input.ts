// Controller-grip input only; no finger tracking, GPS or synthetic XR poses.
import {INSPECTION_BODY,type InspectionCollision,type InspectionPose,type InspectionKeys} from "./inspection-locomotion.ts";
export type VrVec=Readonly<{x:number;y:number;z:number}>;
export type VrQuat=VrVec&Readonly<{w:number}>;
export type VrGrip=Readonly<{source:XRInputSource;side:"left"|"right";position:VrVec;rotation:VrQuat}>;
export const VR_MAX_HEAD_OFFSET_M=.48;
export const VR_SNAP_RAD=Math.PI/6;
const finite=(...v:number[])=>v.every(Number.isFinite);
export function validVrPose(p:VrVec,q:VrQuat){
 return finite(p.x,p.y,p.z,q.x,q.y,q.z,q.w)&&Math.abs(Math.hypot(q.x,q.y,q.z,q.w)-1)<.01;
}
export function readVrGrip(frame:Pick<XRFrame,"getPose">,space:XRReferenceSpace|undefined,source:XRInputSource):VrGrip|undefined{
 if(!space||source.hand||source.targetRayMode!=="tracked-pointer"||!source.gripSpace||(source.handedness!=="left"&&source.handedness!=="right"))return;
 let pose:XRPose|null|undefined;try{pose=frame.getPose(source.gripSpace,space);}catch{return;}
 if(!pose||pose.emulatedPosition||!validVrPose(pose.transform.position,pose.transform.orientation))return;
 return {source,side:source.handedness,position:pose.transform.position,rotation:pose.transform.orientation};
}
export function vrStick(gamepad:Gamepad|null|undefined):readonly[number,number]{
 if(gamepad?.mapping!=="xr-standard"||gamepad.axes.length<4)return [0,0];
 const [x,y]=[gamepad.axes[2],gamepad.axes[3]];if(!finite(x,y))return [0,0];
 const mag=Math.min(1,Math.hypot(x,y));if(mag<=.18)return [0,0];
 const q=(mag-.18)/(.82*Math.hypot(x,y));return [x*q,y*q];
}
const pressed=(g:VrGrip|undefined,i:number)=>g?.source.gamepad?.mapping==="xr-standard"&&g.source.gamepad.buttons[i]?.pressed===true;
const none:InspectionKeys={forward:false,back:false,left:false,right:false,analog:{forward:0,strafe:0}};
export function createVrControls(){
 let snapHeld=false,menuHeld=false,exitHeld=0;
 return {reset(){snapHeld=false;menuHeld=false;exitHeld=0;},sample(left:VrGrip|undefined,right:VrGrip|undefined,dt:number,enabled:boolean){
  if(!enabled){snapHeld=false;menuHeld=false;exitHeld=0;return {keys:none,snap:0,menu:false,exit:false};}
  const [x,y]=vrStick(left?.source.gamepad),[turn]=vrStick(right?.source.gamepad);
  let snap=0;if(!right)snapHeld=true;else if(Math.abs(turn)<.3)snapHeld=false;else if(!snapHeld&&Math.abs(turn)>.68){snapHeld=true;snap=Math.sign(turn)*VR_SNAP_RAD;}
  const menuNow=pressed(right,3),menu=menuNow&&!menuHeld;menuHeld=!right||menuNow===true;
  // A deliberate simultaneous one-second grip hold. A missing controller,
  // release, blurred session or invalid frame resets the gesture.
  exitHeld=pressed(left,1)&&pressed(right,1)?exitHeld+Math.min(.1,Math.max(0,Number.isFinite(dt)?dt:0)):0;
  const forward=-y*.55,strafe=x*.55;
  return {keys:{forward:forward>0,back:forward<0,left:strafe<0,right:strafe>0,analog:{forward,strafe}},snap,menu,exit:exitHeld>=1};
 }};
}
/** XR space uses physical metres while the camera's parent uses game render
 * units. Game collision remains in canonical metres. */
export function vrRigUnit(metresPerRenderUnit:number){
 if(!Number.isFinite(metresPerRenderUnit)||metresPerRenderUnit<=0)throw Error("invalid XR metric");
 return 1/metresPerRenderUnit;
}
export function offsetVrHead(origin:VrVec,head:VrVec,rigYaw:number):VrVec{
 const x=head.x-origin.x,z=head.z-origin.z,c=Math.cos(rigYaw),s=Math.sin(rigYaw);
 // Inspection yaw is clockwise from -Z; PlayCanvas parent Y is negative yaw.
 return {x:x*c-z*s,y:head.y,z:x*s+z*c};
}
export function safeVrHead(p:InspectionPose,world:InspectionCollision,offset:VrVec){
 if(!p.grounded||!finite(offset.x,offset.y,offset.z)||Math.hypot(offset.x,offset.z)>VR_MAX_HEAD_OFFSET_M||offset.y<.60||offset.y>2.25)return false;
 const to={x:p.feet.x+offset.x,y:p.feet.y,z:p.feet.z+offset.z};
 const g=world.ground(to.x,to.z,INSPECTION_BODY.radiusM,to.y+.08);
 return !!g?.walkable&&Number.isFinite(g.heightM)&&Math.abs(g.heightM-p.feet.y)<=.08&&
  world.clear(p.feet,to,{radiusM:INSPECTION_BODY.radiusM,heightM:Math.max(INSPECTION_BODY.heightM,offset.y+.12)})===true;
}
/** A fresh session is never considered active until the engine start
 * callback succeeds. An old completion cannot reactivate cancelled input. */
export function createVrSessionLifecycle(port:{request(done:(err?:Error|null)=>void):void;enter():void;end():void;cleanup(reason:string):void}){
 let phase:"idle"|"starting"|"active"|"ending"="idle",token=0,reason="";
 const clean=(why:string)=>{if(phase==="idle")return;phase="idle";token++;port.cleanup(why);};
 return {get phase(){return phase;},start(allowed:boolean){
  if(!allowed||phase!=="idle")return false;phase="starting";reason="";const id=++token;
  const done=(err?:Error|null)=>{
   if(id!==token)return;
   if(err){clean(err.message);return;}
   if(phase==="ending"){port.end();return;}
   if(phase!=="starting")return;
   phase="active";try{port.enter();}catch(ex){reason=ex instanceof Error?ex.message:String(ex);phase="ending";port.end();}
  };
  try{port.request(done);}catch(ex){done(ex instanceof Error?ex:Error(String(ex)));}
  return true;
 },stop(why="Exited VR"){
  if(phase==="idle"||phase==="ending")return false;
  reason=why;const active=phase==="active";phase="ending";if(active)port.end();return true;
 },ended(){clean(reason||"Exited VR");},failed(why:string){clean(why);}};
}

/** Same physical input identity, every frame. Pending primary action is
 * invalidated when its source loses grip or a viewer frame is skipped. */
export function createVrGripTracker(){
 let fresh=false,grips:VrGrip[]=[],pending:XRInputSource|undefined;
 const clear=()=>{fresh=false;grips=[];pending=undefined;};
 return {get fresh(){return fresh;},get grips(){return grips as readonly VrGrip[];},clear,discardSelect(){pending=undefined;},
  beginFrame(){const previous=fresh;if(!previous)clear();fresh=false;return previous;},
  accept(frame:Pick<XRFrame,"getPose">,space:XRReferenceSpace,sources:Iterable<XRInputSource>){
   grips=[];for(const source of sources){const g=readVrGrip(frame,space,source);if(g&&!grips.some(p=>p.side===g.side))grips.push(g);}
   fresh=true;if(pending&&!grips.some(g=>g.source===pending))pending=undefined;return grips;
  },
  queueSelect(source:XRInputSource){if(!fresh||!grips.some(g=>g.source===source))return false;pending=source;return true;},
  consumeSelect(){const ok=fresh&&!!pending&&grips.some(g=>g.source===pending);pending=undefined;return ok;}
 };
}
/** Actual immersive support is distinct from a working ordinary WebGPU
 * renderer. Honor explicit diagnostic overrides; no VR-only fallback for a
 * non-XR browser. */
export function vrRendererPreference(glVr:boolean,gpuVr:boolean,explicit:"webgpu"|"webgl2"|undefined){
 const fallback=glVr&&!gpuVr&&!explicit;return {required:explicit??(fallback?"webgl2" as const:undefined),fallback};
}
/** PC2.23 fires XrManager.end before detaching clip listeners from the
 * ended browser session. Defer lens mutation to the next microtask. */
export function deferVrRestore(port:{alive:()=>boolean;restoreLens:()=>void;restoreState:()=>void;report:(error:unknown)=>void}){
 queueMicrotask(()=>{
  if(!port.alive())return;
  try{port.restoreLens();}catch(error){port.report(error);}finally{port.restoreState();}
 });
}
