import assert from "node:assert/strict";
import test from "node:test";
import {advanceFocusRoute,inFocusAdmissionArea,metricCursorAt,metricRoutePosition,prepareMetricRoute} from "../src/focus-locomotion.ts";
import {INSPECTION_LENS,inspectionGroundFocus,inspectionEntry,inspectionHalo,inspectionRecenterMotion,inspectionStreamRefresh,inspectionViewLine} from "../src/inspection-view.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import {tileAt} from "../src/world.ts";
import type {InspectionCollision,InspectionPose} from "../src/inspection-locomotion.ts";

const base:InspectionPose={feet:{x:0,z:0,y:30},yaw:0,pitch:0,grounded:true,verticalMps:0};
test("nearest certified entry is deterministic and does not change the map camera",()=>{
  const near:InspectionCollision={
    ground(x,z){return x<-.1&&Math.abs(z)<1?{heightM:30,slope:0,walkable:true}:undefined;},
    clear(){return true;},
  };
  assert.deepEqual(inspectionEntry(.4,near)?.feet,{x:-.5,z:0,y:30});
  assert.equal(inspectionEntry(0,{...near,clear:()=>undefined}),undefined);
});

test("only the first-person lens doubles its original vertical field of view",()=>{
  assert.equal(INSPECTION_LENS.fov,2*62);
  assert.equal(INSPECTION_LENS.nearM,.08);
  assert.equal(INSPECTION_LENS.farM,60);
});

test("inspection uses a normal eye-height and a presentation-only stream threshold",()=>{
  const frame=new LocalRenderFrame(-48948,11617);
  const lines=inspectionViewLine(frame,{...base,pitch:Math.PI/6});
  assert.ok(Math.abs(lines.eyeM-31.68)<1e-8);
  assert.ok(Math.abs(lines.lookM-33.68)<1e-8);
  assert.ok(lines.look.z<lines.eye.z);
  assert.equal(inspectionStreamRefresh(base,{...base,pitch:1}),false);
  assert.equal(inspectionStreamRefresh(base,{...base,yaw:.08,feet:{...base.feet,x:.8}}),false);
  assert.equal(inspectionStreamRefresh(base,{...base,yaw:.4}),true);
  assert.equal(inspectionStreamRefresh({...base,yaw:Math.PI-.03},{...base,yaw:-Math.PI+.02}),false);
  assert.equal(inspectionStreamRefresh(base,{...base,feet:{...base.feet,z:2}}),true);
});

test("a physical fine halo wraps longitude and never invents a polar neighbour",()=>{
  const ring=inspectionHalo(tileAt(17,0,65536))!;
  assert.equal(new Set(ring.map(t=>t.key)).size,9);
  assert(ring.some(t=>t.x===2**17-1));
  assert.equal(inspectionHalo(tileAt(17,0,32768)),undefined);
});


test("discard the capture recenter spike but accept ordinary look and later motions",()=>{
  assert.equal(inspectionRecenterMotion(1,-510,332),true);
  assert.equal(inspectionRecenterMotion(1,65,17),false);
  assert.equal(inspectionRecenterMotion(2,10,-332),true);
  assert.equal(inspectionRecenterMotion(3,-510,332),false);
});

test("FPS animal focus follows walked eye and heading instead of the entry map pin", () => {
  const frame = new LocalRenderFrame(-30827,14950);
  const buffer = {entryBufferM:18, exitBufferM:24};
  const initial=inspectionGroundFocus(frame,base,1.45,buffer);
  const moved={...base,feet:{x:0,z:-22,y:30}};
  const look=inspectionGroundFocus(frame,moved,1.45,buffer);
  const reverse=inspectionGroundFocus(frame,{...moved,yaw:Math.PI},1.45,buffer);
  const area=(o:typeof look)=>({...o.shape,origin:{eastM:0,northM:0}});
  assert.notEqual(look.z,initial.z);
  assert.equal(reverse.z,look.z);
  assert.equal(inFocusAdmissionArea({eastM:0,northM:39},area(look),0),true);
  assert.equal(inFocusAdmissionArea({eastM:0,northM:39},area(reverse),0),false);
  assert.equal(inFocusAdmissionArea({eastM:0,northM:75},area(look),0),true);
  assert.equal(inFocusAdmissionArea({eastM:0,northM:95},area(look),0),false);
  assert.equal(inFocusAdmissionArea({eastM:85,northM:5},area(look),0),false);
  const route=prepareMetricRoute([{eastM:0,northM:39},{eastM:0,northM:70}]);
  const held=metricCursorAt(route,0), pace={nearMps:1.25,farMps:10};
  const observed=advanceFocusRoute(route,held,1,pace,area(look));
  assert.equal(metricRoutePosition(route,observed).distanceM,1.25);
  assert.deepEqual(advanceFocusRoute(route,observed,0,pace,area(reverse)),observed);
  const gone=advanceFocusRoute(route,observed,1,pace,area(reverse));
  assert.equal(metricRoutePosition(route,gone).distanceM,11.25);
});
