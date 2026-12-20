import test from "node:test";
import assert from "node:assert/strict";
import {grassDensityTiers, VisibleGrassFill} from "../src/grass-preview-density.ts";

const roots=Array.from({length:64},(_,i)=>({kind:"grass",x:(i%4)*10+.125*(i%8),z:Math.floor(i/4)%4*10+.24*(i%7),variant:Math.imul(i+2,7883)}));
test("ready regions fill in seeded dispersed quarters regardless of worker ordering",()=>{
 const a=grassDensityTiers(roots,10),b=grassDensityTiers([...roots].reverse(),10);
 assert.deepEqual(roots.map(r=>a.get(r)),roots.map(r=>b.get(r)));
 for(let i=0;i<4;i++){
  assert.equal([...a.values()].filter(v=>v===i).length,16);
  assert.equal(new Set(roots.filter(r=>a.get(r)===i).map(r=>Math.floor(r.x/10)+":"+Math.floor(r.z/10))).size,16);
 }
});
test("existing roots stay planted, admission is budgeted and reaches the full existing root set",()=>{
 const h=new VisibleGrassFill<typeof roots[number]>(10,.085,20);
 h.select(roots,0);assert.equal(h.advance(0),16);const early=h.roots();
 h.advance(.09);assert.equal(h.admitted,32);assert(early.every(r=>h.roots().includes(r)));
 h.advance(.18);assert.equal(h.admitted,48);
 h.advance(.28);assert.deepEqual(new Set(h.roots()),new Set(roots));
 const other={kind:"grass",x:13,z:13,variant:9087};h.select([...roots,other],5);
 assert(roots.every(r=>h.roots().includes(r)));
 h.advance(5.5);assert(h.roots().includes(other));
 h.select([other],6);assert.deepEqual(h.roots(),[other]);
});