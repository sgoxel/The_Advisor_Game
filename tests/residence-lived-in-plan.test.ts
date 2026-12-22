import assert from "node:assert/strict";
import test from "node:test";
import {residenceInteriorSource} from "../src/residence-interior-source.ts";
import {buildResidenceEntryPlan} from "../src/residence-entry-plan.ts";
import {planResidenceShell} from "../src/residence-shell.ts";
import {buildResidenceShellMesh} from "../src/residence-shell-mesh.ts";
import {MILLWELL_PILOT_ID,MILLWELL_PILOT_SEED,planMillwellLivedIn,residenceCondition} from "../src/residence-lived-in-plan.ts";

const measured={kind:"residence",code:MILLWELL_PILOT_ID,
  x:-30818.430299504722,z:14953.6824095376,y:22.172753280550335,
  yawRad:-1.9883954415055953,widthM:6,depthM:9,house:{wallHeightM:3,storeys:1,roomCount:3},
  entranceX:-30818.717943948617,entranceZ:14953.562893101353};
test("measured Millwell case places a separated table and stool off the entrance and window route",()=>{
  const source=residenceInteriorSource(measured,8);
  assert.ok(source?.hasWindowOpenings);
  const plan=buildResidenceEntryPlan(MILLWELL_PILOT_SEED,source);
  assert.ok(plan);
  const shell=planResidenceShell(plan,1,3,{homeId:source.interiorId,roomCount:3});
  assert.ok(shell?.roomPlan);
  const actual=planMillwellLivedIn(MILLWELL_PILOT_SEED,source,plan,shell.roomPlan);
  assert.ok(actual);
  assert.deepEqual(planMillwellLivedIn(MILLWELL_PILOT_SEED,structuredClone(source),plan,shell.roomPlan),actual);
  assert.equal(actual.material,"masonry-and-timber");
  assert.equal(actual.condition,residenceCondition(source.interiorId));
  for(const [x,z,X,Z,y] of [actual.table,actual.stool]){
    assert.ok(x<X&&z<Z&&x>-actual.halfWidthM+.3&&X<-.91&&z>=.65&&Z<actual.farM-.2&&y<1);
  }
  assert.ok(actual.stool[3]<actual.table[1]);
  assert.equal(planMillwellLivedIn("ADVISOR-0126-ALDERWICK",source,plan,shell.roomPlan),undefined);
  assert.equal(planMillwellLivedIn(MILLWELL_PILOT_SEED,{...source,interiorId:source.interiorId+"-other"},plan,shell.roomPlan),undefined);
  assert.equal(planMillwellLivedIn(MILLWELL_PILOT_SEED,source,{...plan,floor:{...plan.floor,halfWidthM:1.8}}),undefined);
  const project=(x:number,z:number,y:number)=>({x,y,z});
  const plain=buildResidenceShellMesh(shell,project,.035,true);
  const lived=buildResidenceShellMesh(shell,project,.035,true,actual);
  assert.ok(plain&&lived);
  assert.deepEqual(lived.geometry.indices.slice(0,plain.geometry.indices.length),plain.geometry.indices);
  assert.deepEqual(lived.geometry.positions.slice(0,plain.geometry.positions.length),plain.geometry.positions);
  assert.deepEqual(lived.roomLeaves,plain.roomLeaves);
  assert.deepEqual(lived.supports,plain.supports);
  const start=plain.geometry.indices.length;
  assert.equal(new Set(lived.geometry.indices.slice(start,start+120*3)).size,240);
  assert.ok(lived.geometry.indices.length>start+120*3 && lived.geometry.indices.length-start < 225*3);
});
