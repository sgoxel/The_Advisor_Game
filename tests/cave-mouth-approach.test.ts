import test from "node:test";
import assert from "node:assert/strict";
import {caveSurfaceApproach,type CaveMouthFootprint,type CaveMouthApproachSample} from "../src/cave-mouth-approach.ts";
import {selectInteriorPrewarm,InteriorPrewarmResidency} from "../src/interior-prewarm.ts";

const mouth:CaveMouthFootprint={kind:"installed-surface-mouth",interiorId:"KERRAN/CLIFF/14/ENTRANCE",
  outsideSurfaceKey:"dry canonical mouth ledge",widthM:3.3,approachDepthM:2,thresholdHeightM:8};
const at=(up:Partial<CaveMouthApproachSample>={}):CaveMouthApproachSample=>({
  acrossM:0,inwardM:-5,feetHeightM:8,grounded:true,surfaceKey:mouth.outsideSurfaceKey,...up,
});

test("exact cave mouth footprint respects the existing strict five-metre gate",()=>{
  const start=(camera:CaveMouthApproachSample)=>{
    const c=caveSurfaceApproach(mouth,camera);
    return c&&selectInteriorPrewarm("ground-fps",false,[{...c,preparation:"missing"}]);
  };
  assert.equal(start(at({inwardM:-6.99}))?.interiorId,mouth.interiorId);
  assert.equal(start(at({inwardM:-7})),undefined);
  assert.equal(start(at({inwardM:-7.01})),undefined);
  assert.equal(start(at({acrossM:21,inwardM:-1})),undefined);
});

test("same horizontal point over the cave or from inside is not dry active mouth support",()=>{
  assert.equal(caveSurfaceApproach(mouth,at({surfaceKey:"hilltop",feetHeightM:11})),undefined);
  assert.equal(caveSurfaceApproach(mouth,at({feetHeightM:11})),undefined);
  assert.equal(caveSurfaceApproach(mouth,at({surfaceKey:"underground/section/0"})),undefined);
  assert.equal(caveSurfaceApproach(mouth,at({inwardM:.1})),undefined);
  assert.equal(caveSurfaceApproach(mouth,at({grounded:false})),undefined);
});

test("cave requests can use the same single existing residency, no independent slot",async()=>{
  const pool=new InteriorPrewarmResidency<string>();
  pool.setCampaign("KERRAN");
  const candidate=caveSurfaceApproach(mouth,at());assert.ok(candidate);
  let builds=0;
  const pending=pool.request("ground-fps",[candidate],()=>true,identity=>{builds++;return identity.interiorId;});
  assert.ok(pending);
  assert.equal(pool.request("ground-fps",[candidate],()=>true,()=>{builds++;return "unexpected"}),undefined);
  await pending;
  assert.equal(pool.readyPlan(candidate.interiorId,candidate.recipeVersion),mouth.interiorId);
  assert.equal(builds,1);
});
