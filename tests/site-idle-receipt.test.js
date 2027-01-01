import assert from "node:assert/strict";
import test from "node:test";
import { assessSiteIdle } from "./site-idle-receipt.js";

const frame = (at, {revision=8,x=1,counters=[2,2,1],ready=true,rendered=true,input=0}={}) => ({
  at, ready, rendered, uiRevision:revision, obstacles:[[x,2,3,4,false]],
  counters, input:{view:[input,0,100,0,1],viewport:[390,844,1],fonts:"loaded",
    politicalRevision:10,selected:null,visible:["SITE/0"]},
});
const stable = (first, ...times) => times.map(at => ({...first,at}));
const work = [3,3,1];

test("requires at least 160ms and three contiguous equal rendered transitions",()=>{
  const good=assessSiteIdle(stable(frame(0),0,50,100,160));
  assert.equal(good.ok,true);assert.equal(good.witness.transitions,3);
  assert.equal(assessSiteIdle(stable(frame(0),0,100,200)).reason,"no-stable-window");
  assert.equal(assessSiteIdle(stable(frame(0),0,40,80,120)).reason,"no-stable-window");
  assert.equal(assessSiteIdle([frame(0),frame(60),frame(100,{rendered:false}),frame(140),frame(220)]).reason,"no-stable-window");
});

test("the first unchanged transition and a later duplicate cannot hide work",()=>{
  const first=assessSiteIdle([frame(0),frame(60,{counters:work}),...stable(frame(0,{input:1,counters:work}),120,180,240,310)]);
  assert.equal(first.reason,"stable-input-work");
  const later=assessSiteIdle([...stable(frame(0),0,50,100,160),frame(220,{counters:work})]);
  assert.equal(later.reason,"stable-input-work");
});

test("real HUD geometry with a matching UI revision can consume only one delayed placement",()=>{
  const changed=frame(60,{revision:9,x:4}), used=frame(120,{revision:9,x:4,counters:work});
  const good=assessSiteIdle([frame(0),changed,...stable(used,120,180,240,300)]);
  assert.equal(good.ok,true);
  assert.deepEqual(good.consumedInvalidations,[{geometryAt:60,revisionAt:60,revision:9,consumedAt:120}]);
  const double=assessSiteIdle([frame(0),changed,used,frame(180,{revision:9,x:4,counters:[4,4,1]})]);
  assert.equal(double.reason,"stable-input-work");
  assert.equal(assessSiteIdle([frame(0),changed,used]).reason,"no-stable-window");
});

test("adjacent same-input ResizeObserver publication can match earlier geometry once",()=>{
  const used=frame(180,{revision:9,x:4,counters:work});
  const good=assessSiteIdle([frame(0),frame(60,{x:4}),frame(120,{x:4,revision:9}),...stable(used,180,240,300,360)]);
  assert.equal(good.ok,true);
  assert.deepEqual(good.consumedInvalidations,[{geometryAt:60,revisionAt:120,revision:9,consumedAt:180}]);
  assert.equal(assessSiteIdle([frame(0),frame(60,{x:4}),frame(120,{x:4}),frame(180,{x:4,revision:9}),{...used,at:240}]).reason,"stable-input-work");
});

test("a revision alone, nonmatching input, or already consumed invalidation cannot exempt work",()=>{
  assert.equal(assessSiteIdle([frame(0),frame(60,{revision:9}),frame(120,{revision:9,counters:work})]).reason,"stable-input-work");
  assert.equal(assessSiteIdle([frame(0),frame(60,{revision:9,x:4,input:1}),frame(120,{revision:9,x:4,input:1,counters:work})]).reason,"stable-input-work");
  assert.equal(assessSiteIdle([frame(0),frame(60,{revision:9,x:4,counters:work}),frame(120,{revision:9,x:4,counters:[4,4,1]})]).reason,"stable-input-work");
  assert.equal(assessSiteIdle([frame(0),frame(60,{revision:9,x:4}),frame(120,{revision:9,x:4}),frame(180,{revision:9,x:4,counters:work})]).reason,"stable-input-work");
});

test("placement, obstacle measurement and nearby-query counters are independently strict",()=>{
  for(const counters of [[3,2,1],[2,3,1],[2,2,2],[3,3,2]]){
    assert.equal(assessSiteIdle([frame(0),frame(60,{revision:9,x:4}),frame(120,{revision:9,x:4,counters})]).reason,"stable-input-work");
  }
  assert.equal(assessSiteIdle([frame(0),frame(60,{counters:[1,2,1]})]).reason,"counter-reset");
  assert.equal(assessSiteIdle([frame(60),frame(60)]).reason,"non-monotonic-rendered-frames");
});

test("changing inputs or unreadiness are never a skip or a pass",()=>{
  assert.equal(assessSiteIdle([0,60,120,180,240].map(t=>frame(t,{input:t}))).reason,"no-stable-window");
  assert.equal(assessSiteIdle([0,60,120,180,240].map(t=>frame(t,{ready:false}))).reason,"no-stable-window");
});
