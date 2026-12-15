import assert from "node:assert/strict";
import {test} from "node:test";
import {fpsSunGlare} from "../src/fps-sun-glare.ts";
import type {NearSkyCelestial} from "../src/near-sky-celestial.ts";

const caster:NearSkyCelestial={kind:"sun",yawDeg:0,pitchDeg:70,strength:1};
const a=20*Math.PI/180;
const sun={x:0,y:Math.sin(a),z:-Math.cos(a)};
const b={x:0,y:Math.cos(a),z:Math.sin(a)};
const r={x:1,y:0,z:0};
const pose=(degrees:number, active=true, c:NearSkyCelestial=caster,was=false)=>{
  const t=degrees*Math.PI/180, forward={x:Math.sin(t),y:Math.cos(t)*sun.y,z:Math.cos(t)*sun.z};
  const right={x:Math.cos(t),y:-Math.sin(t)*sun.y,z:-Math.sin(t)*sun.z};
  return fpsSunGlare(active,c,sun,forward,right,b,1,.5625,was);
};
test("projects the authoritative sun with a bounded centered halo",()=>{
  const q=pose(0)!;
  assert.equal(q.x,0);assert.equal(q.y,0);assert.equal(q.gain,.2);
  assert.ok(q.radiusX>0&&q.radiusX<.14);
  assert.ok(Math.abs(q.radiusY*.5625-q.radiusX)<1e-12);
});
test("fades strictly with camera angle and stops the capture outside the cone",()=>{
  assert.ok(pose(8)!.gain<pose(4)!.gain);
  assert.ok(pose(12)!.gain<pose(8)!.gain);
  assert.equal(pose(15),undefined);
  assert.equal(pose(15,true,caster,true)!.gain,0);
  assert.equal(pose(17,true,caster,true),undefined);
});
test("never requests depth for map, moonlight, below horizon or invalid cameras",()=>{
  assert.equal(pose(0,false),undefined);
  assert.equal(pose(0,true,{...caster,kind:"moon"}),undefined);
  assert.equal(pose(0,true,{...caster,kind:"none"}),undefined);
  assert.equal(fpsSunGlare(true,caster,{...sun,y:-.1},sun,r,b,1,1,false),undefined);
  assert.equal(fpsSunGlare(true,caster,sun,sun,r,b,NaN,1,false),undefined);
  assert.equal(fpsSunGlare(true,caster,sun,r,sun,b,1,1,false),undefined);
});
