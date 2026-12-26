import assert from "node:assert/strict";
import test from "node:test";
import {createDogSceneAttention,dogSceneVisualPose,DOG_IDLE_VISUAL_RADIUS_M,type DogAttentionContext,type DogAttentionQuery} from "../src/domestic-dog-scene.ts";
import {dogAlertVisualMesh,DOG_ALERT_VISUAL_LIMIT} from "../src/dog-alert-visual.ts";
import {dogPoseForAction} from "../src/domestic-dog-model.ts";
import {readFileSync} from "node:fs";
import {sourceToLonLat} from "../src/planet.ts";
const query:DogAttentionQuery={code:"actual-dog",homeId:"home",ownerId:"resident",source:{x:-48955.49075101883,z:11609.743498834654},feetElevationM:36.6159114,eyeElevationM:37.1659114,bearingRad:0,rangeM:13};
const target={id:"resident",kind:"npc" as const,position:{x:1,y:37.7359,z:-2}};
test("scene resolver samples actual input only at 5Hz, bark one-shot, no camera selection target or unknown LOS",()=>{
 const c=createDogSceneAttention(query.code);let calls=0,barks=0,blocked=false,back=false;
 const input=(nowMs:number):DogAttentionContext=>({nowMs,resolve:q=>{calls++;assert.deepEqual(q,query);return {targets:[back?{...target,position:{...target.position,z:2}}:target],los:()=>!blocked};},onBark:event=>{barks++;assert.equal(event.targetId,target.id);assert.equal(event.targetKind,"npc");assert.equal(event.dog.code,query.code);}});
 const first=c.step(query,input(0))!;assert(first.attention.bark);assert.equal(first.alertElapsedS,0);
 for(const ms of [25,50,100,150,199]){const r=c.step(query,input(ms))!;assert.equal(r.attention.targetId,target.id);assert.equal(r.attention.bark,false);}
 assert.equal(calls,1);assert.equal(barks,1);
 const r=c.step(query,input(200))!;assert.equal(calls,2);assert.equal(r.attention.headYawRad>0,true);assert.equal(r.alertElapsedS,.2);
 blocked=true;assert.equal(c.step(query,input(400))!.attention.targetId,null);blocked=false;back=true;assert.equal(c.step(query,input(600))!.attention.targetId,null);
 back=false;c.suspend();assert.equal(c.step(query,input(800))!.attention.bark,false);assert.equal(barks,1,"camera suspension cannot reset bark cooldown");
 assert.equal(c.step(query,{...input(1000),resolve:()=>undefined})!.attention.targetId,null);
 assert.equal(c.step(query,{...input(1200),resolve:()=>{throw Error("missing native index")}})!.attention.targetId,null);
 assert.equal(c.step(query,{...input(1400),resolve:()=>({targets:[target],los:()=>{throw Error("stale LOS")}})})!.attention.targetId,null);
 assert.equal(c.step(query,{...input(1600),resolve:()=>({targets:Array.from({length:33},(_,i)=>({...target,id:String(i)})),los:()=>true})})!.attention.targetId,null);
 assert.equal(c.step(query,input(5200))!.attention.bark,true);assert.equal(barks,2);
 assert.equal(c.step({...query,code:"other"},input(5400)),undefined);
});
test("stationary dog near-only visual clock is stable by owner; native gait, sniff, close and distance remain legacy",()=>{
 const p=query.source,position={...sourceToLonLat(p.x,p.z),elevation:query.feetElevationM},standing={code:query.code,homeId:query.homeId,ownerId:query.ownerId,action:"home" as const,bearing:0,atHome:true,position};
 const a=dogSceneVisualPose("hero",standing,0,100,0),b=dogSceneVisualPose("hero",standing,0,100,0);assert.equal(a.pose,"stand");assert(a.visual);assert.deepEqual(a,b);assert.equal(dogAlertVisualMesh(a.visual),dogAlertVisualMesh(b.visual!));
 const keys=new Set(Array.from({length:200},(_,i)=>dogSceneVisualPose("hero",standing,0,100+i,0).visual));assert(keys.size>2&&keys.size<=8);
 assert.equal(dogSceneVisualPose("close",standing,0,100,0).visual,null);assert.equal(dogSceneVisualPose("hero",standing,0,100,0,undefined,undefined,false).visual,null);assert.equal(DOG_IDLE_VISUAL_RADIUS_M,20);
 for(const action of ["outbound","returning","sniff"] as const){const state={...standing,action};const r=dogSceneVisualPose("hero",state,.16,100,.5);assert.equal(r.pose,dogPoseForAction(action,.16));assert.equal(r.visual,null);assert.deepEqual(state.position,position);}
 const observed={targetId:"resident",targetKind:"npc" as const,headYawRad:.4,alert:true,bark:true};assert(dogSceneVisualPose("hero",standing,0,100,0,observed,.34).visual?.startsWith("alert-"));assert.equal(DOG_ALERT_VISUAL_LIMIT,47);
});
test("scene binds visual batches to exact native or certified patrol presentation, unchanged collision support, no fake food",()=>{
 const source=readFileSync(new URL("../src/domestic-dog-scene.ts",import.meta.url),"utf8");
 assert.match(source,/stock=walk\?\.read\(\)\?\?domesticDogPresentationAt\(route,tick,phase\)/);assert.match(source,/patrols\.read\(receipt,stock\)/);assert.match(source,/patrols\.observe\(receipt,tick,stock,observed\?\.attention\.alert/);
 assert.match(source,/projected\.y\+=elevationToRenderY\(supportOffsetM\)/);assert.match(source,/visual\?dogAlertVisualMesh\(visual\):domesticDogModel\(tier,pose\)/);assert.match(source,/distance<=DOG_IDLE_VISUAL_RADIUS_M/);assert.match(source,/slice\(0,DOG_SCENE_LIMIT\)/);assert.match(source,/batches\.set\(key,b\)/);assert.doesNotMatch(source,/createOwnedDogAlertPatrol|foodBowl|setFocus\(/);
});
