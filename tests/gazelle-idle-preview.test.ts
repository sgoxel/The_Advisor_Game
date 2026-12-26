import assert from "node:assert/strict";
import test from "node:test";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {gazelleModel,type GazellePose,type GazelleTier} from "../src/gazelle-model.ts";
import {gazelleIdleAnglesAt,gazelleIdlePhase,gazelleIdleWeight,gazelleIdlePoseKey,gazelleIdlePreviewMesh,gazelleIdlePreviewCacheSize,GAZELLE_IDLE_PHASES,GAZELLE_IDLE_PREVIEW_LIMIT,type GazelleIdleKey} from "../src/gazelle-idle-preview.ts";
const poses=["upright","graze","walk-0","walk-1","walk-2","walk-3","walk-4","walk-5","walk-6","walk-7"] as const;
const hashes={hero:["3ad58b799c3ec7af07c1b48c8070f57f987ea83ff82279b7513ae4b6f5a13b67","499cc6f4b7ee4a928f039b90a8184a991a3589d7f7e94b8e2872f63f564ba9c2","022690c67a12e76885d73783c1d39a30da40717cc687962888bae9c2e623b00e","b590f5ca35c2d10de179ce4b321cb5e5e9df840a7b5736c92bee26905f0d5b80","8c882937976983b13dad847a1c1606774458e2e75e0b4fea590443354d643890","8246e3ddfe46ce7881f3b64578e6cc1d908e32372d11dd53be88959ecaa7a56b","43d478369d6db8184e10ed6b90938284591a6a852eac1bdcbfffa4d796cba4b0","0d31fa3d3274e33cecbf702bf18445bc61d16b3a4cff759dce38fb1ad02e2496","700e353d2c6252857c26144710c12646a82a8bfe78c9ef4a644d81cf30f0635b","d26febb4886931a35a17508c5a6388e2bafc9d9e6831b6cb12a9c0d574226ab1"],close:["060f1f74ec074f50e0a07b7d1d3b43956a8659b341e7cbb37ba8a721e663d1e4","38c7ec5803789972099e455347a1029e45b28f228afc41f953724ce09f423ffc","cd65e298db7f37dbd16ac0eff9b7f30d8565510e2905c1168873021da9cd48f7","b323e7b3c8e5f4f0e839894ae17bf1d0888486cfef1f792ebce105c15eed96d4","ed7bcf5a727647ea14ee43775f820775db78c7e76c0d1398b9569c527d8c0450","f168386478fa3e74fe29b02edb1fad1d74b2aff2c3517d03bea158ab10a88baf","b88261a3eb8c2053279283bd853cd8a6c30345d8c606d0be22cb8c45c4279122","dd55ecbc155d4da05ff28ce654d6cac8d79a41631be7293f7014d2ad223709ad","6009135a200a4cd24cba3f5517b71b69025bcb3a386218bf14bb0d21a4e97ef5","f6106908b9ee7baa016006919cae3b340b48506e0f7c8eb2b076913951756f59"]};
const hash=(m:ReturnType<typeof gazelleModel>)=>createHash("sha256").update(Buffer.from(m.positions.buffer)).update(Buffer.from(m.colors.buffer)).digest("hex");
test("the exact original B9 inert curve bytes and legacy twenty model hashes are preserved",async()=>{
 const raw=await readFile(new URL("../src/generated/gazelle/gazelle-stationary-idle-curves-1374.json",import.meta.url));assert.equal(raw.length,4211);assert.equal(createHash("sha256").update(raw).digest("hex"),"e01b78bdd70699adfd2c47f4f0a59bc788ba5792b91996ffb1fda9fba8140a9c");
 for(const tier of ["hero","close"] as const)for(const [i,pose] of poses.entries()){
  assert.equal(hash(gazelleModel(tier,pose)),hashes[tier][i]);
  assert.equal(hash(gazelleModel(tier,pose,gazelleIdleAnglesAt(.6,0))),hashes[tier][i]);
  if(tier==="close"||pose!=="upright")assert.equal(hash(gazelleModel(tier,pose,gazelleIdleAnglesAt(.6))),hashes[tier][i]);
 }
});
test("continuous supplied idle curves periodic/staggered and neutral outside stationary presentation",()=>{
 const fields=["headYaw","headPitch","earLeft","earRight","tailYaw"] as const,bounds=[5.5,2.1,4,3.7,19.8];
 for(let i=0;i<=1500;i++){const a=gazelleIdleAnglesAt(i/1500);fields.forEach((k,j)=>assert(Math.abs(a[k])<=bounds[j]+1e-8));}
 for(const k of fields){assert(Math.abs(gazelleIdleAnglesAt(0)[k]-gazelleIdleAnglesAt(1)[k])<1e-12);}
 assert(gazelleIdleAnglesAt(.62+.55/7.5/2).tailYaw>12,"flick peak not lost");
 assert.notEqual(gazelleIdlePhase("Kerran/gazelle/0"),gazelleIdlePhase("Kerran/gazelle/1"));assert.equal(gazelleIdlePhase("Kerran/gazelle/0"),gazelleIdlePhase("Kerran/gazelle/0"));
 assert.equal(gazelleIdleWeight(0,true),1);assert(Math.abs(gazelleIdleWeight(.20,true)-.5)<1e-12);assert.equal(gazelleIdleWeight(.35,true),0);assert.equal(gazelleIdleWeight(0,false),0);
 for(const [tier,pose,speed,idle] of [["close","upright",0,true],["hero","walk-2",1,false],["hero","graze",0,true],["hero","upright",.35,true]] as const)assert.equal(gazelleIdlePoseKey(tier,pose,"owner",1,speed,idle,1),null);
 assert.equal(gazelleIdlePoseKey("hero","upright","owner",1,0,true,Math.PI),"gaze-45");assert.equal(gazelleIdlePoseKey("hero","upright","owner",1,0,true,-Math.PI),"gaze--45");
});
test("all finite cached near shapes preserve rooted body/legs/paws, topology, colors and existing native footprint",t=>{
 const base=gazelleModel("hero","upright"),keys=[...GAZELLE_IDLE_PHASES.flatMap((_,i)=>[`idle-${i}-1`,`idle-${i}-2`] as const),...[-45,-30,-15,15,30,45].map(d=>`gaze-${d}` as GazelleIdleKey)];
 assert.equal(keys.length,GAZELLE_IDLE_PREVIEW_LIMIT);assert.equal(keys.length,40);let maxRadius=0,maxY=0,byteTotal=0,movedTail=0,movedHead=0;
 for(const key of keys){const mesh=gazelleIdlePreviewMesh(key);assert.equal(mesh,gazelleIdlePreviewMesh(key));assert.equal(mesh.triangles,base.triangles);assert.deepEqual(mesh.colors,base.colors);byteTotal+=mesh.positions.byteLength+mesh.colors.byteLength;
  assert.deepEqual(mesh.positions.subarray(0,96*9),base.positions.subarray(0,96*9),"body untouched");
  assert.deepEqual(mesh.positions.subarray(126*9,462*9),base.positions.subarray(126*9,462*9),"all four leg meshes untouched");
  const paws=new Set<string>();for(let i=0;i<mesh.positions.length;i+=3){const [x,y,z]=mesh.positions.subarray(i,i+3);assert(Number.isFinite(x+y+z)&&y>=0);maxRadius=Math.max(maxRadius,Math.hypot(x,z));maxY=Math.max(maxY,y);if(y===0)paws.add(`${Math.sign(x)}/${Math.sign(z)}`);if(i>=96*9&&i<126*9&&mesh.positions[i]!==base.positions[i])movedTail++;if(i>=462*9&&mesh.positions[i]!==base.positions[i])movedHead++;}
  assert.equal(paws.size,4);
 }
 assert(movedTail>0&&movedHead>0);assert(maxRadius<=.9&&maxY<1.35);assert(byteTotal<1_700_000);assert.equal(gazelleIdlePreviewCacheSize(),40);assert.throws(()=>gazelleIdlePreviewMesh("idle-999-2"),/unknown/);
 for(let i=0;i<200;i++){const k=gazelleIdlePoseKey("hero","upright","seed/"+i,i/31,0,true);assert(k);gazelleIdlePreviewMesh(k);}
 assert.equal(gazelleIdlePreviewCacheSize(),40);t.diagnostic(JSON.stringify({keys:keys.length,triangles:base.triangles,maxRadius,maxY,movedTail,movedHead,byteTotal}));
});
