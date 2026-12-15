import assert from "node:assert/strict";
import test from "node:test";
import {roadNormalDirectWeight, rockNormalDirectWeight, surfaceDetailChunks} from "../src/surface-detail.ts";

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
test("walkable rock uses existing grain under real FPS light; map and cliffs keep their original path", ()=>{
  assert.equal(rockNormalDirectWeight(false,.9),-1);
  assert.equal(rockNormalDirectWeight(true,0),0);
  assert.equal(rockNormalDirectWeight(true,NaN),0);
  assert.ok(rockNormalDirectWeight(true,.055)>0 && rockNormalDirectWeight(true,.055)<1);
  assert.equal(rockNormalDirectWeight(true,.22),1);
  assert.equal(rockNormalDirectWeight(true,.9),1);
  const terrain = surfaceDetailChunks("terrain"), lit = surfaceDetailChunks("lit");
  for (const s of [terrain.glslMainStart,terrain.wgslMainStart]){
    assert.match(s,/sdKind == 3\.0 && (uniform\.)?sdRockDirectWeight >= 0\.0/);
    assert.match(s,/smoothstep\(0\.70, 0\.90, sdNy\)/);
    assert.match(s,/if \(sdGroundRock > 0\.0\)/);
  }
  assert.doesNotMatch(lit.glslMainStart,/sdGroundRock/);
  assert.doesNotMatch(lit.wgslMainStart,/sdGroundRock/);
});
