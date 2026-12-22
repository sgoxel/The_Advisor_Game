import {test} from "node:test";
import assert from "node:assert/strict";
import {makeMedievalPropGeometry,type MedievalPropKind} from "../src/medieval-prop-art.ts";
import {planPropScaleFixture} from "../src/prop-scale-fixture.ts";

test("every field recipe uses finite lit and UV-mapped medieval geometry",()=>{
 const rows=planPropScaleFixture("advisor-field-v1");
 const groups=new Map(rows.map(row=>[row.profile+"/"+row.variant,row]));
 assert.ok(groups.size>=12&&groups.size<=16);
 let allTriangles=0;
 for(const [id,row] of groups){
  const g=makeMedievalPropGeometry(row.profile,row.variant),v=g.positions.length/3;
  assert.ok(v/3>=120&&v/3<=350,id);
  assert.ok(g.positions.every(x=>Math.abs(x)<=.500001),id);
  assert.ok(g.normals.every(Number.isFinite),id);
  assert.equal(g.normals.length,v*3,id);assert.equal(g.uvs.length,v*2,id);assert.equal(g.colors.length,v*4,id);
  assert.ok(g.uvs.every(x=>x>0&&x<1),id);
  for(let i=0;i<g.normals.length;i+=3)assert.ok(Math.hypot(...g.normals.slice(i,i+3))>.99,id);
  allTriangles+=v/3*rows.filter(q=>q.profile===row.profile&&q.variant===row.variant).length;
 }
 assert.ok(allTriangles<=320*350);
});

test("furniture and vessels differ by series, not only material color",()=>{
 const kinds:MedievalPropKind[]=["crate","barrel","vase","bowl","plate","table"];
 for(const k of kinds)assert.notDeepEqual(makeMedievalPropGeometry(k,0).positions,makeMedievalPropGeometry(k,1).positions,k);
 assert.notDeepEqual(makeMedievalPropGeometry("chair").positions,makeMedievalPropGeometry("stool").positions);
});
