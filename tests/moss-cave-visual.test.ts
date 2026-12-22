import test from "node:test";
import assert from "node:assert/strict";
import {buildSunkenStairShell,planSunkenStairInterior} from "../src/sunken-stair-plan.ts";
import {SUNKEN_STAIR_VERSION} from "../src/sunken-stair-approach.ts";

import {MOSS_TORCH,mossTorchDecoration,mossTorchEnergy,mossNaturalRibs} from "../src/moss-cave-visual.ts";

const moss="ADVISOR-0126-ALDERWICK/WILDERNESS/830/31/2";
test("Moss visual pilot changes only deep upper rock geometry, with identical floor triangles and triangle count",()=>{
  const plan=planSunkenStairInterior("ADVISOR-0126-ALDERWICK",{interiorId:moss,
    ownerKey:"fixture",recipeVersion:SUNKEN_STAIR_VERSION});
  assert.ok(plan);
  const all=plan.rooms.map(r=>r.id);
  const actual=buildSunkenStairShell(plan,all);
  const control=buildSunkenStairShell({...plan,interiorId:moss+"-visual-control"},all);
  assert.ok(actual&&control);
  assert.deepEqual(actual.geometry.indices,control.geometry.indices);
  assert.deepEqual(actual.supports,control.supports);
  assert.deepEqual(actual.stepRisers,control.stepRisers);
  const rendered=actual.geometry.positions,original=control.geometry.positions;
  const supportVertices=new Set<number>();
  for(const [start,end] of actual.supports)
    for(let k=start;k<end;k++) supportVertices.add(actual.geometry.indices[k]);
  let changed=0,crownCorners=0,roundedShoulders=0;
  for(let i=0;i<rendered.length;i+=3){
    const horizontal=Math.hypot(rendered[i]-original[i],rendered[i+2]-original[i+2]);
    if(original[i+2]<=14||supportVertices.has(i/3))assert.equal(horizontal,0);
    if(horizontal){++crownCorners;assert.ok(horizontal<=.39001);}
    const delta=rendered[i+1]-original[i+1];
    if(original[i+2]<=12||supportVertices.has(i/3))assert.equal(delta,0);
    if(delta<-.24)++roundedShoulders;
    if(delta){++changed;assert.ok(delta<0&&delta>=-1.80001);}
  }
  const hall=plan.rooms.find(r=>r.role==="hall");assert.ok(hall);
  const [a,b]=hall.point,R=hall.radiusM;
  assert.equal(mossNaturalRibs(a,b,a,b,R),0);
  assert.ok(mossNaturalRibs(a-R*.47,b-R*.46,a,b,R)>.80);
  assert.ok(mossNaturalRibs(a+R*.42,b+R*.52,a,b,R)>.60);
  assert.ok(changed>50);assert.ok(crownCorners>20);assert.ok(roundedShoulders>20);
  assert.notDeepEqual(actual.geometry.colors,control.geometry.colors);
  assert.deepEqual(buildSunkenStairShell(plan,all)?.geometry,actual.geometry);
});


test("Moss landing torch uses an existing wall edge, leaves the walkable mesh intact, and fades before the entrance",()=>{
  const plan=planSunkenStairInterior("ADVISOR-0126-ALDERWICK",{interiorId:moss,
    ownerKey:"fixture",recipeVersion:SUNKEN_STAIR_VERSION});
  assert.ok(plan);
  const onlyFirst=plan.rooms.slice(0,2).map(r=>r.id),shell=buildSunkenStairShell(plan,onlyFirst);
  assert.ok(shell);
  const {x,z,aboveFloor}=MOSS_TORCH;
  const inside=shell.ground(x,z,moss);
  assert.ok(inside);
  assert.equal(shell.ground(1.51,z,moss),undefined,"the bracket abuts the authored right shaft wall");
  const h=inside.heightM+aboveFloor,lit=shell.geometry,decorated=mossTorchDecoration(lit,h);
  assert.deepEqual(decorated.indices.slice(0,lit.indices.length),lit.indices);
  assert.deepEqual(decorated.positions.slice(0,lit.positions.length),lit.positions);
  assert.equal((decorated.indices.length-lit.indices.length)/3,30);
  const alphas=(bytes:Uint8Array)=>Array.from(bytes.filter((_,i)=>i%4===3));
  assert.ok(alphas(lit.colors).some(a=>a>150));
  assert.ok(alphas(lit.colors).every(a=>a>=128));
  assert.deepEqual([...new Set(alphas(decorated.colors.slice(lit.colors.length)))].sort((a,b)=>a-b),[0,64]);
  assert.ok(mossTorchEnergy(0,h-1,z,0,1,0,h)>.2);
  assert.equal(mossTorchEnergy(0,h,2.4,0,0,1,h),0);
  assert.equal(mossTorchEnergy(0,h,13,0,0,-1,h),0);
});
