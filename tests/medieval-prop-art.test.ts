import {test} from "node:test";
import assert from "node:assert/strict";
import {makeMedievalPropGeometry,type MedievalPropKind} from "../src/medieval-prop-art.ts";
import {planPropScaleFixture} from "../src/prop-scale-fixture.ts";
import {planMillwellPhysicsProps} from "../src/prop-physics-pilot.ts";
import {PROP_PHYSICS_PROFILES as profiles} from "../src/prop-physics-profile.ts";
import {MILLWELL_PILOT_ID as home,MILLWELL_PILOT_SEED as seed,type ResidenceLivedInPlan} from "../src/residence-lived-in-plan.ts";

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

test("both braced crate mappings sit on the physical support plane without extra triangles",()=>{
 for(const [kind,variant] of [["crate",0],["loadedCrate",1]] as const){
  const g=makeMedievalPropGeometry(kind,variant);
  const ys=g.positions.filter((_,i)=>i%3===1);
  assert.ok(Math.abs(Math.min(...ys)+.5)<1e-10);
  assert.ok(Math.abs(Math.max(...ys)-.4905)<1e-10);
  assert.equal(g.positions.length/9,336);
  assert.ok(g.positions.every(v=>Number.isFinite(v)&&Math.abs(v)<=.500001));
  assert.ok(g.uvs.every((v,i)=>v>0&&v<(i%2===0?.333:1)));
  assert.ok(g.normals.every(Number.isFinite));
  let area=0;
  for(let i=0;i<g.positions.length;i+=9){
   const [ax,ay,az,bx,by,bz,cx,cy,cz]=g.positions.slice(i,i+9);
   if([ay,by,cy].every(y=>Math.abs(y+.5)<1e-10)){
    area+=Math.abs((bx-ax)*(cz-az)-(bz-az)*(cx-ax))/2;
   }
  }
  assert.ok(Math.abs(area-.1692)<1e-10,"two sills provide the exact contact area");
 }
});

test("ordinary Millwell crate profile translates its normalized feet exactly to the room floor",()=>{
 const room:ResidenceLivedInPlan={halfWidthM:2.78,nearM:0,farM:2.926,
  material:"masonry-and-timber",condition:"maintained",
  table:[-2.42,2.076,-1.27,2.696,.76],stool:[-2.06,1.456,-1.61,1.906,.46]};
 const crate=planMillwellPhysicsProps(seed,home,room).find(p=>p.slot==="light-crate");
 assert.ok(crate&&crate.profile==="crate");
 const ys=makeMedievalPropGeometry("crate",0).positions.filter((_,i)=>i%3===1);
 const [width,height,depth]=profiles[crate.profile].sizeM;
 assert.ok(Math.abs(crate.centreM[1]+height*Math.min(...ys))<1e-10);
 assert.ok(Math.abs(crate.centreM[0])-width/2>=.80);
 assert.ok(crate.centreM[2]-depth/2>=room.nearM+.12);
});
