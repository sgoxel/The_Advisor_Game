import test from "node:test";
import assert from "node:assert/strict";
import {buildSunkenStairShell,planSunkenStairInterior} from "../src/sunken-stair-plan.ts";
import {SUNKEN_STAIR_VERSION} from "../src/sunken-stair-approach.ts";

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
  let changed=0;
  for(let i=0;i<rendered.length;i+=3){
    assert.equal(rendered[i],original[i]);assert.equal(rendered[i+2],original[i+2]);
    const delta=rendered[i+1]-original[i+1];
    if(original[i+2]<=12||supportVertices.has(i/3))assert.equal(delta,0);
    if(delta){++changed;assert.ok(delta<0&&delta>=-.18001);}
  }
  assert.ok(changed>50);
  assert.notDeepEqual(actual.geometry.colors,control.geometry.colors);
  assert.deepEqual(buildSunkenStairShell(plan,all)?.geometry,actual.geometry);
});
