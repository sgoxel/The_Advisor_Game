import assert from "node:assert/strict";
import test from "node:test";
import { GAZELLE_CONTACT_TEXTURE_SIZE, gazelleContactMask } from "../src/gazelle-contact.ts";
test("shared contact mask fades smoothly and leaves the outer edge transparent",()=>{
  const size=GAZELLE_CONTACT_TEXTURE_SIZE, mask=gazelleContactMask();
  const alpha=(x:number,y:number)=>mask[(x+y*size)*4+3];
  assert.equal(mask.byteLength,4096);
  assert.ok(alpha(15,15)>=250);
  assert.equal(alpha(0,0),0);
  assert.equal(alpha(0,15),1);
  for(let i=0;i<16;i++) {
    assert.equal(alpha(i,15),alpha(31-i,16));
    if(i) assert.ok(alpha(i,15)>=alpha(i-1,15));
  }
  assert.deepEqual(mask,gazelleContactMask());
});


test("contact cue requires verified near-level ground throughout the route",async()=>{
  const {gazelleCanUseContact}=await import("../src/gazelle-herd.ts");
  const member={code:"controlled",position:{lon:0,lat:0,elevation:0},yaw:0};
  assert.equal(gazelleCanUseContact(member),false);
  assert.equal(gazelleCanUseContact({...member,groundGrade:.015}),true);
  assert.equal(gazelleCanUseContact({...member,groundGrade:.021}),false);
  assert.equal(gazelleCanUseContact({...member,groundGrade:0,forageWalk:{east:1,north:0,yaw:90,heights:[0,.03],maxGrade:.03}}),false);
});
