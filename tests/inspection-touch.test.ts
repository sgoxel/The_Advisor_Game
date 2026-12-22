import assert from "node:assert/strict";
import test from "node:test";
import {createTouchInspectionInput,createTouchObjectGesture,touchInspectionPhone} from "../src/inspection-touch.ts";
import {stepInspection} from "../src/inspection-locomotion.ts";

test("touch-primary phones only, independent of rotation and pointer lock",()=>{
  for(const [w,h] of [[412,915],[915,412],[390,844],[844,390]])assert(touchInspectionPhone(true,5,w,h));
  assert(!touchInspectionPhone(false,10,390,844));
  assert(!touchInspectionPhone(true,0,390,844));
  assert(touchInspectionPhone(true,0,390,844,true),"WebKit Touch Events with zero reported touch points");
  assert(!touchInspectionPhone(false,0,390,844,true),"fine-pointer desktop remains excluded");
  assert(!touchInspectionPhone(true,10,768,1024));
  assert(!touchInspectionPhone(true,10,0,1024));
});

test("stick dead zone, continuous strength and diagonals normalize before the existing collision system",()=>{
  const input=createTouchInspectionInput();
  input.stick(.03,-.1);assert(!input.active);
  input.stick(0,-.57);assert.ok(Math.abs(input.sample().analog!.forward-.5)<1e-8);
  input.stick(1,-1);const k=input.sample();assert.ok(Math.abs(Math.hypot(k.analog!.forward,k.analog!.strafe)-1)<1e-9);
  const origin={feet:{x:0,z:0,y:0},yaw:0,pitch:0,verticalMps:0,grounded:true};
  const world={ground:()=>({heightM:0,slope:0,walkable:true}), clear:()=>true};
  input.stick(0,-.57);
  const next=stepInspection(origin,input.sample(),.02,world);
  assert.ok(Math.abs(Math.hypot(next.feet.x,next.feet.z)-.032)<1e-8);
  const stopped=stepInspection(origin,input.sample(),.02,{...world,clear:()=>false});
  assert.deepEqual(stopped.feet,origin.feet);
});

test("jump is one edge and cancellation releases all fingers and actions",()=>{
  const input=createTouchInspectionInput();
  input.stick(.7,0);input.down(1,"sprint");input.down(2,"jump");input.down(3,"crouch");
  assert.equal(input.sample().jumpPressed,true);input.down(2,"jump");
  assert.equal(input.sample().jumpPressed,false);
  input.up(3);assert.equal(input.sample().crouch,false);
  assert.equal(input.sample().sprint,true);
  input.up(2);input.down(4,"jump");input.clear();
  assert.equal(input.sample().jumpPressed,false);assert.equal(input.active,false);
});

test("context object input commits on its own release and never on cancel or a stale room",()=>{
 const gestures=createTouchObjectGesture(),room={},next={},move=createTouchInspectionInput();
 move.stick(.6,0);
 assert(gestures.start(4,room,"push"));
 assert.equal(gestures.release(3,room,true),undefined);
 assert.equal(gestures.release(4,room,true),"push");
 assert.equal(gestures.release(4,room,true),undefined);
 assert(move.sample().analog!.strafe>0,"second finger stays active");
 assert(gestures.start(5,room,"toss"));gestures.cancel(5);
 assert.equal(gestures.release(5,room,true),undefined);
 assert(gestures.start(6,room,"toss"));
 assert.equal(gestures.release(6,next,true),undefined);
 assert(gestures.start(7,next,"push"));
 assert.equal(gestures.release(7,next,false),undefined);
});
