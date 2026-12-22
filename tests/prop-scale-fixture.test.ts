import { test } from "node:test";
import assert from "node:assert/strict";
import { indexPropScaleFixture, planPropScaleFixture, PROP_SCALE_PROFILES } from "../src/prop-scale-fixture.ts";
import { PROP_PHYSICS_PROFILES } from "../src/prop-physics-profile.ts";

test("scale fixture repeats all 320 stable IDs and positions and has eight profile families plus a physical stool",()=>{
 const a=planPropScaleFixture("A");
 assert.equal(a.length,320);
 assert.equal(new Set(a.map(p=>p.id)).size,320);
 assert.deepEqual(a,planPropScaleFixture("A"));
 assert.notDeepEqual(a[0],planPropScaleFixture("B")[0]);
 for(const key of PROP_SCALE_PROFILES)assert.equal(a.filter(p=>p.profile===key||key==="chair"&&p.profile==="stool").length,40);
 assert.ok(a.some(p=>p.profile==="chair")&&a.some(p=>p.profile==="stool"));
 for(const p of a)assert.equal(p.centreM[1],PROP_PHYSICS_PROFILES[p.profile].sizeM[1]/2);
 for(let n=0;n<a.length;n++)for(let m=0;m<n;m++){
  const [x,,z]=a[n].centreM,[u,,v]=a[m].centreM;
  assert.ok(Math.hypot(x-u,z-v)>.9);
 }
});

test("local capped queries match exhaustive ranking including aisle edges and promoted IDs",()=>{
 const rows=planPropScaleFixture("A"),grid=indexPropScaleFixture(rows);
 const excluded=new Set(rows.slice(0,25).map(p=>p.id));
 for(const [x,z,r,k] of [[-10,0,3.250,6],[0,4.15,5,8],[1,18,8,32],[200,100,4,8]]){
  const d=(p:typeof rows[number])=>(p.centreM[0]-x)**2+(p.centreM[2]-z)**2;
  const expected=rows.filter(p=>d(p)<=r*r&&!excluded.has(p.id))
   .sort((a,b)=>d(a)-d(b)||(a.id<b.id?-1:a.id>b.id?1:0)).slice(0,k);
  assert.deepEqual(grid.nearby(x,z,r,k,excluded),expected);
 }
 assert.deepEqual(grid.nearby(NaN,0,3,4),[]);
 assert.deepEqual(grid.nearby(0,0,9,4),[]);
 assert.deepEqual(grid.nearby(0,0,3,33),[]);
});
