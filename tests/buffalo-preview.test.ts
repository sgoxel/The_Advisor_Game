import assert from "node:assert/strict";
import {test} from "node:test";
import {buffaloModel} from "../src/buffalo-model.ts";
import {buffaloRenderPlacement} from "../src/buffalo-preview.ts";
import {sourceToLonLat} from "../src/planet.ts";
import {elevationToRenderY,LocalRenderFrame} from "../src/render-frame.ts";
test("buffalo silhouette is grounded with a wide horn span at both budgets",()=>{
  for(const [tier,budget] of [["hero",900],["close",450]] as const){
    const bounds=(pose:"upright"|"wallow")=>{
      const m=buffaloModel(tier,pose), feet=new Set<string>();
      let minX=Infinity,maxX=-Infinity,maxY=-Infinity;
      assert.ok(m.triangles>300&&m.triangles<=budget,`${tier} is ${m.triangles} tris`);
      for(let i=0;i<m.positions.length;i+=3){
        const [x,y,z]=m.positions.subarray(i,i+3);
        assert.ok(Number.isFinite(x+y+z)&&y>=0);
        minX=Math.min(minX,x);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);
        if(y===0)feet.add(`${Math.sign(x)}/${Math.sign(z)}`);
      }
      assert.equal(feet.size,4);
      assert.ok(maxX-minX>1.45);
      return maxY;
    };
    assert.ok(bounds("wallow")<bounds("upright")-.45);
  }
});
test("a wet buffalo root uses the bed elevation and leaves the visible waterline 0.40 m higher",()=>{
  const lonlat=sourceToLonLat(10,20),frame=new LocalRenderFrame(10,20),
    dry=buffaloRenderPlacement(frame,{code:"controlled",position:{...lonlat,elevation:12},depthM:0,yaw:0,action:"graze"}),
    wet=buffaloRenderPlacement(frame,{code:"controlled",position:{...lonlat,elevation:11.6},depthM:.4,yaw:0,action:"wallow"});
  assert.equal(dry.water,null);
  assert.ok(wet.water);
  assert.ok(Math.abs(dry.root.y-wet.root.y-elevationToRenderY(.4))<1e-9);
  assert.ok(Math.abs(wet.water.y-wet.root.y-elevationToRenderY(.4))<1e-9);
});
