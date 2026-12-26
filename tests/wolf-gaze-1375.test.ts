import assert from "node:assert/strict";
import test from "node:test";
import {createHash} from "node:crypto";
import {wildWolfModel,wolfPoseForState,type WolfPose} from "../src/wild-wolf-model.ts";
import {WOLF_ROUTE_RADIUS_M} from "../src/wild-wolf-pack.ts";
const deg=Math.PI/180;
const code="real-owner/WOLF/1";
const digest=(pose:WolfPose)=>{const m=wildWolfModel("hero",pose);return createHash("sha256").update(Buffer.from(m.positions.buffer)).update(Buffer.from(m.colors.buffer)).digest("hex");};
test("actual compass bearing selects finite hero stationary gaze and preserves locomotion",()=>{
 const seen=new Set<WolfPose>();
 for(const action of ["rest","watch"] as const){
  const base=action==="rest"?"stand":"watch",s={code,action};
  for(const d of [-90,-45,-30,-15,0,15,30,45,90]){
   const want=d===0?base:base+"-gaze-"+(d<0?"n":"p")+Math.min(45,Math.abs(d));
   assert.equal(wolfPoseForState(s,123,"hero",d*deg),want);
   assert.equal(wolfPoseForState(s,123,"close",d*deg),base);
   if(d!==0)seen.add(wolfPoseForState(s,123,"hero",d*deg));
  }
  for(const d of [undefined,NaN,Infinity])assert.equal(wolfPoseForState(s,123,"hero",d),wolfPoseForState(s,123,"hero"));
  assert.equal(wolfPoseForState(s,123,"hero",7*deg),base);
 }
 assert.equal(seen.size,12);
 for(const action of ["attack","roam","return","pursue","recover"] as const){
  const state={code,action,walkDistanceM:1.21};
  assert.equal(wolfPoseForState(state,123,"hero",45*deg),wolfPoseForState(state,123,"hero"));
 }
});
test("gaze turns along native heading direction with unchanged paws, tail, materials and envelope",()=>{
 for(const base of ["stand","watch"] as const){
  const stock=wildWolfModel("hero",base);
  let nose=-1,far=-Infinity;
  for(let i=0;i<stock.positions.length;i+=3){const [x,,z]=stock.positions.subarray(i,i+3);if(Math.abs(x)<1e-6&&z>far){nose=i;far=z;}}
  assert(nose>=0&&far>.49);
  for(const dir of ["n","p"] as const)for(const amount of [15,30,45] as const){
   const pose=(base+"-gaze-"+dir+amount) as WolfPose,m=wildWolfModel("hero",pose);
   assert.equal(m.triangles,stock.triangles);assert.deepEqual(m.colors,stock.colors);assert.deepEqual(m.paws,stock.paws);
   assert.deepEqual(wildWolfModel("close",pose),wildWolfModel("close",base));
   const sign=dir==="p"?-1:1;
   assert(sign*m.positions[nose]>.05,"muzzle turns in expected local direction");
   // Transform local +Z-forward into world at a north-facing root (180°).
   // +world X is east, clockwise relative to north.
   assert.equal(Math.sign(-m.positions[nose]),dir==="p"?1:-1);
   for(let i=0;i<m.positions.length;i+=3){
    const [x,y,z]=m.positions.subarray(i,i+3),[ox,oy,oz]=stock.positions.subarray(i,i+3);
    assert([x,y,z].every(Number.isFinite));assert(y===oy&&y>=0);
    assert(Math.hypot(x,z)<WOLF_ROUTE_RADIUS_M);
    if(oz<=.18||oy<=.47)assert.deepEqual([x,y,z],[ox,oy,oz]);
   }
  }
 }
});
test("395a17be exact attack and all sixteen idle mesh bytes remain unchanged",()=>{
 const expected=[
 "0c3b5808aeb29eca39dfc713ede41bd4c33fbe65098f2aeb2ce502faa8bda286",
 "f492fb7000b41f5673ded11181998749d9de07506a55dc4eb8d949565acaebcf","f344d22ba7362f017178e00a51b2cf4354e99de0765094ca2239193f3df0d8ad","ab231a5ecef1ff6ed693df204a0fe9490954f4432d914dd37b17abbd0db7cc3a","09831789528e05a9c743874d1aefb601ff8f47fc8d748c00c6e3bb60708cdf0b","229d3a891fe25db2e9e4a6698ca0791a411bde69d682a99b2ecef605b4679c1f","40fed85d66fdf794fcbe002c53eb721fee3452e4065f88cabaab6482be12fd55","5af27d9aa2bdb787a81dda004e70908f0cd386f0450445d9ae17f73df99e6f6c","262671adec390120732ee36d3b9037cd7f74a95908a4acd0dc947438ff7ef926",
 "02bf38f5dc09375855749d53d0819651d1ec5cc852f9eb00c85b16b124cad3a4","f9e4e1fdaa7fae026544a3a6807b02691d794e9f116876f385280ec2dfefd357","aca84a903bd44d66468380f6357c7a2e096b48361ec04c4ae44a188fde04b079","aaccc9bf27a6528c34c30f4304b022f42c6d9f202163394b5d62e5e47394b5ca","122a658fc35e2fce7143c6123ba33816e6f8ae4d1957bf7aea5a21ce1ff5c5c5","b8709ddd238f0b06da39c133a448e5531226c95179d58fc9bb2d051d8d2c2c4d","210008e2b06791ca01714bd1cfe40cc461d717415af8f2aedb2316cc1659be54","acbd3a056c90610dfbdc27f2e36a58c81b97c2a8c6164d5e62e784dee4d78060"];
 const keys:WolfPose[]=["attack",...Array.from({length:16},(_,i)=>( (i<8?"stand":"watch")+"-idle-"+i%8) as WolfPose)];
 assert.deepEqual(keys.map(digest),expected);
});
