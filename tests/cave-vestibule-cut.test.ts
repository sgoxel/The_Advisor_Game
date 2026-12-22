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
import {SUNKEN_STAIR_APERTURE_DEPTH_M} from "../src/sunken-stair-approach.ts";
import {sunkenStairFloor} from "../src/sunken-stair-plan.ts";
test("the bounded Sunken Stair cut clears the sightline until its ceiling is below the courtyard",()=>{
 const turf=({x,inward}:{x:number;inward:number})=>({x,inward,y:0});
 const falseHorizon=[turf({x:-.7,inward:7.13}),turf({x:.7,inward:7.13}),turf({x:0,inward:7.29})] as const;
 const outside=[turf({x:-.7,inward:7.4}),turf({x:.7,inward:7.4}),turf({x:0,inward:7.48})] as const;
 const shaft={halfWidth:1.55,depth:SUNKEN_STAIR_APERTURE_DEPTH_M,clearance:2.45};
 assert.equal(cutCaveVestibule(falseHorizon,shaft),undefined,"ordinary cave cannot enlarge its cut");
 assert.deepEqual(cutCaveVestibule(falseHorizon,{...shaft,profile:"sunken-stair"}),[]);
 assert.equal(cutCaveVestibule(outside,{...shaft,profile:"sunken-stair"}),undefined,"courtyard beyond the shaft is preserved");
 assert.ok(sunkenStairFloor(SUNKEN_STAIR_APERTURE_DEPTH_M)!+2.45<-.1);
});
