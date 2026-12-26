import assert from "node:assert/strict";
import test from "node:test";
import {createHash} from "node:crypto";
import {wolfAttackModel,wolfAttackCacheSize,wolfAttackPoseForState,WOLF_ATTACK_POSES,WOLF_ATTACK_CYCLE_TICKS} from "../src/wolf-attack-visual.ts";
import {wildWolfModel} from "../src/wild-wolf-model.ts";
import {createWildlifePlayerProximity,WOLF_ATTACK_WINDOW_TICKS,WOLF_ATTACK_COOLDOWN_TICKS,type WildlifeReactionContext} from "../src/wildlife-player-proximity.ts";
import {enuToPosition,greatCircleDistance,type CanonicalPosition} from "../src/planet.ts";
const digest=(m:ReturnType<typeof wildWolfModel>)=>createHash("sha256").update(Buffer.from(m.positions.buffer)).update(Buffer.from(m.colors.buffer)).digest("hex");
const old={
 hero:["0acd1a3ca3d69379af87180dd25305c0e73e26563980258a55f33dcfc59b1987","78e7e0b3c5c60bf73525c04b11195c526c06f14d9122f7d078291160473441ca","86435dd781aa4076ee5563bb429eb39f69b70eb281186645575ea11b956829e5","42ff123bf87dc37b7d600c10b49cf24ba35f9aa531e7a72343ab1bd154a8794a","31f627330078f04afdaac5fb32bba450f233f2fb6a3d776221cb11f3995271d0","5605dde775f9de58a20a9ee02e3f50bb48755c400c69c6f14a0415cbd9c9cc86"],
 close:["99ce6ff59759f0d224e78a7f0353d59f8dcede5a38a712804d57115880dd2b3d","574c11d35d045931d83fcce57072f1a14385ade0948f72de8777b4167ac63885","ab3701155308d555909909496f54bb71079937c2e4d6f8c2aeef7a4cc75b10d9","8f9cd58301feae1c1f0809a9a9826c67dc89af2288fc6087f49822c44abaf450","201aee44ef3eb2cafa40f3b616c107213d3574a066e5a69fe106aa799f0d562b","3c4e03aed1bf83b846412efaafdf8fd4c2b5d79b0fb1a93c9ef1cebcc450f22e"]
};
test("explicit actual attack gate, repeats only while authorized and preserves legacy models",()=>{
  for(const tier of ["hero","close"] as const)for(const [i,pose] of (["stand","watch","walk-a","walk-b","run-a","run-b"] as const).entries())
    assert.equal(digest(wildWolfModel(tier,pose)),old[tier][i]);
  const seq=Array.from({length:WOLF_ATTACK_CYCLE_TICKS},(_,t)=>wolfAttackPoseForState("hero","attack",true,t));
  assert.deepEqual([...new Set(seq)],WOLF_ATTACK_POSES);
  for(let t=0;t<100;t++){
    assert.equal(wolfAttackPoseForState("hero","attack",true,t),seq[t]);
    assert.equal(wolfAttackPoseForState("hero","pursue",true,t),undefined);
    for(const a of ["rest","watch","roam","return","recover"])assert.equal(wolfAttackPoseForState("hero",a,true,t),undefined);
    assert.equal(wolfAttackPoseForState("hero","pursue",false,t),undefined);
    assert.equal(wolfAttackPoseForState("close","attack",true,t),undefined);
  }
  assert.equal(wolfAttackPoseForState("hero","attack",true,-1),undefined);
  assert.equal(wolfAttackPoseForState("hero","attack",true,NaN),undefined);
});
test("actual mouth gap, body crouch/leap, six cached bounded meshes; stable root and contact footprint",t=>{
 const gaps:number[]=[],heights:number[]=[],mins:number[]=[],all=new Set<string>();
 for(const pose of WOLF_ATTACK_POSES){
   const m=wolfAttackModel(pose),p=m.positions;assert.equal(wolfAttackModel(pose),m);assert.equal(m.triangles,610);assert.equal(m.colors.length,m.triangles*12);assert(p.every(Number.isFinite));
   let radius=0,maxY=0,minY=Infinity,upper=Infinity,lower=-Infinity;
   for(let i=0;i<p.length;i+=3){
    radius=Math.max(radius,Math.hypot(p[i],p[i+2]));maxY=Math.max(maxY,p[i+1]);minY=Math.min(minY,p[i+1]);
    if(i>=450*9&&i<530*9&&p[i+2]>.41)upper=Math.min(upper,p[i+1]);
    if(i>=530*9&&i<594*9&&p[i+2]>.41)lower=Math.max(lower,p[i+1]);
   }
   assert(radius<=.637051&&radius<.65&&maxY<=.819001&&minY>=0);
   assert(m.paws.every((paw,i)=>paw[0]===wildWolfModel("hero","stand").paws[i][0]&&paw[2]===wildWolfModel("hero","stand").paws[i][2]));
   gaps.push(upper-lower);heights.push(maxY);mins.push(minY);all.add(digest(m));
 }
 assert.equal(wolfAttackCacheSize(),6);assert.equal(all.size,6);
 assert(gaps[2]>.07&&gaps[2]>gaps[3]*3&&gaps[1]>gaps[0]*2);
 assert(heights[0]<heights[5]-.05&&heights[2]>heights[0]+.08);
 assert(mins[0]===0&&mins[1]===0&&mins[2]>.07&&mins[3]>.04&&mins[4]===0&&mins[5]===0);
 t.diagnostic(JSON.stringify({gaps,heights,mins,triangles:610,cacheKeys:6,expandedVertexBytes:6*610*3*28}));
});

type Point=number[];
const sub=(a:Point,b:Point)=>a.map((v,i)=>v-b[i]);
const cross=(a:Point,b:Point)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a:Point,b:Point)=>a.reduce((s,v,i)=>s+v*b[i],0);
function inside(p:Float32Array,o:Point,start:number,end:number){
 const direction=[.173,.331,1],hits:number[]=[];
 for(let i=start*9;i<end*9;i+=9){
  const a=Array.from(p.slice(i,i+3)),b=Array.from(p.slice(i+3,i+6)),c=Array.from(p.slice(i+6,i+9)),
    e=sub(b,a),f=sub(c,a),q=cross(direction,f),det=dot(e,q);
  if(Math.abs(det)<1e-12)continue;
  const w=sub(o,a),u=dot(w,q)/det;if(u<0||u>1)continue;
  const l=cross(w,e),v=dot(direction,l)/det;if(v<0||u+v>1)continue;
  const t=dot(f,l)/det;if(t>1e-7&&!hits.some(x=>Math.abs(x-t)<1e-7))hits.push(t);
 }
 return hits.length%2===1;
}
test("actual jaw hinge and all four canine roots remain inside their parent geometry",()=>{
 for(const k of WOLF_ATTACK_POSES){
  const p=wolfAttackModel(k).positions;
  // Both posterior cap centres are inside the skull, including max gape.
  for(const t of [510,578])assert(inside(p,Array.from(p.slice(t*9,t*9+3)),390,450));
  // Every tooth face's two root vertices are inside the relevant muzzle,
  // using ray intersection parity against the actual deformed triangles.
  for(let t=594;t<610;t++){
   const lower=Math.floor((t-594)/4)%2===1;
   for(const j of lower?[0,2]:[0,1]){
    const i=t*9+j*3;
    assert(inside(p,Array.from(p.slice(i,i+3)),lower?530:450,lower?594:530));
   }
  }
 }
});

test("native accepted attack timestamps drive exactly one animation per contact; cooldown and hit events unchanged",()=>{
 const anchor:CanonicalPosition={lon:0,lat:0,elevation:10},target=enuToPosition({east:1,north:0,up:0},anchor);
 const events:number[]=[],controller=createWildlifePlayerProximity(e=>events.push(e.tick));
 const ctx:WildlifeReactionContext={player:target,step:(_,from,to)=>({...to,elevation:from.elevation}),contact:()=>true};
 assert.equal(WOLF_ATTACK_WINDOW_TICKS,11);assert.equal(WOLF_ATTACK_COOLDOWN_TICKS,58);
 const poses=new Set<string>();let first:CanonicalPosition|undefined;
 for(let tick=0;tick<1+2*(WOLF_ATTACK_WINDOW_TICKS+WOLF_ATTACK_COOLDOWN_TICKS);tick++){
  const r=controller.resolve("wolf","native-wolf/1",anchor,tick,ctx)!;
  if(r.reaction==="attack"){
   assert.equal(r.attackStartedTick,events.at(-1));assert.equal(r.moving,false);
   const pose=wolfAttackPoseForState("hero",r.reaction,true,tick-r.attackStartedTick!);assert(pose);
   if(events.length===1){poses.add(pose);first??=r.position;assert.deepEqual(r.position,first);}
  }else{
   assert.equal(r.attackStartedTick,undefined);
   assert.equal(wolfAttackPoseForState("hero",r.reaction,true,tick),undefined);
   if(events.length===1&&first)assert.deepEqual(r.position,first);
  }
 }
 assert.deepEqual([...poses],WOLF_ATTACK_POSES);
 assert.deepEqual(events,[1,1+WOLF_ATTACK_WINDOW_TICKS+WOLF_ATTACK_COOLDOWN_TICKS]);
 assert.equal(controller.evidence().attacks,2);assert(greatCircleDistance(anchor,first!)<=.162);
 const cleared=controller.resolve("wolf","native-wolf/1",anchor,200);assert(cleared?.reaction==="recover");assert.equal(cleared.attackStartedTick,undefined);
 const blocked=createWildlifePlayerProximity(()=>{throw Error("blocked contact must not attack");});
 assert.equal(blocked.resolve("wolf","blocked",anchor,0,{...ctx,step:()=>undefined,contact:()=>false}),undefined);
});
