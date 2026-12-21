import test from "node:test";
import assert from "node:assert/strict";
import {buildCaveContact} from "../src/cave-shell-contact.ts";
import {planCaveInterior,nearbyCaveSections} from "../src/cave-room-plan.ts";
import {buildCaveShell} from "../src/cave-shell-mesh.ts";
import {caveWalkGround} from "../src/cave-walk-ground.ts";
import {selectCaveThresholdSide,type CavePortalReadiness} from "../src/cave-threshold-handoff.ts";
import type {CaveMouthFootprint} from "../src/cave-mouth-approach.ts";

const mouth:CaveMouthFootprint={kind:"installed-surface-mouth",interiorId:"Alderwick/Cliff/36/ENTRANCE",
  outsideSurfaceKey:"dry approach",widthM:3.3,approachDepthM:2,thresholdHeightM:25};
const plan=["CAVE-A","CAVE-B"].map(seed=>planCaveInterior(seed,mouth)!).find(p=>p.shape==="branched-hall")!;
const ready:CavePortalReadiness={interiorId:mouth.interiorId,leafOpen:true,ownerSerial:7,
  displaySerial:7,collisionSerial:7,outsideSupportKey:mouth.outsideSurfaceKey,readyEntryAndExit:true};
const frame={project:(x:number,z:number,y:number)=>({x,y:y+25,z}),local:(x:number,z:number)=>({acrossM:x,inwardM:z})};
const all=buildCaveContact(buildCaveShell(plan,plan.rooms.map(r=>r.id))!,frame)!;
const partial=buildCaveContact(buildCaveShell(plan,nearbyCaveSections(plan,plan.entranceId))!,frame)!;
const outside={acrossM:0,inwardM:-.15,feetHeightM:25},inside={acrossM:0,inwardM:.2,feetHeightM:24.964};
const roof={heightM:33,walkable:true,slope:.2} as const;

test("one X/Z has two floors: surface walker stays on the hill, accepted cave entry stays on the emitted cave floor",()=>{
  assert.ok(all);
  const side=selectCaveThresholdSide(mouth,ready,"surface",outside,inside,.26,.30);
  assert.equal(side,"underground");
  const x=0,z=2;
  assert.equal(caveWalkGround({side:"surface"},x,z,33.30,()=>roof,all),roof);
  const low=caveWalkGround({side,interiorId:mouth.interiorId},x,z,24.9,()=>roof,all);
  assert.ok(low&&Math.abs(low.heightM-24.64)<1e-6);
  assert.equal(selectCaveThresholdSide(mouth,ready,side,inside,outside,.26,.30),"surface");
});

test("missing cave section, stale portal identity or unreachable cave floor never asks for valid terrain above",()=>{
  const hall=plan.rooms.find(r=>r.role==="hall")!;
  assert.ok(hall&&partial);
  const [x,z]=hall.point,ground=()=>roof;
  const underground={side:"underground",interiorId:mouth.interiorId} as const;
  const forbidden=()=>assert.fail("underground ownership queried outdoor terrain");
  assert.equal(caveWalkGround({side:"surface"},x,z,33.3,ground,partial),roof);
  assert.ok(caveWalkGround(underground,x,z,25,forbidden,all));
  assert.equal(caveWalkGround(underground,x,z,25,forbidden,partial),undefined);
  assert.equal(caveWalkGround({...underground,interiorId:"different mouth"},x,z,25,forbidden,all),undefined);
  assert.equal(caveWalkGround(underground,x,z,-10,forbidden,all),undefined);
  assert.equal(caveWalkGround(underground,x,z,25,forbidden,undefined),undefined);
});
