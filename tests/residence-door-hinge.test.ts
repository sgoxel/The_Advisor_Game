import assert from "node:assert/strict";
import {test} from "node:test";
import {advanceRoomHinge,rotateRoomLeaf,startRoomHinge} from "../src/residence-door-hinge.ts";
const absent={across:-3,depth:-1,dx:0,dz:0,radius:.26};
test("the leaf stays resident, rotates about the hinge and opens away from either side",()=>{
 for(const sign of [-1,1]){
  let h=startRoomHinge(-sign,0);
  h=advanceRoomHinge(h,1/60,absent,1);
  assert(h.angle*sign>0&&h.angle*sign<86);
  for(let i=0;i<24;i++)h=advanceRoomHinge(h,1/60,absent,1);
  assert.equal(h.angle,86*sign);
  assert.deepEqual(rotateRoomLeaf({x:2,z:3},{x:2,z:3},h.angle),{x:2,z:3});
  const p=rotateRoomLeaf({x:3,z:3},{x:2,z:3},h.angle);
  assert(Math.abs(Math.hypot(p.x-2,p.z-3)-1)<1e-10);
  assert(Math.sign(3-p.z)===sign);
 }
});
test("touch drives a free open hinge further, but no early, distant or reverse push",()=>{
 const t=86*Math.PI/180,c=Math.cos(t),s=Math.sin(t);
 const at={across:.65*c+.30*s,depth:.65*s-.30*c,dx:-s,dz:c,radius:.26};
 let h={angle:86,target:86};
 assert.equal(advanceRoomHinge(h,.05,{...at,dx:s,dz:-c},1).angle,86);
 assert.equal(advanceRoomHinge(h,.05,{...at,across:3},1).angle,86);
 assert.equal(advanceRoomHinge({angle:0,target:0},.05,at,1).angle,0);
 h=advanceRoomHinge(h,.05,at,1);
 assert(h.angle>86&&h.angle<=105);
});
test("a capsule in the door sweep pauses the hinge instead of entering it",()=>{
 const h={angle:0,target:86};
 const p={across:.65,depth:.29,dx:0,dz:0,radius:.26};
 assert.equal(advanceRoomHinge(h,.04,p,1).angle,0);
});

test("conservative swept square can trigger a leaf push before its diagonal is blocked",()=>{
 const t=86*Math.PI/180,c=Math.cos(t),s=Math.sin(t);
 const p={across:.64*c+.391*s,depth:.64*s-.391*c,dx:-1,dz:0,radius:.26*Math.SQRT2};
 assert(advanceRoomHinge({angle:86,target:86},1/60,p,1).angle>86);
});
