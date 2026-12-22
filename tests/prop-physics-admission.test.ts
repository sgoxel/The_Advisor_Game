import assert from "node:assert/strict";
import {test} from "node:test";
import {selectPropWakeups,type PhysicsWakeRequest} from "../src/prop-physics-admission.ts";
const req=(id:string,reason:PhysicsWakeRequest["reason"]="ambient",distanceSquaredM=12,waitingTicks=0)=>
  ({id,reason,distanceSquaredM,waitingTicks});
test("300 visible props do not mean 300 new bodies; preserve moving bodies and give direct input priority",()=>{
 const active=new Set(Array.from({length:20},(_,i)=>"moving-"+i));
 const requests=Array.from({length:299},(_,i)=>req("shelf-"+i,i%2?"ambient":"impact",i));
 requests.push(req("touch","direct",14));
 const p=selectPropWakeups(active,requests,24);
 assert.equal(p.admit.length,4);
 assert.equal(p.admit[0],"touch");
 assert.equal(p.wait.length,296);
 assert.equal(active.size,20);
 assert.equal(p.remaining,0);
});
test("no premature sleep/eviction when lowering the cap; slot reopens on natural release",()=>{
 const requests=[req("contact","direct")];
 assert.deepEqual(selectPropWakeups(new Set(["airborne","rolling"]),requests,1),{admit:[],wait:["contact"],remaining:0});
 assert.deepEqual(selectPropWakeups(new Set(["airborne"]),requests,2),{admit:["contact"],wait:[],remaining:0});
});
test("deduplicate wake requests and rank same-priority waiting contacts deterministically",()=>{
 const requests=[req("z","direct",1),req("a","direct",1),req("older","direct",20,2),req("a"),
   req("moving","direct"),req("bad","impact",NaN)];
 const a=selectPropWakeups(new Set(["moving"]),requests,3);
 const b=selectPropWakeups(new Set(["moving"]),[...requests].reverse(),3);
 assert.deepEqual(a,b);
 assert.deepEqual(a,{admit:["older","a"],wait:["z"],remaining:0});
});
