import test from "node:test";
import assert from "node:assert/strict";
import {planResidenceShell} from "../src/residence-shell.ts";
import type {ResidenceEntryPlan} from "../src/residence-entry-plan.ts";

const plan:ResidenceEntryPlan={portalKey:"unchanged-door",opening:{widthM:1.2,heightM:2.1},
 floor:{halfWidthM:3.78,depthM:9,material:"plank"},wallFinish:"timber",
 wallRuns:[[-3.78,0,-.6,0],[.6,0,3.78,0],[3.78,0,3.78,9],[3.78,9,-3.78,9],[-3.78,9,-3.78,0]]};
const overlap=(a:readonly number[],b:readonly number[])=>
  Math.max(0,Math.min(a[2],b[2])-Math.max(a[0],b[0]))*Math.max(0,Math.min(a[3],b[3])-Math.max(a[1],b[1]));

test("one, two and three storeys preserve the exterior door and cover only walkable slab outside stair openings",()=>{
 for(const levels of [1,2,3]){
   const shell=planResidenceShell(plan,levels,levels*2.8);
   assert.ok(shell);assert.equal(shell.portalKey,plan.portalKey);
   assert.deepEqual(shell.opening,plan.opening);
   assert.deepEqual(shell.walls,plan.wallRuns);
   assert.equal(shell.floors.length,levels);
   assert.equal(shell.stairs.length,levels-1);
   assert.ok(shell.clearHeightM>=1.95);
   for(const stair of shell.stairs){
     const source=shell.floors[stair.fromLevel],destination=shell.floors[stair.toLevel];
     assert.deepEqual(destination.stairOpening,stair.opening);
     assert.ok(stair.riseM<=.19 && stair.treadM>=.25);
     assert.ok(stair.startZM>=1 && plan.floor.depthM-stair.endZM>=1);
     assert.ok(destination.panels.every(panel=>overlap(panel,stair.opening)===0));
     assert.ok(Math.abs(stair.steps[0].yM-source.yM-stair.riseM)<1e-9);
     assert.ok(Math.abs(destination.yM-stair.steps.at(-1)!.yM-stair.riseM)<1e-9);
   }
   if(levels===3)assert.equal(overlap(shell.stairs[0].opening,shell.stairs[1].opening),0);
 }
 assert.equal(planResidenceShell({...plan,floor:{...plan.floor,depthM:3}},2,5.6),undefined);
});

test("draw mesh registers upward finished floors and treads, not walls or ceilings",async()=>{
 const {buildResidenceShellMesh}=await import("../src/residence-shell-mesh.ts");
 const shell=planResidenceShell(plan,2,5.6);
 assert.ok(shell);
 // Existing world orientation may invert Z relative to recipe coordinates.
 const mesh=buildResidenceShellMesh(shell,(x,z,y)=>({x,y,z:-z}));
 assert.ok(mesh);
 const {geometry,supports}=mesh;
 assert.equal(supports.length,5+shell.stairs[0].steps.length);
 assert.ok(geometry.indices.length/3<400);
 for(const [a,b] of supports){
   assert.equal(b-a,6);
   for(let i=a;i<b;i++)assert.equal(geometry.normals[geometry.indices[i]*3+1],1);
 }
 const underside=shell.ceiling.yM;
 const downNormals=geometry.positions.filter((v,i)=>i%3===1&&Math.abs(v-underside)<1e-6&&geometry.normals[i]<-.99);
 assert.ok(downNormals.length>=4,"reflected render has an inward-visible ceiling underside");
 const highest=Math.max(...geometry.positions.filter((_,i)=>i%3===1));
 assert.ok(Math.abs(highest-5.6)<1e-6);
});

test("floor support cannot snap through an overhead slab and follows the actual stair on ascent and descent",async()=>{
 const {residenceFootSupport}=await import("../src/residence-foot-support.ts");
 const shell=planResidenceShell(plan,3,8.4);
 assert.ok(shell);
 assert.equal(residenceFootSupport(shell,0,1,{minYM:-.30,maxYM:.30}),0);
 assert.ok(Math.abs(residenceFootSupport(shell,0,1,{minYM:2.5,maxYM:3.1})!-2.8)<1e-8);
 assert.equal(residenceFootSupport(shell,0,1,{minYM:3.4,maxYM:3.8}),undefined);
 assert.equal(residenceFootSupport(shell,0,1,{minYM:5.7,maxYM:8.4}),undefined);
 for(const flight of shell.stairs){
   for(const order of [flight.steps,[...flight.steps].reverse()]){
     let feetY=order===flight.steps?shell.floors[flight.fromLevel].yM:shell.floors[flight.toLevel].yM;
     for(const step of order){
       const [x1,z1,x2,z2]=step.tread;
       const next=residenceFootSupport(shell,(x1+x2)/2,(z1+z2)/2,{minYM:feetY-.30,maxYM:feetY+.30});
       assert.equal(next,step.yM);
       feetY=next;
     }
   }
 }
});
