import test from "node:test";
import assert from "node:assert/strict";
import {grassPreviewAngles} from "../src/grass-preview-angles.ts";
import {grassSectorOverlaps} from "../src/grass-sector-prototype.ts";
test("preview tuft direction is deterministic, irregular and bounded", () => {
 const directions=new Set<number>(),widths=new Set<number>();
 for(let variant=0;variant<4096;variant++){
  const [a,b]=grassPreviewAngles(variant), degrees=(b-a)*180/Math.PI;
  assert.deepEqual(grassPreviewAngles(variant),[a,b]);
  assert(a>=0&&a<Math.PI); assert(degrees>=55&&degrees<=115);
  directions.add(Math.floor(a*180/Math.PI/15));
  widths.add(Math.floor(degrees/10));
 }
 assert.equal(directions.size,12);
 assert.equal(widths.size,7);
});
test("120 degree source patch selection wraps and admits overlapping boundaries only",()=>{
 const hit=(a:number,h=0,rad=0)=>grassSectorOverlaps(Math.cos(a*Math.PI/180)*20,Math.sin(a*Math.PI/180)*20,Math.cos(h*Math.PI/180),Math.sin(h*Math.PI/180),rad);
 assert(hit(59.99)); assert(hit(-59.99)); assert(!hit(60.01)); assert(!hit(-60.01));
 assert(!hit(180)); assert(hit(-179,179)); assert(hit(61,0,1));
});
