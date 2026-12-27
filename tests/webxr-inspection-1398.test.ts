import test from "node:test";
import assert from "node:assert/strict";
import {createVrControls,createVrGripTracker,vrRendererPreference,createVrSessionLifecycle,deferVrRestore,offsetVrHead,readVrGrip,safeVrHead,vrRigUnit,vrStick,VR_SNAP_RAD} from "../src/webxr-inspection-input.ts";
import {gripHandGeometry} from "../src/webxr-hand-art.ts";
import {inspectionCollision} from "../src/inspection-contact.ts";
import {stepInspection,type InspectionPose} from "../src/inspection-locomotion.ts";

test("actual tracked controller grip data is fresh per frame; absent hand/controller or pose hides instead of using stale transform",()=>{
 const space={} as XRReferenceSpace,gripSpace={} as XRSpace;
 const source={handedness:"left",targetRayMode:"tracked-pointer",gripSpace} as XRInputSource;
 let pose={transform:{position:{x:.25,y:1.2,z:-.45},orientation:{x:0,y:0,z:0,w:1}}} as XRPose|null;
 const frame={getPose:(s:XRSpace,r:XRSpace)=>{assert.equal(s,gripSpace);assert.equal(r,space);return pose;}};
 assert.equal(readVrGrip(frame,space,source)?.side,"left");
 assert.equal(readVrGrip(frame,space,source)?.position.x,.25);
 pose=null;
 assert.equal(readVrGrip(frame,space,source),undefined,"tracking loss doesn't reuse a prior pose");
 assert.equal(readVrGrip(frame,undefined,source),undefined);
 assert.equal(readVrGrip(frame,space,{...source,hand:{} as XRHand}),undefined,"not finger tracking");
 assert.equal(readVrGrip(frame,space,{...source,gripSpace:undefined}),undefined);
});
test("source lifecycle refuses unsafe entries and cancels a pending grant, then cleans once on actual end",()=>{
 let requested=0,entered=0,ended=0,cleaned:string[]=[];let callback!:(err?:Error|null)=>void;
 const life=createVrSessionLifecycle({request(done){requested++;callback=done;},enter(){entered++;},end(){ended++;},cleanup(why){cleaned.push(why);}});
 assert.equal(life.start(false),false);assert.equal(requested,0);
 assert(life.start(true));assert.equal(life.phase,"starting");assert.equal(life.start(true),false);
 assert(life.stop("cancelled"));assert.equal(life.phase,"ending");
 callback(null);assert.equal(entered,0);assert.equal(ended,1);life.ended();assert.deepEqual(cleaned,["cancelled"]);assert.equal(life.phase,"idle");
 callback(null);assert.equal(entered,0);
 assert(life.start(true));callback(Error("XR permission denied"));assert.equal(life.phase,"idle");assert.deepEqual(cleaned,["cancelled","XR permission denied"]);
 assert(life.start(true));callback(null);assert.equal(life.phase,"active");assert.equal(entered,1);life.ended();assert.equal(life.phase,"idle");assert.equal(cleaned.length,3);
 life.ended();assert.equal(cleaned.length,3);
});
test("XR-standard axes only, slow analog, snap turn and deliberate dual-grip menu/exit edges",()=>{
 const gamepad=(x:number,y:number,grip=false,menu=false)=>({mapping:"xr-standard",axes:[0,0,x,y],buttons:[{pressed:false},{pressed:grip},{pressed:false},{pressed:menu}]} as unknown as Gamepad);
 const grip=(side:"left"|"right",pad:Gamepad)=>({source:{gamepad:pad} as XRInputSource,side,position:{x:0,y:1,z:0},rotation:{x:0,y:0,z:0,w:1}});
 assert.deepEqual(vrStick(gamepad(.08,.08)),[0,0]);assert.deepEqual(vrStick({...gamepad(1,1),mapping:"standard"}),[0,0]);
 const controls=createVrControls(),left=grip("left",gamepad(0,-1)),right=grip("right",gamepad(1,0));
 let m=controls.sample(left,right,.05,true);assert(Math.abs(m.keys.analog.forward-.55)<1e-10);assert.equal(m.snap,VR_SNAP_RAD);
 assert.equal(controls.sample(left,right,.05,true).snap,0);controls.sample(left,grip("right",gamepad(0,0)),.05,true);
 assert.equal(controls.sample(left,right,.05,true).snap,VR_SNAP_RAD);
 const press=grip("right",gamepad(0,0,false,true));assert(controls.sample(left,press,.05,true).menu);assert(!controls.sample(left,press,.05,true).menu);
 const L=grip("left",gamepad(0,0,true)),R=grip("right",gamepad(0,0,true));
 for(let i=0;i<9;i++)assert(!controls.sample(L,R,.1,true).exit);
 assert(!controls.sample(undefined,R,.1,true).exit);
 for(let i=0;i<9;i++)assert(!controls.sample(L,R,.1,true).exit);
 let exit=false;for(let i=0;i<3;i++)exit||=controls.sample(L,R,.1,true).exit;assert(exit);
 assert(!controls.sample(L,R,.1,false).exit);
});
test("physical metres rig and real native swept collision reject unsafe headset offset, stock analog remains colliding",()=>{
 assert.equal(vrRigUnit(15),1/15);
 const p:InspectionPose={feet:{x:0,y:0,z:0},yaw:Math.PI/2,pitch:0,verticalMps:0,grounded:true};
 const world=inspectionCollision({supports:()=>({heightM:0,slope:0,walkable:true}),solids:()=>[{minX:.55,maxX:.65,minZ:-1,maxZ:1,minY:0,maxY:3}]});
 assert(safeVrHead(p,world,{x:0,y:1.68,z:0}));
 assert(!safeVrHead(p,world,{x:.4,y:1.68,z:0}),"head route crosses actual collision prism");
 assert(!safeVrHead(p,world,{x:0,y:1.68,z:.5}),"bounded standing/seated reference");
 assert(!safeVrHead({...p,grounded:false},world,{x:0,y:1.68,z:0}));
 const offset=offsetVrHead({x:1,y:0,z:2},{x:1.10,y:1.6,z:2},Math.PI/2);
 assert(Math.abs(offset.x)<1e-8&&Math.abs(offset.z-.1)<1e-8&&offset.y===1.6);
 let q=p;const keys={forward:true,back:false,left:false,right:false,analog:{forward:.55,strafe:0}};
 for(let i=0;i<90;i++)q=stepInspection(q,keys,1/60,world);
 assert(q.feet.x>0&&q.feet.x<=.29+1e-5,"existing native collision refuses wall crossing");
});
test("two fixed-grip hand meshes are distinct, finite and small, no extra fingers from tracking",()=>{
 const l=gripHandGeometry("left"),r=gripHandGeometry("right");
 assert.equal(l.triangles,r.triangles);assert(l.triangles>100&&l.triangles<350);
 assert.notDeepEqual(l.positions,r.positions);
 for(const g of [l,r]){assert(g.positions.length===g.normals.length);assert(g.positions.every(x=>Number.isFinite(x)&&Math.abs(x)<.10));assert(g.normals.every(Number.isFinite));}
});


test("same input source valid → null → valid cannot reuse a select or opposite hand; a new action edge is required",()=>{
 const tracker=createVrGripTracker(),space={} as XRReferenceSpace,leftSpace={} as XRSpace,rightSpace={} as XRSpace;
 const left={handedness:"left",targetRayMode:"tracked-pointer",gripSpace:leftSpace} as XRInputSource;
 const right={handedness:"right",targetRayMode:"tracked-pointer",gripSpace:rightSpace} as XRInputSource;
 const valid={transform:{position:{x:0,y:1.2,z:-.3},orientation:{x:0,y:0,z:0,w:1}}} as XRPose;
 let leftPose:XRPose|undefined=valid;let rightPose:XRPose|undefined=valid;
 const frame={getPose:(s:XRSpace)=>s===leftSpace?leftPose:rightPose};
 tracker.beginFrame();tracker.accept(frame,space,[left,right]);assert.equal(tracker.grips.length,2);
 assert(tracker.queueSelect(left));tracker.beginFrame();leftPose=undefined;
 tracker.accept(frame,space,[left,right]);assert.deepEqual(tracker.grips.map(g=>g.source),[right]);assert(!tracker.consumeSelect());assert(!tracker.queueSelect(left));
 tracker.beginFrame();leftPose=valid;tracker.accept(frame,space,[left,right]);assert.equal(tracker.grips.length,2);assert(!tracker.consumeSelect(),"reacquisition has no stale select or ray");
 assert(tracker.queueSelect(left));assert(tracker.consumeSelect());assert(!tracker.consumeSelect());
 assert(tracker.queueSelect(right));tracker.beginFrame();assert(!tracker.fresh);assert(!tracker.queueSelect(right));tracker.beginFrame();
 tracker.accept(frame,space,[left,right]);assert(!tracker.consumeSelect(),"skipped engine viewer frame invalidates queued edge");
 rightPose=undefined;tracker.beginFrame();tracker.accept(frame,space,[left,right]);assert.deepEqual(tracker.grips.map(g=>g.source),[left]);
});
test("ordinary WebGPU remains default; genuine VR without a GPU XR binding chooses compatible WebGL2",async()=>{
 assert.deepEqual(vrRendererPreference(false,false,undefined),{required:undefined,fallback:false});
 assert.deepEqual(vrRendererPreference(true,true,undefined),{required:undefined,fallback:false});
 assert.deepEqual(vrRendererPreference(true,false,undefined),{required:"webgl2",fallback:true});
 assert.deepEqual(vrRendererPreference(true,false,"webgpu"),{required:"webgpu",fallback:false});
 const {readFile}=await import("node:fs/promises");
 const main=await readFile(new URL("../src/main.ts",import.meta.url),"utf8"),renderer=await readFile(new URL("../src/renderer.ts",import.meta.url),"utf8");
 assert.match(main,/if\(rendererState\.immersiveVrSupport\)options\.xr=pc\.XrManager;/);
 assert.match(renderer,/pc\.XrManager\.isDeviceSupported\(pc\.DEVICETYPE_WEBGL2,pc\.XRTYPE_VR\)/);
 assert.match(renderer,/pc\.XrManager\.isDeviceSupported\(pc\.DEVICETYPE_WEBGPU,pc\.XRTYPE_VR\)/);
});


test("engine end listeners detach before deferred lens restore; original camera state restored even on setter failure",async()=>{
 let clipListenerAttached=true,restored=0,state=0,reported=0,alive=true;
 const port={alive:()=>alive,restoreLens(){assert(!clipListenerAttached);restored++;},restoreState(){state++;},report(){reported++;}};
 // PC end callback occurs while an ended XRSession still owns clip listeners.
 deferVrRestore(port);assert.equal(restored,0);assert.equal(state,0);
 clipListenerAttached=false;await Promise.resolve();assert.equal(restored,1);assert.equal(state,1);
 deferVrRestore({...port,restoreLens(){throw Error("lens listener failed");}});await Promise.resolve();assert.equal(reported,1);assert.equal(state,2);
 deferVrRestore(port);alive=false;await Promise.resolve();assert.equal(restored,1);assert.equal(state,2);
});
