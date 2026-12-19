import assert from "node:assert/strict";
import test from "node:test";
import {DEFAULT_GRAPHICS, fixedGraphicsRatio, readGraphicsPreferences,
  storeGraphicsPreferences, validGraphicsPreferences} from "../src/graphics-preferences.ts";

test("new, corrupt, and unavailable browser preferences use 1,000 m and Auto",()=>{
  assert.deepEqual(readGraphicsPreferences(()=>null),DEFAULT_GRAPHICS);
  assert.deepEqual(readGraphicsPreferences(()=>"{"),DEFAULT_GRAPHICS);
  assert.deepEqual(readGraphicsPreferences(()=>{throw Error("denied");}), DEFAULT_GRAPHICS);
  assert.deepEqual(validGraphicsPreferences({distanceM:181,quality:'low'}),{distanceM:1000,quality:'low'});
  assert.deepEqual(validGraphicsPreferences({distanceM:90,quality:'unknown'}),{distanceM:90,quality:'auto'});
  assert.deepEqual(validGraphicsPreferences({distanceM:180,quality:'high'}),{distanceM:180,quality:'high'});
  assert.deepEqual(validGraphicsPreferences({distanceM:2001,quality:'auto'}),DEFAULT_GRAPHICS);
});

test("retired saved 500 m migrates to 1000 m but retains quality; other valid settings survive",()=>{
  assert.deepEqual(readGraphicsPreferences(()=>JSON.stringify({distanceM:500,quality:"high"})),{distanceM:1000,quality:"high"});
  for(const distanceM of [60,90,120,150,180,250,750,1000,1500,2000]){
    assert.deepEqual(readGraphicsPreferences(()=>JSON.stringify({distanceM,quality:"low"})),{distanceM,quality:"low"});
  }
});

test("quality and distance save independently, and reset restores the shared defaults",()=>{
  let stored: string|null=null;
  const write=(v:string)=>{stored=v;};
  assert(storeGraphicsPreferences(write,{distanceM:2000,quality:'medium'}));
  assert.deepEqual(readGraphicsPreferences(()=>stored),{distanceM:2000,quality:'medium'});
  assert(!storeGraphicsPreferences(()=>{throw Error("quota");},DEFAULT_GRAPHICS));
  assert(storeGraphicsPreferences(write,DEFAULT_GRAPHICS));
  assert.deepEqual(readGraphicsPreferences(()=>stored),DEFAULT_GRAPHICS);
});

test("fixed tiers change real buffer ratio, while Auto leaves the adaptive path in charge",()=>{
  assert.equal(fixedGraphicsRatio("auto",2),undefined);
  for(const dpr of [1,2,3]){
    assert.equal(fixedGraphicsRatio("low",dpr),dpr/2);
    assert.equal(fixedGraphicsRatio("medium",dpr),3*dpr/4);
    assert.equal(fixedGraphicsRatio("high",dpr),dpr);
  }
});
