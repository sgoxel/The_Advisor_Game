import test from "node:test";
import assert from "node:assert/strict";
import {selectCaveThresholdSide,type CavePortalReadiness} from "../src/cave-threshold-handoff.ts";
import type {CaveMouthFootprint} from "../src/cave-mouth-approach.ts";
const mouth:CaveMouthFootprint={kind:"installed-surface-mouth",interiorId:"Cliff/36/ENTRANCE",
 outsideSurfaceKey:"dry mouth ledge",widthM:3.3,approachDepthM:2,thresholdHeightM:25};
const ready:CavePortalReadiness={interiorId:mouth.interiorId,leafOpen:true,ownerSerial:19,
 displaySerial:19,collisionSerial:19,outsideSupportKey:mouth.outsideSurfaceKey,readyEntryAndExit:true};
const outside={acrossM:0,inwardM:-.15,feetHeightM:25},inside={acrossM:0,inwardM:.20,feetHeightM:24.96};
test("one open exact leaf changes support authority at the real swept mouth in both directions",()=>{
  assert.equal(selectCaveThresholdSide(mouth,ready,"surface",outside,inside,.24,.25),"underground");
  assert.equal(selectCaveThresholdSide(mouth,ready,"underground",inside,outside,.24,.25),"surface");
  assert.equal(selectCaveThresholdSide(mouth,ready,"surface",outside,{...outside,inwardM:-.20},.24,.25),"surface");
});
test("closed, stale, roof-overlapping or side-of-mouth requests do not cross",()=>{
  assert.equal(selectCaveThresholdSide(mouth,{...ready,leafOpen:false},"surface",outside,inside,.24,.25),undefined);
  assert.equal(selectCaveThresholdSide(mouth,{...ready,collisionSerial:18},"surface",outside,inside,.24,.25),undefined);
  assert.equal(selectCaveThresholdSide(mouth,{...ready,outsideSupportKey:"slope over the tunnel"},"surface",outside,inside,.24,.25),undefined);
  assert.equal(selectCaveThresholdSide(mouth,ready,"surface",{...outside,feetHeightM:28},{...inside,feetHeightM:28},.24,.25),undefined);
  assert.equal(selectCaveThresholdSide(mouth,ready,"surface",{...outside,acrossM:1.60},{...inside,acrossM:1.60},.24,.25),undefined);
});
