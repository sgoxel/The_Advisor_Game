import assert from "node:assert/strict";
import test from "node:test";
import {inspectionCollision,type InspectionBounds} from "../src/inspection-contact.ts";
import {createInspectionInput} from "../src/inspection-input.ts";
import {beginInspection,INSPECTION_BODY,INSPECTION_CROUCH,stepInspection,
  type InspectionCollision,type InspectionKeys} from "../src/inspection-locomotion.ts";

const idle:InspectionKeys={forward:false,back:false,left:false,right:false};
const plane=()=>({heightM:0,slope:0,walkable:true});
const makeWorld=(...blocks:InspectionBounds[])=>inspectionCollision({supports:plane,solids:()=>blocks});
const start=(world:InspectionCollision)=>{const pose=beginInspection(0,0,0,world);assert(pose);return pose;};
const dt=1/60;
const close=(a:number,b:number)=>assert(Math.abs(a-b)<1e-7,a+" != "+b);

test("FPS input consumes a tap's jump edge once, ignores held repeat and clears queued and held keys",()=>{
  const i=createInspectionInput();
  assert.equal(i.down("Enter",false),false);
  i.down("ShiftRight",false);i.down("KeyA",false);i.down("AltLeft",false);i.down("Space",false);
  i.up("Space"); // An actual quick key press and release within one frame.
  assert.deepEqual(i.sample(),{...idle,left:true,sprint:true,crouch:true,jumpPressed:true});
  i.down("Space",true);
  assert.equal(i.sample().jumpPressed,false);
  i.down("Space",false);i.down("Space",false);
  assert.equal(i.sample().jumpPressed,true);
  i.down("Space",true);
  assert.equal(i.sample().jumpPressed,false);
  i.up("Space");i.down("Space",false);
  i.clear();
  assert.equal(i.active,false);
  assert.deepEqual(i.sample(),{...idle,sprint:false,crouch:false,jumpPressed:false});
  i.down("KeyA",true);i.down("Space",true);
  assert.equal(i.active,false,"repeat cannot restart movement after focus loss");
});

test("Shift increases speed only while held; diagonal is normalized and crouch overrides sprint",()=>{
  const world=makeWorld(), p=start(world);
  const walk=stepInspection(p,{...idle,forward:true},dt,world);
  const sprint=stepInspection(p,{...idle,forward:true,sprint:true},dt,world);
  const diagonal=stepInspection(p,{...idle,forward:true,right:true,sprint:true},dt,world);
  const released=stepInspection(sprint,{...idle,forward:true},dt,world);
  const crouched=stepInspection(p,{...idle,forward:true,sprint:true,crouch:true},dt,world);
  close(-walk.feet.z, INSPECTION_BODY.speedMps*dt);
  close(-sprint.feet.z, INSPECTION_BODY.sprintSpeedMps*dt);
  close(Math.hypot(diagonal.feet.x,diagonal.feet.z), -sprint.feet.z);
  close(sprint.feet.z-released.feet.z,-walk.feet.z);
  close(-crouched.feet.z, INSPECTION_CROUCH.speedMps*dt);
});

test("one grounded Space press jumps, holding repeat never jumps again, and a new press works after landing",()=>{
  const world=makeWorld(), input=createInspectionInput();
  let p=start(world), max=0, lifts=0;
  input.down("Space",false);
  for(let f=0;f<110;f++){
    if(f>0)input.down("Space",true);
    const last=p;
    p=stepInspection(p,input.sample(),dt,world);
    if(last.grounded&&!p.grounded)lifts++;
    max=Math.max(max,p.feet.y);
  }
  assert(max>.77&&max<.83,max+" m high");
  assert.equal(lifts,1);
  assert(p.grounded);
  close(p.feet.y,0);
  input.up("Space");
  input.down("Space",false);
  assert(stepInspection(p,input.sample(),dt,world).feet.y>.05);
  // An airborne press is ignored and must not get buffered until landing.
  p=stepInspection(p,{...idle,jumpPressed:true},dt,world);
  for(let f=0;f<80;f++)p=stepInspection(p,{...idle,jumpPressed:f===5},dt,world);
  assert(p.grounded&&p.feet.y===0);
});

test("native sweep stops a jump at a low ceiling and running at a thin wall",()=>{
  const ceiling={minX:-2,maxX:2,minY:1.96,maxY:2,minZ:-3,maxZ:3};
  const wall={minX:.8,maxX:.8,minY:0,maxY:3,minZ:-3,maxZ:3};
  const world=makeWorld(ceiling,wall);
  let p=start(world), max=0;
  for(let f=0;f<75;f++){
    p=stepInspection(p,{...idle,right:true,sprint:true,jumpPressed:f===0},dt,world);
    max=Math.max(max,p.feet.y);
  }
  assert(max>.09&&max<=.181,max+" m high");
  assert(p.feet.x<=.54+1e-7&&p.feet.x>.47,p.feet.x+" m lateral");
  assert(p.grounded&&p.feet.y===0);
});

test("crouch grants low passage, refuses standing under it, and recovers once clear",()=>{
  const lintel={minX:.5,maxX:1.6,minY:1.35,maxY:2.1,minZ:-2,maxZ:2};
  const world=makeWorld(lintel);
  const keys={...idle,right:true};
  let standing=start(world), crouched=start(world);
  for(let f=0;f<45;f++){
    standing=stepInspection(standing,keys,dt,world);
    crouched=stepInspection(crouched,{...keys,crouch:true},dt,world);
  }
  assert(standing.feet.x<.5-INSPECTION_BODY.radiusM);
  assert(crouched.crouched&&crouched.feet.x>1.15&&crouched.feet.x<1.3);
  crouched=stepInspection(crouched,idle,dt,world);
  assert(crouched.crouched,"a released Alt is not permission to clip into a lintel");
  const unknown={...world,clear:()=>undefined};
  assert(stepInspection(crouched,idle,dt,unknown).crouched,"unknown headroom is still blocked");
  for(let f=0;f<36;f++)crouched=stepInspection(crouched,keys,dt,world);
  assert(!crouched.crouched&&crouched.feet.x>1.9);
});

test("new speeds and vertical motion do not grant entry through missing or steep terrain",()=>{
  const world=inspectionCollision({supports:x=>x>.66?undefined:x>.47?{...plane(),slope:1}:plane(),solids:()=>[]});
  let p=start(world);
  for(let f=0;f<90;f++)p=stepInspection(p,{...idle,right:true,sprint:true,jumpPressed:f===0},dt,world);
  assert(p.grounded&&p.feet.x<=.47-INSPECTION_BODY.radiusM&&p.feet.x>.15);
});
