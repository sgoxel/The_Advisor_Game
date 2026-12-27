import test from "node:test";
import assert from "node:assert/strict";
import {bootGameplayReady,bootVrControlVisible,createBootInputGate,type BootGameplayState} from "../src/boot-gameplay-gate.ts";
const ready:BootGameplayState={genuineReady:true,rendererReady:true,shellHealthy:true,pageAvailable:true,
 overlayHidden:false,overlayDone:true,overlayOpacity:0,overlayPointerEvents:"none"};
test("coarse terrain 99% but first resident/required detail absent: all gameplay refused",()=>{
 assert.equal(bootGameplayReady({...ready,genuineReady:false,overlayDone:false,overlayOpacity:1,overlayPointerEvents:"auto"}),false);
});
test("authoritative world-ready event is not visual readiness until true opacity zero and no interception",()=>{
 assert.equal(bootGameplayReady({...ready,overlayDone:false,overlayOpacity:1,overlayPointerEvents:"auto"}),false);
 assert.equal(bootGameplayReady({...ready,overlayOpacity:.47}),false);
 assert.equal(bootGameplayReady({...ready,overlayPointerEvents:"auto"}),false);
 assert.equal(bootGameplayReady(ready),true);
});
test("honest loading timeout cannot grant control while resident readiness remains pending; late genuine readiness may",()=>{
 const dismissed={...ready,genuineReady:false};
 assert.equal(bootGameplayReady(dismissed),false);
 assert.equal(bootGameplayReady({...dismissed,overlayHidden:true}),false);
 assert.equal(bootGameplayReady({...dismissed,genuineReady:true}),true);
});
test("renderer loss, critical recovery and unavailable page suspend previously ready controls",()=>{
 for(const state of [{...ready,rendererReady:false},{...ready,shellHealthy:false},{...ready,pageAvailable:false}])assert.equal(bootGameplayReady(state),false);
 assert.equal(bootGameplayReady({...ready,overlayHidden:true,overlayDone:false,overlayOpacity:1,overlayPointerEvents:"auto"}),true);
});
test("blocked clicks, wheel and held keys do not become gameplay on reopening; fresh actions work",()=>{
 const gate=createBootInputGate();
 for(const type of ["pointerdown","pointermove","pointerup","click","wheel","input","change"])assert.equal(gate.blocks(false,type),true);
 assert(gate.blocks(false,"keydown","KeyW"));assert(gate.blocks(true,"keydown","KeyW",true));assert(!gate.blocks(true,"keyup","KeyW"));
 assert(!gate.blocks(true,"keydown","KeyW",false));assert(!gate.blocks(true,"keydown","KeyW",true));
 assert(!gate.blocks(true,"click"));
});

test("idle VR requires genuine control readiness and capability; an existing session always exposes exit",()=>{
 assert(!bootVrControlVisible(false,true,false));
 assert(!bootVrControlVisible(true,false,false));
 assert(bootVrControlVisible(true,true,false));
 assert(bootVrControlVisible(false,false,true));
});
