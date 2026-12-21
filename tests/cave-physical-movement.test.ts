import test from "node:test";
import assert from "node:assert/strict";
import {buildCaveContact} from "../src/cave-shell-contact.ts";
import {buildCaveShell} from "../src/cave-shell-mesh.ts";
import {planCaveInterior,nearbyCaveSections} from "../src/cave-room-plan.ts";
import type {CaveMouthFootprint} from "../src/cave-mouth-approach.ts";
import type {CavePortalReadiness} from "../src/cave-threshold-handoff.ts";
import {cavePhysicalMovement} from "../src/cave-physical-movement.ts";
import {beginInspection,stepInspection,type InspectionCollision} from "../src/inspection-locomotion.ts";
const mouth:CaveMouthFootprint={kind:"installed-surface-mouth",interiorId:"test-cave",
  outsideSurfaceKey:"dry",widthM:3.3,approachDepthM:2,thresholdHeightM:25};
const plan=planCaveInterior("CAVE-MOVEMENT-A",mouth)!;
const shell=buildCaveShell(plan,nearbyCaveSections(plan,plan.entranceId))!;
const frame={project:(x:number,z:number,y:number)=>({x,y:y+25,z}),local:(x:number,z:number)=>({acrossM:x,inwardM:z})};
const contact=buildCaveContact(shell,frame)!;
const ready:CavePortalReadiness={interiorId:mouth.interiorId,leafOpen:true,ownerSerial:16,
  displaySerial:16,collisionSerial:16,outsideSupportKey:mouth.outsideSurfaceKey,readyEntryAndExit:true};
const keys=(forward=false,back=false,right=false)=>({forward,back,left:false,right});
function example(stitched=false){
  let readiness:CavePortalReadiness|undefined=ready, block=false, covered=true;
  const outside:InspectionCollision={
    ground:(_x,z,_r,reach)=>z<=0?(!stitched||z<=-.261?{heightM:25,slope:0,walkable:true}:undefined):
      z>2&&(reach??Infinity)>31?{heightM:32,slope:0,walkable:true}:undefined,
    clear:(_a,b)=>!(block&&b.z>0),
  };
  const state=cavePhysicalMovement(outside,{mouth,readiness:()=>readiness,contact:()=>covered?contact:undefined,
    local:p=>({...frame.local(p.x,p.z),feetHeightM:p.y}),
    nativeSurfacePoint:stitched?(_x,z)=>z<=0?{heightM:25,slope:0,walkable:true}:undefined:undefined});
  return {...state,resetOpen:(r:CavePortalReadiness|undefined)=>{readiness=r;},blocked:(v:boolean)=>{block=v;},
    covered:(v:boolean)=>{covered=v;}};
}
test("ordinary movement crosses and returns without teleport; a stale display lock refuses entry",()=>{
  const m=example(),w=m.world;
  let p=beginInspection(0,-.11,Math.PI,w)!;
  m.resetOpen({...ready,displaySerial:15});
  for(let j=0;j<7;j++)p=stepInspection(p,keys(true),.032,w);
  assert.ok(p.feet.z<=0&&p.feet.z>-.03);
  assert.equal(m.currentSide(),"surface");
  m.resetOpen(ready);
  for(let j=0;j<27;j++)p=stepInspection(p,keys(true),.032,w);
  assert.ok(p.feet.z>2.6&&p.feet.y<24.6&&p.grounded);
  assert.equal(m.currentSide(),"underground");
  m.covered(false);
  const held=stepInspection(p,keys(true),.032,w);
  assert.deepEqual(held.feet,p.feet,"unavailable section stays halted, not up at the outdoor floor");
  m.covered(true);
  for(let j=0;j<35;j++)p=stepInspection(p,keys(false,true),.032,w);
  assert.ok(p.feet.z<-.7&&p.feet.y===25&&p.grounded);
  assert.equal(m.currentSide(),"surface");
});

test("a rejected diagonal never commits cave ownership before either fallback axis sweep succeeds",()=>{
  const m=example(),w=m.world;
  let p=beginInspection(0,-.003,Math.PI,w)!;
  m.blocked(true);
  p=stepInspection(p,keys(true,false,true),.007,w);
  assert.ok(p.feet.x<-.01&&p.feet.z<0,"straight slide was blocked; allowed lateral movement remains outdoors");
  assert.equal(m.currentSide(),"surface");
  m.blocked(false);
  p=stepInspection(p,keys(true),.008,w);
  assert.ok(p.feet.z>0);
  assert.equal(m.currentSide(),"underground");
});

test("native nine-sample outdoor footing alone could not reach the split lip; real movement with stitched samples crosses and returns",()=>{
  const m=example(true),w=m.world;
  let p=beginInspection(0,-.42,Math.PI,w)!;
  assert.ok(p);
  for(let j=0;j<29;j++)p=stepInspection(p,keys(true),.033,w);
  assert.ok(p.feet.z>2&&p.feet.y<24.65&&p.grounded,JSON.stringify({p,side:m.currentSide()}));
  assert.equal(m.currentSide(),"underground");
  for(let j=0;j<34;j++)p=stepInspection(p,keys(false,true),.033,w);
  assert.ok(p.feet.z<-.5&&p.feet.y===25);
  assert.equal(m.currentSide(),"surface");
});
