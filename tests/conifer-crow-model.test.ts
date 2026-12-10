import assert from "node:assert/strict";
import {test} from "node:test";
import {coniferCrowModel} from "../src/conifer-crow-model.ts";
test("original crow poses keep geometry inside the browser-certified body and feet envelope",()=>{
 for(const close of [false,true])for(const pose of ["stand","up","glide","down","brake"] as const){
  const m=coniferCrowModel(pose,close);
  assert.deepEqual(m,coniferCrowModel(pose,close));
  assert.ok(m.triangles>100&&m.triangles<430,m.triangles.toString());
  assert.equal(m.colors.length*3,m.positions.length*4);
  let lowest=Infinity,highest=-Infinity,span=0;
  for(let i=0;i<m.positions.length;i+=3){
   const [x,y,z]=m.positions.subarray(i,i+3);
   assert.ok(y>=0&&y<.65&&Math.abs(x)<.70&&Math.abs(z)<.70,[pose,x,y,z].join(","));
   if(y<.08)assert.ok(Math.hypot(x,z)<=.065,[pose,x,y,z].join(","));
   lowest=Math.min(lowest,y);highest=Math.max(highest,y);span=Math.max(span,Math.abs(x)*2);
  }
  if(pose==="stand")assert.equal(lowest,0);
  if(pose==="glide")assert.ok(span>1.0);
  console.log(JSON.stringify({pose,close,count:m.triangles,span,lowest,highest}));
 }
});
