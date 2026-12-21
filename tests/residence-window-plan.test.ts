import test from "node:test";
import assert from "node:assert/strict";
import {facadeWindows} from "../src/street-lighting.ts";
import {residenceWindowPlan,residenceWallBands} from "../src/residence-window-plan.ts";
test("authored exterior window locations and door exclusion own the openings of a 30 cm wall",()=>{
 const a=residenceWindowPlan(7.4,8.4,2.8,1,1.35,2.2);
 assert.ok(a);
 assert.equal(a.thickness,.30);
 const old=facadeWindows(7.4,8.4,2.8,1);
 for(const w of a.windows){
  const f=old[Number(w.id.split("/").at(-1))];
  const l=f.x*Math.cos(f.yaw)-f.z*Math.sin(f.yaw);
  assert.ok(Math.abs((w.right+w.left)*.5-l)<1e-8);
  assert.equal(w.bottom,f.y);assert.equal(w.top,f.y+f.height);
  if(w.side===0)assert.ok(w.left>1.35*.5||w.right< -1.35*.5);
 }
});
test("thick wall pieces cover everything except the exact door and glass openings",()=>{
 const wall={left:-4,right:4,bottom:0,top:3};
 const door={left:-.68,right:.68,bottom:0,top:2.2},pane={left:1,right:1.85,bottom:1,top:2};
 const segments=residenceWallBands(wall,[door,pane]);
 assert.ok(segments);
 const area=(r:typeof wall)=>(r.right-r.left)*(r.top-r.bottom);
 assert.ok(Math.abs(segments.reduce((n,r)=>n+area(r),0)+area(door)+area(pane)-area(wall))<1e-8);
 for(let x=-3.96;x<4;x+=.075)for(let y=.01;y<3;y+=.051){
   const inRect=(r:typeof wall)=>x>=r.left&&x<r.right&&y>=r.bottom&&y<r.top;
   assert.equal(segments.filter(inRect).length,inRect(door)||inRect(pane)?0:1);
 }
 assert.equal(residenceWallBands(wall,[door,{...pane,left:0}]),undefined);
});

