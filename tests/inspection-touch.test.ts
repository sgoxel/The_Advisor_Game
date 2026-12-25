import assert from "node:assert/strict";
import test from "node:test";
import {createTouchInspectionInput,createTouchObjectGesture,touchInspectionPhone,mountTouchInspection,touchLookStart} from "../src/inspection-touch.ts";
import {stepInspection,lookInspection,lookTouchInspection} from "../src/inspection-locomotion.ts";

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

const cameraOrigin={feet:{x:4,z:6,y:2},yaw:0,pitch:0,verticalMps:0,grounded:true};
const near=(actual:number,expected:number)=>assert.ok(Math.abs(actual-expected)<1e-10,actual+" != "+expected);
test("phone look doubles all four directions without altering desktop mouse or feet",()=>{
 for(const [dx,dy] of [[80,0],[-80,0],[0,80],[0,-80],[60,-50]]){
  const phone=lookTouchInspection(cameraOrigin,dx,dy),desktop=lookInspection(cameraOrigin,dx,dy);
  near(desktop.yaw,dx*.0022);near(desktop.pitch,-dy*.0022);
  near(phone.yaw,desktop.yaw*2);near(phone.pitch,desktop.pitch*2);
  assert.equal(phone.feet,cameraOrigin.feet);assert.equal(phone.grounded,cameraOrigin.grounded);
  assert.equal(phone.verticalMps,cameraOrigin.verticalMps);
 }
 near(lookInspection(cameraOrigin,500,0).yaw,96*.0022);
 near(lookInspection(cameraOrigin,0,-500).pitch,96*.0022);
});
test("touch swipe travelled distance is preserved with both coalesced and split pointer events",()=>{
 // 160 CSS px fits within either phone orientation, including one coalesced
 // event that used to be truncated by the desktop 96px spike clamp.
 for(const [dx,dy] of [[160,0],[-160,0],[0,160],[0,-160],[160,-160]]){
  const one=lookTouchInspection(cameraOrigin,dx,dy);
  let many=cameraOrigin;
  for(let i=0;i<8;i++)many=lookTouchInspection(many,dx/8,dy/8);
  near(one.yaw,many.yaw);near(one.pitch,many.pitch);
  near(one.yaw,dx*.0044);near(one.pitch,-dy*.0044);
 }
});
test("phone pitch clamps at +/-85 degrees, yaw wraps, and non-finite input is ignored",()=>{
 const max=85*Math.PI/180;
 near(lookTouchInspection(cameraOrigin,0,-1000).pitch,max);
 near(lookTouchInspection(cameraOrigin,0,1000).pitch,-max);
 const right=lookTouchInspection({...cameraOrigin,yaw:Math.PI-.1},100,0);
 near(right.yaw,-Math.PI+.34);
 const left=lookTouchInspection({...cameraOrigin,yaw:-Math.PI+.1},-100,0);
 near(left.yaw,Math.PI-.34);
 assert.equal(lookTouchInspection(cameraOrigin,Infinity,0),cameraOrigin);
 assert.equal(lookTouchInspection(cameraOrigin,0,NaN),cameraOrigin);
 const input=createTouchInspectionInput();input.stick(.3,-.57);
 const movement=input.sample();lookTouchInspection(cameraOrigin,160,-60);
 assert.deepEqual(input.sample(),movement);
});

// The actual pointer listeners installed by mountTouchInspection are exercised
// on a tiny DOM/capture harness. It models browser capture retargeting, not an
// Android gesture recognizer. Only the real EVPC browser witness can validate
// hit testing/render timing beyond this event-contract integration test.
test("portrait actual HUD starts repeated equal swipes on both interior halves, retains capture across controls, and releases correctly",()=>{
 const owners=new Map<number,FakeElement>();
 class FakeElement extends EventTarget {
  hidden=false;id="";className="";textContent="";type="";dataset:Record<string,string>={};style:Record<string,string>={};children:FakeElement[]=[];
  bounds={left:0,top:0,width:390,height:844,right:390,bottom:844};
  setAttribute(){} append(...els:FakeElement[]){this.children.push(...els);}
  getBoundingClientRect(){return this.bounds;}
  setPointerCapture(id:number){owners.set(id,this);}hasPointerCapture(id:number){return owners.get(id)===this;}
  releasePointerCapture(id:number){owners.delete(id);}
 }
 const canvas=new FakeElement(),body=new FakeElement(),prior=Object.getOwnPropertyDescriptor(globalThis,"document");
 Object.defineProperty(globalThis,"document",{configurable:true,value:{body,createElement:()=>new FakeElement()}});
 try{
  let enabled=true,pose=cameraOrigin;const input=createTouchInspectionInput(),deltas:number[][]=[];
  const hud=mountTouchInspection(canvas as unknown as HTMLCanvasElement,input,()=>enabled,(dx,dy)=>{deltas.push([dx,dy]);pose=lookTouchInspection(pose,dx,dy);});hud.show(true);
  const overlay=new FakeElement();
  const send=(hit:FakeElement,type:string,id:number,x:number,y=300,pointerType="touch")=>{
   const target=owners.get(id)??hit;target.dispatchEvent(Object.assign(new Event(type,{cancelable:true}),{pointerId:id,pointerType,clientX:x,clientY:y}));
   if(type==="pointerup"||type==="pointercancel"||type==="lostpointercapture")owners.delete(id);
  };
  for(let repeat=0;repeat<4;repeat++){
   pose=cameraOrigin;deltas.length=0;
   for(const direction of [1,-1]){
    const start=direction===1?110:280;assert.equal(start>=195,direction===-1,"historical right-half gate loses every rightward reset");
    send(canvas,"pointerdown",1,start);assert.equal(owners.get(1),canvas);
    for(let i=1;i<=8;i++)send(i===4?overlay:canvas,"pointermove",1,start+direction*20*i);
    send(overlay,"pointerup",1,start+direction*160);assert(!owners.has(1));
    near(pose.yaw,direction===1?160*.0044:0);
   }
   assert.equal(deltas.length,16);assert.deepEqual(deltas.map(q=>q[0]),[...Array(8).fill(20),...Array(8).fill(-20)]);
  }
  // A visible UI control remains the hit target for a new touch. Capture is
  // never stolen from another pointer; loss, cancellation and clear release
  // the active gesture without a yaw jump from the previous finger.
  deltas.length=0;send(overlay,"pointerdown",3,120);send(overlay,"pointermove",3,180);assert.equal(deltas.length,0);
  for(const event of ["pointercancel","lostpointercapture"]){send(canvas,"pointerdown",1,120);send(canvas,"pointerdown",2,270);send(canvas,"pointermove",2,220);assert.equal(deltas.length,0);send(canvas,event,1,120);send(canvas,"pointermove",1,170);assert.equal(deltas.length,0);}
  send(canvas,"pointerdown",1,120);hud.clear();assert(!owners.has(1));send(canvas,"pointermove",1,200);assert.equal(deltas.length,0);
  enabled=false;send(canvas,"pointerdown",1,120);assert(!owners.has(1));enabled=true;
  send(canvas,"pointerdown",1,10);assert(!owners.has(1));send(canvas,"pointerdown",1,380);assert(!owners.has(1));
  canvas.bounds={left:0,top:0,width:844,height:390,right:844,bottom:390};
  send(canvas,"pointerdown",1,200);assert(!owners.has(1),"landscape retains right-half start");send(canvas,"pointerdown",1,460);assert.equal(owners.get(1),canvas);send(canvas,"pointermove",1,500);near(deltas[0][0],40);send(canvas,"pointerup",1,500);
  send(canvas,"pointerdown",1,500,300,"mouse");assert(!owners.has(1),"desktop never captured by touch HUD");
 }finally{if(prior)Object.defineProperty(globalThis,"document",prior);else Reflect.deleteProperty(globalThis,"document");}
});

test("portrait clear-canvas starts are symmetric with translated bounds; landscape unchanged",()=>{
 const b={left:10,width:390,height:844};for(const offset of [0,4,23,24,25,80,145,195])assert.equal(touchLookStart(b,b.left+offset),touchLookStart(b,b.left+b.width-offset));
 assert(touchLookStart(b,110));assert(touchLookStart(b,290));assert(!touchLookStart(b,15));
 assert(!touchLookStart({left:0,width:844,height:390},421));assert(touchLookStart({left:0,width:844,height:390},422));
});
