import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {groundBillboardWindPhase as phase} from "../src/ground-billboard-wind.ts";

const rate=1.24,turn=Math.PI*2;
const difference=(a:number,b:number)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
test("the billboard breeze no longer jumps at a ten-minute timestamp",()=>{
  const before=599.99,after=600.01;
  const now=difference(phase(before),phase(after));
  assert(Math.abs(now-(after-before)*rate)<1e-10);
  const old=difference((before%600)*rate,(after%600)*rate);
  assert(Math.abs(old)>2,"the previous half-cycle jump must remain distinguishable");
});

test("phase wrapping preserves the gust trajectory even at the whole-turn boundary",()=>{
  const t=turn/rate,old=(x:number)=>Math.sin(x*rate+1.35), after=(x:number)=>Math.sin(phase(x)+1.35);
  for(const u of [0,.5,t-1e-5,t,t+1e-5,-.75,-t,3599.9,172962.37])
    assert(Math.abs(after(u)-old(u))<1e-9);
  assert(Math.abs(difference(phase(t-1e-5),phase(t+1e-5))-2e-5*rate)<1e-9);
  for(const u of [NaN,Infinity,-Infinity,Number.MAX_VALUE,-Number.MAX_VALUE]) {
    const v=phase(u);
    assert(Number.isFinite(v)&&v>=0&&v<turn);
  }
});

test("GLSL and WGSL share the bounded phase with the original per-card and root weights",()=>{
  const source=readFileSync(new URL("../src/ground-billboard-scene.ts",import.meta.url),"utf8");
  assert(source.includes("sin(foliageWindPhase+vertex_normal.z)*y*y*vertex_texCoord1.y*.105"));
  assert(source.includes("sin(uniform.foliageWindPhase+i.vertex_normal.z)*y*y*i.vertex_texCoord1.y*.105"));
  assert(source.includes('setParameter("foliageWindPhase",groundBillboardWindPhase(time))'));
  assert(!source.includes("time%600"));
  for(const relativeY of [0,.25,.5,1]){
    const tipA=Math.sin(phase(599.99)+.8)*relativeY*relativeY*.105;
    const tipB=Math.sin(phase(600.01)+.8)*relativeY*relativeY*.105;
    assert(Math.abs(tipB-tipA)<=.105*relativeY*relativeY*.02480001);
  }
});
