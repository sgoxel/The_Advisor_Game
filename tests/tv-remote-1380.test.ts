import test from "node:test";
import assert from "node:assert/strict";
import {createTvRemoteInput,detectTvRemote,remoteKey,commitRemoteOk,offerTvPrompt} from "../src/tv-remote.ts";
test("reliable television platform hints only",()=>{
  assert(detectTvRemote("Android 12; Android TV"));assert(detectTvRemote("Linux; Android; AFTMM"));assert(!detectTvRemote("Linux; Android 13; Pixel 7"));assert(!detectTvRemote("Windows NT 10.0"));
});
test("D-pad and common remote OK/Back key variants",()=>{
  assert.equal(remoteKey("Unidentified",19),"ArrowUp");assert.equal(remoteKey("ArrowRight"),"ArrowRight");assert.equal(remoteKey("Select"),"ok");assert.equal(remoteKey("Unidentified",4),"back");assert.equal(remoteKey("BrowserBack"),"back");assert.equal(remoteKey("KeyA"),undefined);
});
test("native movement sample, distinct look, repeat/keyup, expiry and focus clear",()=>{
  let now=0;const input=createTvRemoteInput(()=>now);
  input.down("ArrowUp",false);assert(!input.active);
  input.setMode("move");input.down("ArrowUp",false);assert(input.active&&input.sample().forward);
  now=500;input.down("ArrowUp",true);now=900;assert(input.sample().forward);
  input.up("ArrowUp");assert(!input.sample().forward);
  input.down("ArrowLeft",false);input.setMode("look");assert.deepEqual(input.look(),{x:0,y:0});
  input.down("ArrowRight",false);assert.deepEqual(input.look(),{x:1,y:0});assert(!input.sample().right);
  input.clear();input.down("ArrowRight",true);assert.deepEqual(input.look(),{x:0,y:0});
  input.setMode("move");input.down("ArrowDown",false);now=1700;assert(!input.active);
});

test("native OK activation consumes default Enter before exactly one click and ignores repeat",()=>{
  const calls:string[]=[];const event={repeat:false,preventDefault(){calls.push("prevent");},stopPropagation(){calls.push("stop");}};
  const control={click(){calls.push("click");}};
  commitRemoteOk(event,control);commitRemoteOk({...event,repeat:true},control);
  assert.deepEqual(calls,["prevent","stop","click","prevent","stop"]);
});

test("FPS OK reserves enabled prompts only and never triggers a disabled native door",()=>{
  let calls=0;const offer=()=>{calls++;return false;};
  for(const prompt of [undefined,{hidden:true,disabled:false},{hidden:true,disabled:true},{hidden:false,disabled:true}]){
    assert.equal(offerTvPrompt(prompt,offer),false,"OK remains available to switch Move/Look");
    assert.equal(calls,0,"no hidden, locked, preparing or unavailable native offer");
  }
  assert.equal(offerTvPrompt({hidden:false,disabled:false},offer),true,"one actual enabled interaction takes precedence");
  assert.equal(calls,1,"do not call native owner authority twice or switch modes on deferred/stale offer");
});
