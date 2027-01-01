import test from "node:test";
import assert from "node:assert/strict";
import {pickNativeLocalRoad} from "../src/native-local-road-selection.ts";
const seed="ADVISOR-0126-ALDERWICK",owner=seed+"/owner",project=(p:{x:number;z:number})=>({eastM:p.x,northM:p.z});
const streets=[{id:"LOCAL",points:[{x:0,z:0},{x:10,z:0},{x:20,z:0}],sharedSegments:[1]},
  {id:"OTHER",points:[{x:10,z:0},{x:10,z:10}]}];
const plan={owner,streets};
test("exact local owned segment selected once; no arbitrary closure at junction or shared macro road",()=>{
 const pick=(x:number,z:number)=>pickNativeLocalRoad(seed,[plan],{x,z},project);
 const local=pick(5,.5);assert.equal(local.state,"selected");
 if(local.state==="selected"){assert.equal(local.edge.owner,owner);assert.equal(local.edge.streetId,"LOCAL");assert.equal(local.edge.segment,0);assert.equal(local.distanceM,.5);}
 assert.equal(pick(15,.2).state,"shared-road");
 assert.equal(pick(10,0).state,"ambiguous");
 assert.equal(pick(0,20).state,"none");
 assert.deepEqual(pick(5,.5),local);
});
test("reject ambiguous ownership and overbroad query; physical metric handles wrapped coordinates supplied by native projection",()=>{
 const other={...plan,owner:seed+"/other"};
 assert.equal(pickNativeLocalRoad(seed,[plan,other],{x:5,z:0},project).state,"ambiguous");
 assert.equal(pickNativeLocalRoad(seed,[plan,plan],{x:5,z:0},project).state,"invalid");
 assert.equal(pickNativeLocalRoad(seed,[plan],{x:5,z:0},project,1000).state,"invalid");
 const wrap=(p:{x:number;z:number})=>({eastM:((p.x+180)%360+360)%360-180,northM:p.z});
 const seam={owner,streets:[{id:"SEAM",points:[{x:359,z:0},{x:361,z:0}]}]};
 const hit=pickNativeLocalRoad(seed,[seam],{x:0,z:.25},wrap);
 assert.equal(hit.state,"selected");if(hit.state==="selected")assert.equal(hit.distanceM,.25);
});
