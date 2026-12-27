import test from "node:test";
import assert from "node:assert/strict";
import {createVrGripTracker} from "../src/webxr-inspection-input.ts";
import {createVrPropPushEdge,supportsVrPropPush} from "../src/webxr-prop-push.ts";
import {createVrHudPresenter} from "../src/webxr-hud-state.ts";
const space={} as XRReferenceSpace,gripSpace={} as XRSpace;
const source=(profile="oculus-touch-v3",handedness:"left"|"right"="right",mapping="xr-standard",present=true)=>{
 const buttons=Array.from({length:present?5:4},()=>({pressed:false,touched:false,value:0}));
 const input={profiles:[profile,"oculus-touch-v3"],handedness,targetRayMode:"tracked-pointer",gripSpace,
  gamepad:{mapping,connected:true,buttons}} as unknown as XRInputSource;
 return {input,press(down:boolean){if(buttons[4])buttons[4].pressed=down;}};
};
const tracked={transform:{position:{x:.25,y:1.2,z:-.45},orientation:{x:0,y:0,z:0,w:1}},emulatedPosition:false} as XRPose;
test("only registered right A layout and actual non-emulated same-frame grip, not fallback or unsupported controls",()=>{
 const tracker=createVrGripTracker(),frame={getPose:()=>tracked};
 for(const profile of ["oculus-touch-v2","oculus-touch-v3","meta-quest-touch-plus","meta-quest-touch-plus-v2"]){
  const s=source(profile);assert(supportsVrPropPush(tracker.accept(frame,space,[s.input])[0]));
 }
 for(const s of [source("arbitrary-device"),source("oculus-touch-v3","left"),source("oculus-touch-v3","right","standard"),source("oculus-touch-v3","right","xr-standard",false)]){
  assert(!supportsVrPropPush(tracker.accept(frame,space,[s.input])[0]));
 }
 assert.equal(tracker.accept({getPose:()=>({...tracked,emulatedPosition:true}) as XRPose},space,[source().input]).length,0);
 assert(!supportsVrPropPush(undefined));
});
test("new session, held input, tracking loss, changed identity and menu require fresh release then press; old leases die",()=>{
 const a=source(),b=source(),tracker=createVrGripTracker(),edge=createVrPropPushEdge();
 const read=(s:ReturnType<typeof source>,pose:XRPose|null=tracked)=>tracker.accept({getPose:()=>pose},space,[s.input])[0];
 a.press(true);assert.equal(edge.sample(read(a),true),undefined);
 a.press(false);assert.equal(edge.sample(read(a),true),undefined);
 a.press(true);const lease=edge.sample(read(a),true);assert(lease?.());
 assert.equal(edge.sample(read(a),true),undefined,"hold never repeats");
 assert.equal(edge.sample(read(a,null),true),undefined);assert(!lease());
 assert.equal(edge.sample(read(a),true),undefined,"reacquired held A does not push");
 a.press(false);edge.sample(read(a),true);a.press(true);const newer=edge.sample(read(a),true);assert(newer?.());
 assert.equal(edge.sample(read(a),false),undefined);assert(!newer(),"menu/blocked scope cancels deferred request");
 assert.equal(edge.sample(read(a),true),undefined);
 b.press(true);assert.equal(edge.sample(read(b),true),undefined,"replacement controller never inherits arm state");
 b.press(false);edge.sample(read(b),true);b.press(true);const final=edge.sample(read(b),true);assert(final?.());
 edge.reset();assert(!final(),"session end clears input");
});
test("action HUD advertises right-A only when eligible; no repeated paint for steady support",()=>{
 const paints:boolean[]=[],hud=createVrHudPresenter({paint(_content,canPush){paints.push(canPush);},show(){}});
 hud.update(false,undefined,true);assert.deepEqual(paints,[]);
 hud.update(true,undefined,false);
 hud.update(true,undefined,true);hud.update(true,undefined,true);
 hud.update(true,undefined,false);hud.update(false,undefined,true);
 assert.deepEqual(paints,[false,true,false]);
});
