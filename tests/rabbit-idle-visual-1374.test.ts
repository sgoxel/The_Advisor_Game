import assert from "node:assert/strict";
import test from "node:test";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {parseGlb,type AssetMesh} from "../src/asset-meshes.ts";
import {RABBIT_IDLE_VARIANTS,RABBIT_HERO_VISUAL_POSES,rabbitVisualPoseForState,rabbitVisualMesh,rabbitVisualBase} from "../src/rabbit-idle-visual.ts";
import {RABBIT_POSES,rabbitPoseMesh} from "../src/rabbit-pose.ts";
import {WOLF_ROUTE_RADIUS_M} from "../src/wild-wolf-pack.ts";
const hashes={hero:["30e658bc95f60234a626bff2188b446933200060b403ab1a0c87b9d53375f137","f4ed2009fa8f8971b133895389e8e00fb12df434428bc6b93b60148f6215294f"],close:["19316f314c84d2f9a7291bc67f01ff5503f0dbe838131eea7b4bd8c2aa19d45a","cf397889b2f7092cdaa770d53a489b860e400b028a104645324b9323fdaabafa"]};
function load(tier:"hero"|"close"){
 return parseGlb(Uint8Array.from(readFileSync(new URL("../src/models/rabbit_"+tier+".glb",import.meta.url))).buffer);
}
const digest=(m:AssetMesh)=>createHash("sha256").update(Buffer.from(m.positions.buffer)).update(Buffer.from(m.indices.buffer)).update(Buffer.from(m.colors.buffer)).digest("hex");
test("hero only: explicit feeding phase, not uncertified home forage, travel or proximity reaction",()=>{
 const code="ADVISOR-0126-ALDERWICK/rabbit/1";
 for(const phase of ["home","outbound","inbound","feeding"] as const)for(const action of ["rest","forage"] as const){
  const state={code,phase,action},stock=phase==="outbound"||phase==="inbound"?"rest":action;
  const seq=Array.from({length:180},(_,t)=>rabbitVisualPoseForState(state,t,"hero",true));
  assert.deepEqual(seq,Array.from({length:180},(_,t)=>rabbitVisualPoseForState(state,t,"hero",true)));
  for(let t=0;t<180;t++){assert.equal(rabbitVisualPoseForState(state,t,"close",true),stock);assert.equal(rabbitVisualPoseForState(state,t,"hero",false),stock);}
  if(phase==="feeding"&&action==="forage")assert.deepEqual(new Set(seq),new Set(["forage","nibble-up","nibble-down"]));
  else if(phase==="home"&&action==="rest")assert.deepEqual(new Set(seq),new Set(["idle-left","idle-centre","idle-right"]));
  else assert.deepEqual(new Set(seq),new Set([stock]));
 }
 const state={code,phase:"home",action:"rest"} as const;
 assert.notDeepEqual(Array.from({length:180},(_,t)=>rabbitVisualPoseForState(state,t,"hero",true)),
 Array.from({length:180},(_,t)=>rabbitVisualPoseForState({...state,code:code+"2"},t,"hero",true)));
 assert.equal(rabbitVisualPoseForState(state,-1,"hero",true),"rest");
 assert.equal(rabbitVisualPoseForState(state,NaN,"hero",true),"rest");
 assert.equal(new Set(RABBIT_HERO_VISUAL_POSES).size,7);
});
function normal(p:Float32Array,a:number,b:number,c:number){
 const u=b*3,v=c*3,w=a*3;
 const x=p[u]-p[w],y=p[u+1]-p[w+1],z=p[u+2]-p[w+2],d=p[v]-p[w],e=p[v+1]-p[w+1],f=p[v+2]-p[w+2];
 return [y*f-z*e,z*d-x*f,x*e-y*d];
}
test("exact baked native assets: original digests, feet, envelope and topology retained",t=>{
 for(const tier of ["hero","close"] as const){const m=load(tier);for(const [i,pose] of RABBIT_POSES.entries()){assert.equal(digest(rabbitVisualMesh(m,pose)),hashes[tier][i]);assert.deepEqual(rabbitVisualMesh(m,pose),rabbitPoseMesh(m,pose));}}
 const m=load("hero"),all=new Set<string>(),motion=[];
 for(const pose of RABBIT_IDLE_VARIANTS){
  const q=rabbitVisualMesh(m,pose),base=rabbitPoseMesh(m,rabbitVisualBase(pose));
  assert.equal(q.triangles,850);assert.equal(q.indices,m.indices);assert.equal(q.colors,m.colors);
  const p=q.positions,b=base.positions;let maxY=0,maxR=0,support=0,changed=0,earMax=0,muzzleMax=0,minDot=1;const duplicates=new Map<string,string>();
  for(let i=0;i<p.length;i+=3){
   const [x,y,z]=p.subarray(i,i+3);assert([x,y,z].every(Number.isFinite));
   const old=m.positions.subarray(i,i+3),delta=Math.hypot(x-b[i],y-b[i+1],z-b[i+2]);
   assert(y>=0);maxY=Math.max(maxY,y);maxR=Math.max(maxR,Math.hypot(x,z));
   if(old[1]<=.105){assert.deepEqual(p.subarray(i,i+3),old);support++;}
   if(delta>1e-6)changed++;
   if(old[1]>.36)earMax=Math.max(earMax,delta);
   if(old[2]>.19)muzzleMax=Math.max(muzzleMax,delta);
   const key=Array.from(old).join(","),value=[x,y,z].join(",");if(duplicates.has(key))assert.equal(duplicates.get(key),value);else duplicates.set(key,value);
  }
  for(let i=0;i<m.indices.length;i+=3){
   const [a,c,d]=m.indices.subarray(i,i+3),n=normal(b,a,c,d),r=normal(p,a,c,d);
   const norm=Math.hypot(...n)*Math.hypot(...r);if(norm<1e-14)continue;
   const dot=(n[0]*r[0]+n[1]*r[1]+n[2]*r[2])/norm;
   minDot=Math.min(minDot,dot);assert(dot>0,"no face orientation flips");
  }
  assert(maxR<WOLF_ROUTE_RADIUS_M&&maxR<.252&&maxY<.458);assert(support===433&&changed>100);
  if(pose.startsWith("nibble"))assert(muzzleMax>.005&&muzzleMax<.02);
  if(pose==="idle-left"||pose==="idle-right")assert(earMax>.009&&earMax<.025);
  all.add(digest(q));motion.push({pose,maxR,maxY,support,changed,earMax,muzzleMax,minDot});
 }
 assert.equal(all.size,5);t.diagnostic(JSON.stringify(motion));
});

test("scene admission and lifetime: stationary nearby heroes, stock tier counts, bounded lazy cache",()=>{
 const s=readFileSync(new URL("../src/rabbit-scene.ts",import.meta.url),"utf8");
 assert.match(s,/if\(existing\)return existing;\s*const matrices = new Float32Array\(RABBIT_VISIBLE_LIMIT \* 16\)/);
 assert.match(s,/const close=pose==="rest"\|\|pose==="forage"\?meshFor\("close",cpu\[1\]\):undefined/);
 assert.match(s,/for\(const pose of RABBIT_POSES\)batchFor\(pose\)/);
 assert.match(s,/const canAnimate=wanted==="hero"&&!reactions.has\(rabbit.code\)&&greatCircleDistance\(point,rabbit.position\)<20/);
 assert.match(s,/const relative=canAnimate&&rabbit.phase==="home"&&rabbit.action==="rest"\?gaze\?\.\(rabbit\):undefined/);
 assert.match(s,/return rabbitVisualPoseForState\(rabbit,tick,wanted,canAnimate,relative\)/);
 assert.match(s,/const batch = batchFor\(actions\[i\]\)/);
 assert.match(s,/if\(batch.tiers.close\)\{\s*batch.tiers.close.entity.enabled=close>0;\s*batch.tiers.close.instance.instancingCount=close/);
 assert.match(s,/batch.tiers.hero.mesh.destroy\(\);batch.tiers.close\?\.mesh.destroy\(\);\s*batch.buffer.destroy\(\)/);
 assert.match(s,/if\(rabbitVisualBase\(pose\)==="rest"\)rest\+=count;else forage\+=count/);
});

test("clockwise actual target quantizes to the correct opposite local yaw without hijacking legacy movements",()=>{
 const state={code:"native-rabbit/1",phase:"home",action:"rest"} as const;
 for(let t=0;t<180;t++){
  assert.equal(rabbitVisualPoseForState(state,t,"hero",true,.11),"idle-left");
  assert.equal(rabbitVisualPoseForState(state,t,"hero",true,-.11),"idle-right");
  assert.equal(rabbitVisualPoseForState(state,t,"hero",true,0),"idle-centre");
  assert.equal(rabbitVisualPoseForState(state,t,"hero",true,.02),"idle-centre");
  assert.equal(rabbitVisualPoseForState(state,t,"hero",true,NaN),rabbitVisualPoseForState(state,t,"hero",true));
  assert.equal(rabbitVisualPoseForState(state,t,"hero",false,.11),"rest");
  assert.equal(rabbitVisualPoseForState(state,t,"close",true,.11),"rest");
  for(const phase of ["home","outbound","inbound","feeding"] as const){
   const other={...state,phase,action:"forage"} as const;
   assert.equal(rabbitVisualPoseForState(other,t,"hero",true,.11),rabbitVisualPoseForState(other,t,"hero",true));
  }
 }
 // Exact baked muzzle: choose maximal raw forward vertex, confirm the
 // transformed head turns toward the world clockwise/right direction
 // for four distinct body headings. Native yaw = pi - heading.
 const mesh=load("hero"),source=mesh.positions;let index=0;
 for(let i=0;i<source.length;i+=3)if(source[i+2]>source[index+2])index=i;
 for(const radians of [.11,-.11]){
  const p=rabbitVisualMesh(mesh,rabbitVisualPoseForState(state,0,"hero",true,radians)).positions;
  const dx=p[index]-source[index],dz=p[index+2]-source[index+2];
  for(const heading of [0,Math.PI/2,Math.PI,-Math.PI/2]){
   const yaw=Math.PI-heading,x=Math.cos(yaw)*dx+Math.sin(yaw)*dz,z=-Math.sin(yaw)*dx+Math.cos(yaw)*dz;
   const clockwise=x*Math.cos(heading)+z*Math.sin(heading);
   assert(clockwise*Math.sign(radians)>.015);
  }
 }
});
