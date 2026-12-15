import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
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

test("the FPS GLSL backdrop declares each PlayCanvas uniform separately",()=>{
 const scene=readFileSync(new URL("../src/night-star-scene.ts",import.meta.url),"utf8");
 const fragment=scene.match(/const fs=`([\s\S]*?)`;/)?.[1];
 assert.ok(fragment,"expected the GLSL fragment shader");
 const declarations=[...fragment.matchAll(/^uniform\s+([^;]+);/gm)].map(m=>m[1]);
 assert.ok(declarations.length>0);
 assert.ok(declarations.every(d=>!d.includes(",")),"PlayCanvas cannot extract a grouped GLSL uniform declaration");
 for(const name of ["starForward","starRight","starUp","starBase"])
  assert.ok(declarations.includes("vec3 "+name),name);
});
