import assert from "node:assert/strict";
import test from "node:test";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {wolfIdleFrame,wolfIdleAngles,wolfIdleVertex,WOLF_IDLE_FRAMES} from "../src/wildlife-idle-pose.ts";
import {wildWolfModel,wolfPoseForState,type WolfPose,type WolfTier} from "../src/wild-wolf-model.ts";
import {WOLF_ROUTE_RADIUS_M} from "../src/wild-wolf-pack.ts";

const nativePoses=["stand","watch","walk-a","walk-b","run-a","run-b"] as const;
const tiers=["hero","close"] as const;
// Actual f5aff96 baseline geometry bytes, including all six legacy poses per tier.
const baseline={
 hero:["0acd1a3ca3d69379af87180dd25305c0e73e26563980258a55f33dcfc59b1987","78e7e0b3c5c60bf73525c04b11195c526c06f14d9122f7d078291160473441ca","86435dd781aa4076ee5563bb429eb39f69b70eb281186645575ea11b956829e5","42ff123bf87dc37b7d600c10b49cf24ba35f9aa531e7a72343ab1bd154a8794a","31f627330078f04afdaac5fb32bba450f233f2fb6a3d776221cb11f3995271d0","5605dde775f9de58a20a9ee02e3f50bb48755c400c69c6f14a0415cbd9c9cc86"],
 close:["99ce6ff59759f0d224e78a7f0353d59f8dcede5a38a712804d57115880dd2b3d","574c11d35d045931d83fcce57072f1a14385ade0948f72de8777b4167ac63885","ab3701155308d555909909496f54bb71079937c2e4d6f8c2aeef7a4cc75b10d9","8f9cd58301feae1c1f0809a9a9826c67dc89af2288fc6087f49822c44abaf450","201aee44ef3eb2cafa40f3b616c107213d3574a066e5a69fe106aa799f0d562b","3c4e03aed1bf83b846412efaafdf8fd4c2b5d79b0fb1a93c9ef1cebcc450f22e"]
};
const digest=(tier:WolfTier,pose:WolfPose)=>{const m=wildWolfModel(tier,pose);return createHash("sha256").update(Buffer.from(m.positions.buffer)).update(Buffer.from(m.colors.buffer)).digest("hex");};
function envelope(m:ReturnType<typeof wildWolfModel>){
 let radius=0,height=0,low=Infinity;
 for(let i=0;i<m.positions.length;i+=3){const [x,y,z]=m.positions.subarray(i,i+3);assert([x,y,z].every(Number.isFinite));radius=Math.max(radius,Math.hypot(x,z));height=Math.max(height,y);low=Math.min(low,y);}
 return{radius,height,low};
}
test("near wolf idle timing is identity-seeded, finite, repeatable and does not change native locomotion",()=>{
 const id="ADVISOR-0126-ALDERWICK/native-pack/WILD-WOLF/1",other=id.slice(0,-1)+"2";
 const seq=(code:string)=>Array.from({length:240},(_,t)=>wolfIdleFrame(code,t));
 const a=seq(id),b=seq(other);assert.deepEqual(seq(id),a);assert.notDeepEqual(a,b);
 assert.equal(new Set(a).size,8);assert.equal(new Set(b).size,8);
 assert.equal(wolfIdleFrame("",0),undefined);assert.equal(wolfIdleFrame(id,NaN),undefined);assert.equal(wolfIdleFrame(id,-1),undefined);
 for(const action of ["rest","watch"] as const)for(let t=0;t<120;t++){
  const q={code:id,action};assert.match(wolfPoseForState(q,t,"hero"),/^(stand|watch)-idle-[0-7]$/);
  assert.equal(wolfPoseForState(q,t,"close"),action==="rest"?"stand":"watch");
 }
 for(const action of ["roam","return","pursue","recover"] as const)for(const walkDistanceM of [undefined,0,.3,1.8,4.7]){
  const q={code:id,action,walkDistanceM};
  for(let t=0;t<16;t++)assert.equal(wolfPoseForState(q,t,"hero"),wolfPoseForState(q,t,"close"));
 }
 for(const f of WOLF_IDLE_FRAMES){const r=wolfIdleAngles(f,false),w=wolfIdleAngles(f,true);assert(Math.abs(r.headYaw)<=16*Math.PI/180+1e-12&&Math.abs(r.tailYaw)<=24*Math.PI/180+1e-12);assert(Math.abs(w.headYaw)<=20*Math.PI/180+1e-12&&Math.abs(w.tailYaw)<=12*Math.PI/180+1e-12);}
});
test("all original wolf poses remain byte-identical and sixteen new hero meshes fit the exact old native envelope",t=>{
 let oldRadius=0,oldHeight=0;
 for(const tier of tiers)nativePoses.forEach((pose,i)=>{assert.equal(digest(tier,pose),baseline[tier][i]);const old=envelope(wildWolfModel(tier,pose));oldRadius=Math.max(oldRadius,old.radius);oldHeight=Math.max(oldHeight,old.height);});
 const hashes=new Set<string>(),motion:{base:string;headMax:number;tailMax:number}[]=[];
 for(const base of ["stand","watch"] as const){
  let headMax=0,tailMax=0,swayMin=0,swayMax=0,breathMax=0;const original=wildWolfModel("hero",base),close=wildWolfModel("close",base);
  for(const frame of WOLF_IDLE_FRAMES){
   const pose=(base+"-idle-"+frame) as WolfPose,m=wildWolfModel("hero",pose),e=envelope(m);
   assert.equal(m.triangles,original.triangles);assert.equal(m.triangles,510);assert.deepEqual(m.colors,original.colors);assert.deepEqual(m.paws,original.paws);
   assert(e.radius<=oldRadius+1e-8&&e.radius<WOLF_ROUTE_RADIUS_M);assert(e.height<=oldHeight+1e-8&&e.low===0);
   assert.deepEqual(wildWolfModel("close",pose),close,"even an accidental close-tier idle request stays stock");
   for(let i=0;i<m.positions.length;i+=3){
    const x=original.positions[i],y=original.positions[i+1],z=original.positions[i+2];
    const angles=wolfIdleAngles(frame,base==="watch");
    const legacy=wolfIdleVertex(x,y,z,angles.headYaw,angles.tailYaw).map(Math.fround);
    if(y<=.34||z<=-.32||z>=.18)assert(Array.from(m.positions.subarray(i,i+3)).every((v,j)=>Math.abs(v-legacy[j])<1e-7),"lower body and head/tail legacy yaw unchanged (Float32 roundoff)");
    if(y<=.17)assert.deepEqual(m.positions.subarray(i,i+3),original.positions.subarray(i,i+3),"ground unchanged");
    if(z>-.32&&z<.18&&y>.34){
      const dx=m.positions[i]-x,dy=m.positions[i+1]-y;
      swayMin=Math.min(swayMin,dx);swayMax=Math.max(swayMax,dx);breathMax=Math.max(breathMax,dy);
      assert(Math.abs(dx)<=.014001&&dy>=-1e-7&&dy<=.009001);
      assert.equal(m.positions[i+2],z);
    }
    const d=Math.hypot(m.positions[i]-x,m.positions[i+2]-z);
    if(z>.41)headMax=Math.max(headMax,d);
    if(z<-.5)tailMax=Math.max(tailMax,d);
   }
   hashes.add(digest("hero",pose));
  }
  assert(headMax>.06&&headMax<.11&&tailMax>.05&&tailMax<.15);assert(swayMin<-.008&&swayMax>.008&&breathMax>.005);motion.push({base,headMax,tailMax});
  t.diagnostic(JSON.stringify({base,swayMin,swayMax,breathMax}));
 }
 assert.equal(hashes.size,16);
 t.diagnostic(JSON.stringify({oldRadius,oldHeight,motion,extraHeroMeshes:hashes.size,trianglesEach:510,extraRawVertexBytes:hashes.size*510*3*(12+12+4)}));
});
test("normal wolf renderer uses the shared pose cache, same owner entity and exact refreshed local AABB",()=>{
 const s=readFileSync(new URL("../src/wild-wolf-preview.ts",import.meta.url),"utf8");
 assert.match(s,/wolfPoseForState\(state, tick,tier\)/);assert.match(s,/const mesh=meshFor\(tier,pose\);item\.instance\.mesh=mesh/);
 assert.match(s,/item\.instance\.setCustomAabb\(mesh\.aabb\)/);
 assert.doesNotMatch(s,/item\?\.entity\.destroy\(\)/);
});
