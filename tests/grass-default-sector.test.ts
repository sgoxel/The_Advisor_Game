import assert from "node:assert/strict";
import test from "node:test";
import {grassSectorForCamera,grassSectorOverlaps} from "../src/grass-sector-prototype.ts";
test("the normal wide mobile lens keeps its edges plus preload without retaining the rear sector",()=>{
 const span=grassSectorForCamera(124,839/412,false);
 assert.equal(span,171);
 const half=span*Math.PI/360,cs=Math.cos(half),sn=Math.sin(half);
 for(const deg of [-75,75]){
  const rad=deg*Math.PI/180;
  assert(grassSectorOverlaps(Math.sin(rad)*50,Math.cos(rad)*50,0,1,0,cs,sn));
 }
 assert(!grassSectorOverlaps(0,-50,0,1,1,cs,sn));
 assert.equal(grassSectorForCamera(124,839/412,false,true),120);
 assert.equal(grassSectorForCamera(176,2,false),360);
});
