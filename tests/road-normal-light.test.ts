import assert from "node:assert/strict";
import test from "node:test";
import {roadNormalDirectWeight, surfaceDetailChunks} from "../src/surface-detail.ts";

test("close road normal contribution follows real directional energy", ()=>{
  assert.equal(roadNormalDirectWeight(true,0),0);
  assert.equal(roadNormalDirectWeight(true,.11),.5);
  assert.equal(roadNormalDirectWeight(true,.22),1);
  assert.equal(roadNormalDirectWeight(true,.90),1);
  assert.equal(roadNormalDirectWeight(false,0),1);
});
test("both renderers gate only the road micro-normal delta, not shape or albedo", ()=>{
  const road = surfaceDetailChunks("terrain"), lit = surfaceDetailChunks("lit");
  assert.match(road.glslMainStart,/sdKind == 4\.0 \? sdRoadDirectWeight : 1\.0/);
  assert.match(road.wgslMainStart,/select\(1\.0, uniform\.sdRoadDirectWeight, sdKind == 4\.0\)/);
  for(const s of [road.glslMainStart,road.wgslMainStart]){
    assert.ok(s.includes("sdFacetGain * (dot(sdN, sdL) - sdL.y)"));
    assert.ok(s.includes("(dot(sdNb, sdL) - dot(sdN, sdL)) * sdNormalLight"));
  }
  assert.doesNotMatch(lit.glslMainStart,/sdNormalLight/);
  assert.doesNotMatch(lit.wgslMainStart,/sdNormalLight/);
});
