import assert from "node:assert/strict";
import test from "node:test";
import { Quat, Vec3 } from "playcanvas";
import { globeStarCameraRotation } from "../src/globe-stars.ts";

const directions=[new Vec3(0,0,-1),new Vec3(.5,.3,-1).normalize(),new Vec3(-.42,.27,-1).normalize()];
function close(a:Vec3,b:Vec3) { assert.ok(a.distance(b)<1e-6,`${a} != ${b}`); }
test("three star directions follow the exact globe delta through successive poses and reset",()=>{
 const camera=new Quat().setFromEulerAngles(-60,0,0);
 const initial=new Quat().setFromEulerAngles(-88,15,2);
 const transform=globeStarCameraRotation(initial,camera);
 const samples=directions.map(d=>transform.transformVector(d));
 for(const deg of [13,21,25,25,0]){
  const gesture=new Quat().setFromAxisAngle(new Vec3(.6,.8,0),deg);
  const globe=gesture.clone().mul(initial);
  const starBasis=globeStarCameraRotation(globe,camera);
  directions.forEach((d,i)=>{
   close(globe.transformVector(starBasis.transformVector(d)),camera.transformVector(d));
   if(deg===0)close(starBasis.transformVector(d),samples[i]);
  });
 }
});
test("a shared rendered rotation preserves camera-relative sky coordinates",()=>{
 const globe=new Quat().setFromEulerAngles(-48,16,-2);
 const camera=new Quat().setFromEulerAngles(-60,10,7);
 const rotation=new Quat().setFromAxisAngle(Vec3.UP,77);
 const before=globeStarCameraRotation(globe,camera);
 const after=globeStarCameraRotation(rotation.clone().mul(globe),rotation.clone().mul(camera));
 for(const d of directions)close(before.transformVector(d),after.transformVector(d));
});
