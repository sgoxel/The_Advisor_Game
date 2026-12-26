import assert from "node:assert/strict";
import test from "node:test";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {domesticDogModel,DOG_GAIT_PHASES} from "../src/domestic-dog-model.ts";
import {dogAlertPoseAt,dogNeutralIdleMotionAtPhase,dogAlertVisualPhase,dogAlertVisualAngles,dogStationaryVisualWeight,blendDogAttentionRad,dogAlertVisualKey,dogAlertVisualMesh,dogAlertVisualCacheSize,DOG_ALERT_VISUAL_LIMIT,type DogAlertVisualKey} from "../src/dog-alert-visual.ts";
const hash=(m:ReturnType<typeof domesticDogModel>)=>createHash("sha256").update(Buffer.from(m.positions.buffer)).update(Buffer.from(m.colors.buffer)).digest("hex");
const hashes={hero:["750cab94c7d87ff74483db39fb96b22f9e176a2f4de077dea3cb46cd4d65db40","2431ae938a44586afb6732d061b8ceba151210dea45c29d6cd72d7a348e9a510","6c16c7fc1b7efd5ff4a5bf25c0122968db177c50e90400f3ad90ead5e861c82c","e6324a39a63421ad74daf7dee3f3569d128456415f099bc21cdb5beb0bf94f7a","8651980e32088a8d03cc2451823abbe45c29bd86fbb034c1a5a4ff5b99c3f691","4ccf18a2b68b1d39fdc07d6fd02900d8e1cf54091233586584c04ce561febad9","8eb1cc2b571d4841d2fe727eb4c197f2bdad599ec114a30ccfc0b12ebda3ebd6","ed2d4deccc10f1a1fbcae89541855215655d78d2cfbb4e51a1fe6fe7369ae862","6555bff2b3ca0db472b9106c2f0dbce63621982ca26ee7381953ed32fa928fa6","c8576cf3dc92429298b9455167a004d8092f283b8d93f50bc327594a1a849e1b"],close:["145286a91b6e2aff63e06a945eb5256b8df9fd7d0863ae7de6ce48ce51358067","3e482e55c31fe882a2859ee8dda1cfcf95322076662f3fffa2330500d5b7e9f6","d714c3b7532ddd9d6097bbfa68585433ca8ef0459139db4b747815443a773d4c","b4d7d58086aed42d00b10bafbbd25645ef00877dbbcf00fdaf0f120234f80871","7fd3319f86751f3d42ca69048eea3d8e51099f268b16d3ae8b2c67288c390adb","90974996e637b60163a541c5a93b54c615e70db052c24a062ff23a0e5a7d5210","436558871ecf651b87b9cd1fced7b2fa95c42d2e26743274ed40abf424f7ddbc","f6057d96b1afd1d91278a87439db0e46bab4c2531614ca7c22eaba6d64295413","5046e5f0ebefcd94eee514a9437e871f3d9747904f523d45e1ef32d54e92cb55","057c5d78cb12a6ee2cfdc5958a96bc31987ae743163b1ade31b34add1a2cef1e"]};
test("exact A4 inert data and all twenty f5 legacy dog meshes unchanged",async()=>{
 const raw=await readFile(new URL("../src/generated/dog/dog-stationary-alert-curves-1375.json",import.meta.url));assert.equal(raw.length,4192);assert.equal(createHash("sha256").update(raw).digest("hex"),"94bd23c6c6950b1355ed7ad9b3577b6d838a9a17bbf17f71a05e47f59cdc0f22");
 for(const tier of ["hero","close"] as const)for(const [i,pose] of (["stand","sniff",...DOG_GAIT_PHASES] as const).entries()){
  assert.equal(hash(domesticDogModel(tier,pose)),hashes[tier][i]);assert.equal(hash(domesticDogModel(tier,pose,{headYaw:0,headPitchUp:0,earLift:0,tailLift:0})),hashes[tier][i]);
  if(tier==="close"||pose!=="stand")assert.equal(hash(domesticDogModel(tier,pose,{headYaw:28,headPitchUp:12,earLift:6,tailLift:5})),hashes[tier][i]);
 }
});
test("supplied original alert endpoints, smooth target blend, bounds and moving suppression",()=>{
 const zero={headYaw:0,headPitchUp:0,earLift:0,tailLift:0};assert.deepEqual(dogAlertPoseAt(0),zero);assert.deepEqual(dogAlertPoseAt(1.1),zero);assert.deepEqual(dogAlertPoseAt(.34),{headYaw:0,headPitchUp:7,earLift:6,tailLift:5});
 for(let i=0;i<=1100;i++){const a=dogAlertPoseAt(i/1000);assert(a.headPitchUp>=0&&a.headPitchUp<=7&&a.earLift>=0&&a.earLift<=6&&a.tailLift>=0&&a.tailLift<=5);}
 assert.equal(blendDogAttentionRad(0,.3,.22),.3);assert(Math.abs(blendDogAttentionRad(0,.3,.11)-.15)<1e-12);assert.equal(blendDogAttentionRad(.3,0,.3,true),0);
 assert.notEqual(dogAlertVisualPhase("native-dog-1"),dogAlertVisualPhase("native-dog-2"));assert.equal(dogAlertVisualPhase("native-dog-1"),dogAlertVisualPhase("native-dog-1"));
 for(const y of [-3,0,3])for(const p of [-3,0,3]){const a=dogAlertVisualAngles("owner",2,0,true,y,p,.34);assert(Math.abs(a.headYaw)<=28&&a.headPitchUp>=-16&&a.headPitchUp<=12);}
 assert.equal(dogStationaryVisualWeight(0,true),1);assert.equal(dogStationaryVisualWeight(.35,true),0);assert.deepEqual(dogAlertVisualAngles("owner",2,.35,true,.3,.2,.34),zero);
 for(const [tier,pose,speed,stationary] of [["close","stand",0,true],["hero",4,1,false],["hero","sniff",0,true],["hero","stand",.35,true]] as const)assert.equal(dogAlertVisualKey(tier,pose,"owner",1,speed,stationary,.5,0,.34),null);
 const actual=dogAlertVisualKey("hero","stand","owner",1,0,true,.5,0,.34);assert(actual?.startsWith("alert-"));assert.equal(dogAlertVisualKey("hero","stand","owner",1,0,true,.5,0,.34),actual);
});
test("finite shared near keys lift actual existing head/ear/tail, preserve body/collar/legs and all grounded paws",t=>{
 const base=domesticDogModel("hero","stand"),keys:DogAlertVisualKey[]=[...Array.from({length:8},(_,i)=>`idle-${i}` as const),...Array.from({length:5},(_,i)=>Array.from({length:4},(_,j)=>`gaze-${i}-${j}` as const)).flat().filter(k=>k!=="gaze-2-2"),...Array.from({length:5},(_,i)=>Array.from({length:4},(_,j)=>`alert-${i}-${j}` as const)).flat()];
 assert.equal(keys.length,DOG_ALERT_VISUAL_LIMIT);assert.equal(keys.length,47);let maxRadius=0,maxHeight=0,bytes=0,movedHead=0,movedTail=0;
 for(const key of keys){const m=dogAlertVisualMesh(key);assert.equal(m,dogAlertVisualMesh(key));assert.equal(m.triangles,base.triangles);assert.deepEqual(m.colors,base.colors);assert.deepEqual(m.paws,base.paws);assert.equal(m.minY,0);assert(m.positions.every(Number.isFinite));maxRadius=Math.max(maxRadius,m.radiusM);maxHeight=Math.max(maxHeight,m.maxY);bytes+=m.positions.byteLength+m.colors.byteLength;
  if(!key.startsWith("idle-"))for(const [lo,hi] of [[0,120],[220,280],[307,395],[422,510]])assert.deepEqual(m.positions.subarray(lo*9,hi*9),base.positions.subarray(lo*9,hi*9),"alert/gaze body collar and both leg pairs bit-identical");
  else for(let i=0;i<base.positions.length;i+=3)if(base.positions[i+1]<=.14)assert.deepEqual(m.positions.subarray(i,i+3),base.positions.subarray(i,i+3),"lower leg and planted paws stay exact in neutral sway");
  for(let i=120*9;i<220*9;i++)if(m.positions[i]!==base.positions[i])movedHead++;
  for(let i=510*9;i<m.positions.length;i++)if(m.positions[i]!==base.positions[i])movedTail++;
 }
 assert(movedHead>0&&movedTail>0);assert(maxRadius-base.radiusM<.002&&maxRadius<.45&&maxHeight<.64);assert(bytes<1_400_000);assert.equal(dogAlertVisualCacheSize(),47);assert.throws(()=>dogAlertVisualMesh("gaze-99-2"),/unknown/);
 for(let i=0;i<200;i++){const k=dogAlertVisualKey("hero","stand","owner/"+i,i/31,0,true);if(k)dogAlertVisualMesh(k);}assert.equal(dogAlertVisualCacheSize(),47);
 t.diagnostic(JSON.stringify({keys:keys.length,triangles:base.triangles,maxRadius,maxHeight,bytes,movedHead,movedTail,groundedPaws:base.paws.length}));
});

test("neutral stationary dogs have opposing tail wag and subtle rooted upper-body sway, no extra mesh keys",()=>{
 const a=dogNeutralIdleMotionAtPhase(1/8),b=dogNeutralIdleMotionAtPhase(3/8);assert.equal(a.tailWagDeg,6);assert.equal(b.tailWagDeg,-6);
 assert.deepEqual(dogNeutralIdleMotionAtPhase(1/8,0),{bodySwayM:0,tailWagDeg:0});
 for(let i=0;i<1000;i++){const q=dogNeutralIdleMotionAtPhase(i/1000);assert(Math.abs(q.bodySwayM)<=.005&&Math.abs(q.tailWagDeg)<=6);}
 const base=domesticDogModel("hero","stand"),left=dogAlertVisualMesh("idle-1"),right=dogAlertVisualMesh("idle-3"),tailCap=base.positions.length-54;
 // The final tail tip cap centroid follows the existing tail root. Compare
 // opposite wag keys, not a global movement or a new mesh/actor.
 const centroid=(m:typeof base)=>{let x=0,n=0;for(let i=tailCap;i<m.positions.length;i+=3){x+=m.positions[i];n++;}return x/n;};
 assert(Math.abs(centroid(left)-centroid(right))>.02);
 const A=dogAlertVisualMesh("idle-2"),B=dogAlertVisualMesh("idle-6");let maxBodyShift=0;for(let i=0;i<120*9;i+=3){assert.equal(A.positions[i+1],B.positions[i+1]);assert.equal(A.positions[i+2],B.positions[i+2]);maxBodyShift=Math.max(maxBodyShift,Math.abs(A.positions[i]-B.positions[i]));}
 assert(maxBodyShift>.008&&maxBodyShift<=.010001);assert.deepEqual(A.paws,base.paws);assert.deepEqual(B.paws,base.paws);
 assert.equal(dogAlertVisualCacheSize(),DOG_ALERT_VISUAL_LIMIT);
 assert.equal(dogAlertVisualKey("hero","stand","native-dog",1,.35,true),null);
});
