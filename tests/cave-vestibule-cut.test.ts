import test from "node:test";
import assert from "node:assert/strict";
import {cutCaveVestibule,type PortalPoint} from "../src/cave-vestibule-cut.ts";
const hole={halfWidth:1.5,depth:3.2,clearance:2.45};
const tri=(y:number,z:number):[PortalPoint,PortalPoint,PortalPoint]=>[
 {x:-3,inward:z,y},{x:3,inward:z,y},{x:0,inward:z+4,y},
];
test("vestibule cut keeps original barycentric exterior and skips terrain already above the cave roof",()=>{
  const source=tri(.35,-.75),out=cutCaveVestibule(source,hole);
  assert.ok(out?.length);
  for(const polygon of out)for(const p of polygon){
    assert.ok(Math.abs(p.weights.reduce((a,b)=>a+b,0)-1)<1e-10);
    for(const axis of ["x","inward","y"] as const)
      assert.ok(Math.abs(p[axis]-p.weights.reduce((s,w,i)=>s+w*source[i][axis],0))<1e-9);
  }
  assert.ok(out.some(poly=>poly.every(p=>p.inward<=0)),"terrain outside the entry survives");
  assert.equal(cutCaveVestibule(tri(8,0),hole),undefined,"high rock remains untouched");
  assert.equal(cutCaveVestibule(tri(0,7),hole),undefined,"no unbounded landscape excavation");
});
test("one inside triangle is cut, touching outside and below-floor triangles remain",()=>{
  const local=(x:number,inward:number,y=.3)=>({x,inward,y});
  const inside=[local(-1,1),local(1,1),local(0,2)] as const;
  assert.deepEqual(cutCaveVestibule(inside,hole),[]);
  assert.equal(cutCaveVestibule([local(-1,-1),local(1,-1),local(0,0)],hole),undefined);
  assert.equal(cutCaveVestibule([local(-1,1,-3),local(1,1,-3),local(0,2,-3)],hole),undefined);
});
