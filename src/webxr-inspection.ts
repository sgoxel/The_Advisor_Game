import * as pc from "playcanvas";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M} from "./planet.ts";
import type {InspectionCollision,InspectionPose} from "./inspection-locomotion.ts";
import {createVrControls,createVrGripTracker,createVrSessionLifecycle,deferVrRestore,offsetVrHead,safeVrHead,validVrPose,vrRigUnit,type VrVec} from "./webxr-inspection-input.ts";
import {gripHandGeometry} from "./webxr-hand-art.ts";
import {createVrHud} from "./webxr-hud.ts";
import {createVrPropPushEdge,supportsVrPropPush} from "./webxr-prop-push.ts";
import {bootVrControlVisible} from "./boot-gameplay-gate.ts";
import type {VrDoorPrompt} from "./webxr-hud-state.ts";
type NativeSession=Readonly<{pose:InspectionPose;world:InspectionCollision}>;
type Port={
 native():NativeSession|undefined;gameplayReady():boolean;canEnter():boolean;prepare():boolean;beforeStart():void;afterExit():void;
 nativeAnchor(pose:InspectionPose):Readonly<{x:number;y:number;z:number}>;
 farM():number;rendererAvailable():boolean;canPushProp():boolean;
};
const UNIT=vrRigUnit(M),deg=180/Math.PI;
const wrap=(x:number)=>Math.atan2(Math.sin(x),Math.cos(x));
const forward=new pc.Vec3(),quat=new pc.Quat();
function hand(app:pc.AppBase,parent:pc.Entity,side:"left"|"right",material:pc.StandardMaterial){
 const g=gripHandGeometry(side),mesh=new pc.Mesh(app.graphicsDevice);mesh.setPositions(g.positions);mesh.setNormals(g.normals);mesh.update(pc.PRIMITIVE_TRIANGLES);
 const entity=new pc.Entity("XR "+side+" fixed-grip hand");entity.addComponent("render",{meshInstances:[new pc.MeshInstance(mesh,material)],castShadows:false,receiveShadows:false});
 parent.addChild(entity);entity.enabled=false;
 return {entity,mesh,dispose(){entity.destroy();mesh.destroy();}};
}
function exitPanel(app:pc.AppBase,camera:pc.Entity){
 const canvas=document.createElement("canvas");canvas.width=512;canvas.height=256;
 const c=canvas.getContext("2d");if(!c)throw Error("VR menu canvas unavailable");
 c.fillStyle="#192826";c.fillRect(0,0,512,256);c.strokeStyle="#7ebac0";c.lineWidth=8;c.strokeRect(7,7,498,242);
 c.textAlign="center";c.fillStyle="#ecf8f4";c.font="bold 43px system-ui";c.fillText("EXIT VR",256,82);c.font="27px system-ui";c.fillText("Trigger to exit",256,145);c.fillText("Right stick click to close",256,201);
 const texture=new pc.Texture(app.graphicsDevice,{width:512,height:256,format:pc.PIXELFORMAT_RGBA8,mipmaps:false,flipY:true});texture.setSource(canvas);
 const material=new pc.StandardMaterial();material.diffuse.set(0,0,0);material.emissive.set(1,1,1);material.emissiveMap=texture;material.useLighting=false;material.depthTest=false;material.depthWrite=false;material.update();
 const mesh=new pc.Mesh(app.graphicsDevice);mesh.setPositions([-.25,-.125,0,.25,-.125,0,.25,.125,0,-.25,-.125,0,.25,.125,0,-.25,.125,0]);
 mesh.setNormals(Array.from({length:6},()=>[0,0,1]).flat());mesh.setUvs(0,[0,0,1,0,1,1,0,0,1,1,0,1]);mesh.update(pc.PRIMITIVE_TRIANGLES);
 const entity=new pc.Entity("XR controller exit menu");entity.addComponent("render",{meshInstances:[new pc.MeshInstance(mesh,material)],castShadows:false,receiveShadows:false});camera.addChild(entity);entity.setLocalPosition(0,-.10,-.85);entity.enabled=false;
 return {entity,dispose(){entity.destroy();mesh.destroy();material.destroy();texture.destroy();}};
}
/** Optional immersive session on an already certified native inspection.
 * PlayCanvas 2.23 applies tracking-space metres through the camera parent
 * (RenderView.updateTransforms); never relocate the terrain or save world. */
export function mountVrInspection(app:pc.AppBase,camera:pc.Entity,port:Port){
 const xr=app.xr;if(!xr||!camera.camera)return;
 const lens=camera.camera,controls=createVrControls(),tracker=createVrGripTracker(),pushEdge=createVrPropPushEdge(),button=document.createElement("button"),status=document.createElement("span");
 button.type="button";button.id="advisor-enter-vr";button.hidden=true;
 status.id="advisor-vr-status";status.hidden=true;status.setAttribute("role","status");
 // Upper edge, never over the persistent mobile movement/action buttons.
 // The responsive second-row slot lives in the shared style sheet.
 document.body.append(button,status);
 let rig:pc.Entity|undefined,leftHand:ReturnType<typeof hand>|undefined,rightHand:ReturnType<typeof hand>|undefined,panel:ReturnType<typeof exitPanel>|undefined,hud:ReturnType<typeof createVrHud>,material:pc.StandardMaterial|undefined;
 let oldParent:pc.GraphNode|undefined,oldAutoRender=true,oldEnabled=true,oldNear=0,oldFar=0,oldFov=0,oldProjection=0;
 let head:VrVec|undefined,origin:VrVec|undefined,headYaw=0,headPitch=0,rigYaw=0,menu=false;
 let session:XRSession|undefined,disposed=false,prepared=false,restoring=false;
 const notice=(text:string)=>{status.textContent=text;status.hidden=!text;};
 const hideHands=()=>{pushEdge.reset();hud?.update(false);if(leftHand)leftHand.entity.enabled=false;if(rightHand)rightHand.entity.enabled=false;tracker.clear();};
 const select=(e:XRInputSourceEvent)=>{if(life.phase==="active"&&session?.visibilityState==="visible")tracker.queueSelect(e.inputSource);};
 const visibility=()=>{if(session?.visibilityState!=="visible"){hideHands();controls.reset();menu=false;if(panel)panel.entity.enabled=false;}};
 const resetSpace=()=>{if(life.phase==="active"){camera.enabled=false;hideHands();life.stop("XR reference space changed. Re-enter from a safe position.");}};
 const release=()=>{
  session?.removeEventListener("select",select);session?.removeEventListener("visibilitychange",visibility);
  xr._referenceSpace?.removeEventListener("reset",resetSpace);
  session=undefined;hideHands();hud?.dispose();hud=undefined;panel?.dispose();panel=undefined;leftHand?.dispose();rightHand?.dispose();leftHand=rightHand=undefined;material?.destroy();material=undefined;
  if(rig){camera.reparent(oldParent??app.root);rig.destroy();rig=undefined;}
  if(prepared){
   // PlayCanvas fires "end" BEFORE removing the lens listeners which
   // update XRSession.renderState. Restore only after that stack unwinds.
   prepared=false;camera.enabled=false;
   if(!disposed)deferVrRestore({
    alive:()=>!disposed,
    restoreLens:()=>{lens.nearClip=oldNear;lens.farClip=oldFar;lens.fov=oldFov;lens.projection=oldProjection;},
    report:error=>notice(error instanceof Error?error.message:"XR lens restore failed."),
    restoreState:()=>{camera.enabled=oldEnabled;app.autoRender=oldAutoRender&&port.rendererAvailable();},
   });
  }
  head=origin=undefined;menu=false;tracker.clear();controls.reset();
 };
 const sync=()=>{
  if(disposed)return;
  const phase=life.phase,exit=restoring||phase!=="idle",visible=bootVrControlVisible(port.gameplayReady(),xr.isAvailable(pc.XRTYPE_VR),exit);
  if(button.hidden===visible)button.hidden=!visible;
  if(exit&&button.dataset.vrExit!=="true")button.dataset.vrExit="true";else if(!exit&&button.dataset.vrExit!==undefined)delete button.dataset.vrExit;
  const text=restoring?"Restoring view…":phase==="active"?"Exit VR":phase==="starting"?"Cancel VR":phase==="ending"?"Exiting VR…":port.canEnter()?"Enter VR":"Prepare VR";
  if(button.textContent!==text)button.textContent=text;button.disabled=restoring||phase==="ending";
 };
 const life=createVrSessionLifecycle({
  request(done){
   prepared=true;oldParent=camera.parent??app.root;oldAutoRender=app.autoRender;oldEnabled=camera.enabled;oldNear=lens.nearClip;oldFar=lens.farClip;oldFov=lens.fov;oldProjection=lens.projection;
   port.beforeStart();
   // XR projection planes are metres because the scaled parent turns
   // game render units back into tracking-space metres.
   lens.projection=pc.PROJECTION_PERSPECTIVE;lens.nearClip=.05;lens.farClip=Math.max(20,Math.min(180,port.farM()));
   app.autoRender=false;
   xr.start(lens,pc.XRTYPE_VR,pc.XRSPACE_LOCALFLOOR,{framebufferScaleFactor:.75,callback:err=>{if(disposed){if(!err&&xr.active)xr.end();return;}done(err);}});
  },
  enter(){
   if(disposed||!port.canEnter()||!xr.session||!xr._referenceSpace)throw Error("Native grounded view or XR session lost.");
   session=xr.session;
   // The exact 2.23 engine reference-space field is read-only to us. Using
   // another XRReferenceSpace would not prove grip/head alignment.
   rig=new pc.Entity("XR metres rig");app.root.addChild(rig);rig.setLocalScale(UNIT,UNIT,UNIT);
   camera.reparent(rig);camera.setLocalPosition(0,0,0);camera.setLocalEulerAngles(0,0,0);
   material=new pc.StandardMaterial();material.diffuse.set(.45,.78,.84);material.emissive.set(.08,.16,.18);material.opacity=.42;
   material.blendType=pc.BLEND_NORMAL;material.depthWrite=false;material.useLighting=false;material.update();
   leftHand=hand(app,rig,"left",material);rightHand=hand(app,rig,"right",material);panel=exitPanel(app,camera);hud=createVrHud(app,camera);
   session.addEventListener("select",select);session.addEventListener("visibilitychange",visibility);xr._referenceSpace.addEventListener("reset",resetSpace);
   camera.enabled=true;app.autoRender=oldAutoRender;
   notice("VR active · left stick move · right stick turn/menu · trigger interact · both grips hold 1s to exit");sync();
  },
  end(){hideHands();camera.enabled=false;xr.end(err=>{if(err){notice("Use the headset system menu to exit VR.");if(!xr.active)life.failed(err.message);}});},
  cleanup(reason){restoring=!disposed;release();notice(reason);if(!disposed){sync();queueMicrotask(()=>{if(!disposed){restoring=false;try{port.afterExit();app.resizeCanvas();}catch(error){notice(error instanceof Error?error.message:"XR view restore failed.");}finally{sync();}}});}}
 });
 const onAvailable=()=>sync(),onEnd=()=>life.ended(),onError=(error:Error)=>{if(life.phase==="active"){camera.enabled=false;life.stop(error.message||"XR renderer failed.");}};
 const onFrameBegin=()=>{
  if(life.phase!=="active")return;
  // PC skips its update/render entirely on an absent viewer pose. Mark
  // the frame invalid before that check, so a select event cannot reuse
  // the previous controller. Hide stale objects before a later valid frame.
  if(!tracker.beginFrame()){hideHands();controls.reset();camera.enabled=false;}
 };
 const onUpdate=(frame:XRFrame)=>{
  if(life.phase!=="active"||!rig)return;
  const space=xr._referenceSpace;
  if(!space||!session||frame.session!==session){camera.enabled=false;life.stop("XR tracking space unavailable.");return;}
  const viewer=frame.getViewerPose(space),native=port.native();
  if(!viewer||viewer.emulatedPosition||!native||!validVrPose(viewer.transform.position,viewer.transform.orientation)){camera.enabled=false;life.stop("Headset or native view tracking lost.");return;}
  head=viewer.transform.position;const q=viewer.transform.orientation;quat.set(q.x,q.y,q.z,q.w).transformVector(pc.Vec3.FORWARD,forward);
  headYaw=Math.atan2(forward.x,-forward.z);headPitch=Math.asin(Math.max(-1,Math.min(1,forward.y)));
  if(!origin){origin={x:head.x,y:0,z:head.z};rigYaw=wrap(native.pose.yaw-headYaw);}
  if(!safeVrHead(native.pose,native.world,offsetVrHead(origin,head,rigYaw))){camera.enabled=false;life.stop("Stay seated or standing in place on safe ground. VR ended.");return;}
  camera.enabled=true;tracker.accept(frame,space,session.visibilityState==="visible"?session.inputSources:[]);
  if(!supportsVrPropPush(tracker.grips.find(g=>g.side==="right")))pushEdge.reset();
  if(!tracker.grips.length)hud?.update(false);
  for(const visual of [leftHand,rightHand]){
   if(!visual)continue;const g=tracker.grips.find(p=>p.side===(visual===leftHand?"left":"right"));
   visual.entity.enabled=!!g;if(g){visual.entity.setLocalPosition(g.position.x,g.position.y,g.position.z);visual.entity.setLocalRotation(g.rotation.x,g.rotation.y,g.rotation.z,g.rotation.w);}
  }
 };
 app.on("frameupdate",onFrameBegin);xr.on("available:"+pc.XRTYPE_VR,onAvailable);xr.on("update",onUpdate);xr.on("end",onEnd);xr.on("error",onError);
 button.onclick=()=>{
  if(disposed||restoring)return;
  if(life.phase!=="idle"){life.stop();sync();return;}
  if(!port.gameplayReady()||!xr.isAvailable(pc.XRTYPE_VR))return;
  if(!port.canEnter()){notice(port.prepare()?"Preparing native first-person ground. Press Enter VR when ready.":"Select a safe first-person view and turn TV mode off.");sync();return;}
  if(!app.autoRender){notice("Wait for normal rendering to resume before entering VR.");return;}
  notice("Use the headset safety boundary. Keep seated or standing in place. Left stick move; right stick turns, click opens Exit menu.");life.start(true);sync();
 };
 sync();
 return {
  get busy(){return restoring||life.phase!=="idle";},get active(){return life.phase==="active";},
  sync,stop:(reason?:string)=>life.stop(reason),
  // Read only the stock action presentation after its existing update.
  // Never resolve, click or mutate native actions from the HUD.
  syncHud(prompt:VrDoorPrompt|undefined){
   hud?.update(life.phase==="active"&&tracker.fresh&&tracker.grips.length>0&&session?.visibilityState==="visible"&&!menu,prompt,
    supportsVrPropPush(tracker.grips.find(g=>g.side==="right"))&&port.canPushProp());
  },
  /** Run once from existing inspection frame before native stepInspection.
   * Menu and grip hold consume trigger rather than dispatch gameplay. */
  motion(pose:InspectionPose,dt:number){
   if(life.phase!=="active"||!tracker.fresh||!head||!origin)return;
   const enabled=session?.visibilityState==="visible",left=tracker.grips.find(g=>g.side==="left"),right=tracker.grips.find(g=>g.side==="right"),
    m=controls.sample(left,right,dt,enabled);
   if(m.exit){life.stop();return;}
   if(m.menu){menu=!menu;pushEdge.reset();hud?.update(false);if(panel)panel.entity.enabled=menu;tracker.discardSelect();}
   if(menu&&tracker.consumeSelect()){life.stop();return;}
   if(!enabled||menu){pushEdge.reset();tracker.discardSelect();return;}
   rigYaw=wrap(rigYaw+m.snap);const interact=tracker.consumeSelect();
   const dualGrip=left?.source.gamepad?.buttons[1]?.pressed===true&&right?.source.gamepad?.buttons[1]?.pressed===true;
   const push=pushEdge.sample(right,!interact&&!dualGrip&&supportsVrPropPush(right)&&port.canPushProp());
   const originSession=session,source=right?.source;
   // Only the same real session, uninterrupted tracking and actual input
   // edge can authorize a deferred stock solver impulse.
   return {pose:{...pose,yaw:wrap(rigYaw+headYaw),pitch:headPitch},keys:m.keys,interact,
    push:push?()=>push()&&life.phase==="active"&&session===originSession&&session?.visibilityState==="visible"&&!menu&&
      tracker.fresh&&tracker.grips.some(g=>g.source===source)&&port.canPushProp():undefined};
  },
  place(pose:InspectionPose,world:InspectionCollision){
   if(life.phase!=="active"||!tracker.fresh||!rig||!head||!origin)return;
   if(!safeVrHead(pose,world,offsetVrHead(origin,head,rigYaw))){camera.enabled=false;life.stop("Native head clearance lost. VR ended.");return;}
   const a=port.nativeAnchor(pose),c=Math.cos(rigYaw),s=Math.sin(rigYaw);
   rig.setPosition(a.x-(origin.x*c-origin.z*s)*UNIT,a.y,a.z-(origin.x*s+origin.z*c)*UNIT);
   rig.setEulerAngles(0,-rigYaw*deg,0);
  },
  dispose(){if(disposed)return;disposed=true;button.remove();status.remove();app.off("frameupdate",onFrameBegin);xr.off("available:"+pc.XRTYPE_VR,onAvailable);xr.off("update",onUpdate);
   if(life.phase!=="idle"){life.stop("VR disposed");life.failed("VR disposed");}else release();xr.off("end",onEnd);xr.off("error",onError);
  }
 };
}
