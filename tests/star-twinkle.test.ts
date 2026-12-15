import assert from "node:assert/strict";
import test from "node:test";
import {starTwinkleGain,starTwinklePhase,starTwinkleUniform,starTwinkleGLSL,starTwinkleWGSL} from "../src/star-twinkle.ts";

test("the common Fantasy Time clock runs continuously and has no mode or view dependence",()=>{
 const first=starTwinkleUniform(8888,24,false);
 assert.deepEqual(first,starTwinkleUniform(8888,24,false));
 assert.notEqual(first[0],starTwinkleUniform(8888+48,24,false)[0]);
 assert.ok(Math.abs(starTwinklePhase(18)-starTwinklePhase(78))<1e-12);
 assert.deepEqual(starTwinkleUniform(8888,24,true),[first[0],0]);
});

test("only a sparse subset of bright celestial cells twinkles at bounded amplitude",()=>{
 const phase=starTwinklePhase(10), strength=starTwinkleUniform(0,24,false)[1];
 let changed=0, most=0;
 for(let y=0;y<64;y++)for(let x=0;x<128;x++){
  const u=(x+.5)/128,v=(y+.5)/64, g=starTwinkleGain(u,v,.9,phase,strength);
  assert.equal(starTwinkleGain(u,v,.17,phase,strength),1);
  assert.equal(starTwinkleGain(u,v,.9,phase,0),1);
  assert(g>=1&&g<=1+strength);
  if(g>1.001)changed++;
  most=Math.max(most,g);
 }
 assert(changed>800&&changed<2800);assert(most>1.23);
});

test("different bright cells are out of phase, and wrap and cell seams stay smooth",()=>{
 const u=.5/128,v=.5/64;
 const phases=Array.from({length:24},(_,n)=>n/24);
 const gains=phases.map(p=>starTwinkleGain(u,v,.9,p,.24));
 const neighbor=phases.map(p=>starTwinkleGain(1.5/128,v,.9,p,.24));
 assert(Math.max(...gains)-Math.min(...gains)>.22);
 assert(Math.max(...neighbor)-Math.min(...neighbor)>.22);
 assert.notDeepEqual(gains,neighbor);
 for(const p of phases){
  assert(Math.abs(starTwinkleGain(u,v,.9,p,.24)-starTwinkleGain(u+1,v,.9,p,.24))<1e-12);
  assert.equal(starTwinkleGain(1/128,v,.9,p,.24),1);
  assert.equal(starTwinkleGain(1,0,.9,p,.24),1);
 }
 assert.match(starTwinkleGLSL,/starTwinkleGain/);
 assert.match(starTwinkleWGSL,/starTwinkleGain/);
});
