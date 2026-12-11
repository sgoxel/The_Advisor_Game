import assert from "node:assert/strict";
import test from "node:test";
import {nightStarAngle,nightStarVisibility,nightStarUv} from "../src/night-star-coordinates.ts";
test("star map stays dark by day and transitions without a switch",()=>{
 assert.deepEqual([nightStarVisibility(0),nightStarVisibility(.09),nightStarVisibility(.18),nightStarVisibility(1)],[1,.5,0,0]);
});
test("celestial texture turns once per game day without resetting its orientation",()=>{
 assert.equal(nightStarAngle(-43200),Math.PI);
 assert.equal(nightStarAngle(86400),nightStarAngle(0));
 assert.deepEqual(nightStarUv(0,1,0,0,0),[.5,.5]);
 assert.deepEqual(nightStarUv(0,1,0,0,21600),[.25,.5]);
 assert.deepEqual(nightStarUv(0,1,0,0,64800),[.75,.5]);
});
test("latitude and opposite horizons map to celestial coordinates without distortion from camera y",()=>{
 assert.equal(nightStarUv(0,0,-1,0,0)[1],0);
 assert.equal(nightStarUv(0,0,1,0,0)[1],1);
 assert.equal(nightStarUv(1,0,0,0,0)[0],.25);
 assert.equal(nightStarUv(-1,0,0,0,0)[0],.75);
});
