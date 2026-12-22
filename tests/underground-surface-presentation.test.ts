import test from "node:test";
import assert from "node:assert/strict";
import {planCaveInterior} from "../src/cave-room-plan.ts";
import {planMineInterior} from "../src/mine-route-plan.ts";
import {planSunkenStairInterior} from "../src/sunken-stair-plan.ts";
import {SUNKEN_STAIR_VERSION} from "../src/sunken-stair-approach.ts";
import {undergroundEntranceEnd,pauseSurfacePresentation} from "../src/underground-surface-presentation.ts";
const seed="ADVISOR-0126-ALDERWICK";
const site={interiorId:seed+"/proof",outsideSurfaceKey:"fixed",kind:"installed-surface-mouth" as const,widthM:3.3,approachDepthM:2,thresholdHeightM:0};
test("physical underground alone cannot pause the mouth or entry room of any authored recipe",()=>{
 for(const [name,plan] of [
  ["cave",planCaveInterior(seed,site)!],
  ["mine",planMineInterior(seed,site)!.shell],
  ["stair",planSunkenStairInterior(seed,{interiorId:site.interiorId,ownerKey:"proof",recipeVersion:SUNKEN_STAIR_VERSION})!]
 ] as const){
  const end=undergroundEntranceEnd(plan)!;
  assert.ok(end>4 && end<10,name);
  for(const z of [0, .85, end-.03,end])assert.equal(pauseSurfacePresentation(true,z,end,false),false,name);
  assert.equal(pauseSurfacePresentation(true,end+.7,end,false),true,name);
  assert.equal(pauseSurfacePresentation(true,end+.3,end,true),true,name);
  assert.equal(pauseSurfacePresentation(true,end+.1,end,true),false,name);
  assert.equal(pauseSurfacePresentation(false,end+45,end,true),false,name);
 }
});
test("unavailable or untrusted bounds leave the surface running",()=>{
 const plan=planCaveInterior(seed,site)!;
 assert.equal(undergroundEntranceEnd({...plan,links:[]}),undefined);
 assert.equal(pauseSurfacePresentation(true,55,undefined,true),false);
 assert.equal(pauseSurfacePresentation(true,NaN,7,true),false);
});
