import assert from "node:assert/strict";
import {test} from "node:test";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {pigeonModel,pigeonPerchVisual,PIGEON_PERCH_KEYS,type PigeonPose,type PigeonTier} from "../src/pigeon-model.ts";

const bounds=(a:Float32Array,k:number)=>{
  const x=Array.from(a).filter((_,i)=>i%3===k);
  return {min:Math.min(...x),max:Math.max(...x)};
};
test("authored meshes stay metric, fit both detail budgets and place feet on contact plane",()=>{
  const poses:PigeonPose[]=["perch","up","level","down","brake"];
  for(const pose of poses){
    const hero=pigeonModel("hero",pose),close=pigeonModel("close",pose);
    assert.ok(hero.triangles>close.triangles && hero.triangles<650 && close.triangles<320);
    for(const m of [hero,close]){
      const y=bounds(m.positions,1),z=bounds(m.positions,2);
      assert.ok(y.min>=0 && y.max<.34);
      if(pose==="perch"||pose==="brake")assert.equal(y.min,0);
      assert.ok(z.max-z.min>.34 && z.max-z.min<.41);
      assert.equal(m.colors.length,m.triangles*12);
      assert.ok(m.positions.every(Number.isFinite));
    }
  }
});

test("folded, upstroke, downstroke and brake meshes have distinct silhouettes",()=>{
  for(const tier of ["hero","close"] as PigeonTier[]){
    const up=pigeonModel(tier,"up"),level=pigeonModel(tier,"level"),
      down=pigeonModel(tier,"down"),perch=pigeonModel(tier,"perch"),brake=pigeonModel(tier,"brake");
    assert.ok(bounds(level.positions,0).max>.31);
    assert.ok(bounds(perch.positions,0).max<.08);
    assert.ok(bounds(up.positions,1).max>bounds(level.positions,1).max+.12);
    assert.ok(bounds(down.positions,1).min<bounds(level.positions,1).min-.02);
    assert.ok(bounds(brake.positions,2).min<bounds(down.positions,2).min);
  }
});

const stockHashes={
 hero:["f35b424891868dcee712c9ee026654fd598499b064b61fb5b119ac51b92a4b44","a98d602a0f7ba82fe666a3ea2d2e6f37b9feccc33270f228e0a9b3c03e3a486b","de28be11e3cde3b06f4553056d3edf6eea39a9aecda1cbfdb325c8ac43024217","8702ca1068d9edf48c646fa8e8066230c93d75b4e396200db30c891695f30e5a","414cd46d91399f3d275fd26f649cb6e487d951ea87f53fd7d1da1f9e3d907c58"],
 close:["08ace6c74be9b95de953d254f264ccd6dc4d3ac7436b91e3aa71ac2b5261f658","b0a7d5a7618d5bcf8cb210e090fe5954776dab906289c1b3ad4f6675553c6d81","f8f373d67b1d1f653bfccc6bab427acd1d529cfc84b14ce8f561106601bad560","873c5dc03209ce48ad6d313b5fa571e7c7e9272673fa980c7c0b80290ef2b8da","1fc1d66ecdcacfd638628c0d314a511de5c59c9483256e70afa7f3d7f89d39ae"]
};
const digest=(m:ReturnType<typeof pigeonModel>)=>createHash("sha256").update(Buffer.from(m.positions.buffer)).update(Buffer.from(m.colors.buffer)).digest("hex");
function radius(a:Float32Array){let max=0;for(let i=0;i<a.length;i+=3)max=Math.max(max,Math.hypot(a[i],a[i+2]));return max;}
function normal(a:Float32Array,i:number){
 const x=a[i+3]-a[i],y=a[i+4]-a[i+1],z=a[i+5]-a[i+2],u=a[i+6]-a[i],v=a[i+7]-a[i+1],w=a[i+8]-a[i+2];
 return [y*w-z*v,z*u-x*w,x*v-y*u];
}
test("five shared near perch shapes preserve exact stock flight geometry and contact bounds",t=>{
 for(const tier of ["hero","close"] as const)(["perch","up","level","down","brake"] as const).forEach((pose,i)=>{
  assert.equal(digest(pigeonModel(tier,pose)),stockHashes[tier][i]);
 });
 const old=pigeonModel("hero","perch"),base=old.positions,hashes=new Set<string>();
 const summary=[];
 for(const pose of PIGEON_PERCH_KEYS){
  const m=pigeonModel("hero",pose),p=m.positions;assert.equal(m.triangles,616);assert.deepEqual(m.colors,old.colors);
  assert.equal(digest(pigeonModel("close",pose)),stockHashes.close[0]);
  assert.equal(radius(p),radius(base));assert(bounds(p,0).max<=bounds(base,0).max&&bounds(p,0).min>=bounds(base,0).min);
  assert.deepEqual(bounds(p,1),bounds(base,1));assert.equal(bounds(p,2).min,bounds(base,2).min);assert(bounds(p,2).max<=bounds(base,2).max);
  let support=0,headMotion=0,bodyMotion=0,wingMotion=0,minDot=1;
  for(let i=0;i<p.length;i+=3){
   if(base[i+1]<=.08){assert.deepEqual(p.subarray(i,i+3),base.subarray(i,i+3));support++;}
   const d=Math.hypot(p[i]-base[i],p[i+1]-base[i+1],p[i+2]-base[i+2]);
   if(base[i+1]>.2&&base[i+2]>.09)headMotion=Math.max(headMotion,d);
   if(base[i+1]>.08&&base[i+1]<.18&&base[i+2]<.06)bodyMotion=Math.max(bodyMotion,d);
   if(Math.abs(base[i])>.055&&base[i+2]<-.04)wingMotion=Math.max(wingMotion,d);
  }
  for(let i=0;i<p.length;i+=9){const n=normal(base,i),r=normal(p,i),norm=Math.hypot(...n)*Math.hypot(...r);
   if(norm<1e-14)continue;const dot=(n[0]*r[0]+n[1]*r[1]+n[2]*r[2])/norm;minDot=Math.min(minDot,dot);assert(dot>0);}
  assert.equal(support,620);assert(bodyMotion>.00075&&bodyMotion<.008);
  if(pose.includes("look"))assert(headMotion>.012&&headMotion<.04);
  if(pose.includes("settle"))assert(wingMotion>.003&&wingMotion<.008);
  summary.push({pose,support,headMotion,bodyMotion,wingMotion,minDot});hashes.add(digest(m));
 }
 assert.equal(hashes.size,5);t.diagnostic(JSON.stringify(summary));
});
test("stationary perch attention uses real clockwise heading and no extra keys",()=>{
 const seq=(id:string)=>Array.from({length:480},(_,i)=>pigeonPerchVisual("hero",id,i,true));
 assert.deepEqual(seq("native/1"),seq("native/1"));assert.notDeepEqual(seq("native/1"),seq("native/2"));assert.equal(new Set(seq("native/1")).size,5);
 for(let i=0;i<80;i++){
  assert.equal(pigeonPerchVisual("close","native/1",i,true,.4),"perch");
  assert.equal(pigeonPerchVisual("hero","native/1",i,false,.4),"perch");
  assert.equal(pigeonPerchVisual("hero","native/1",i,true,0),"perch-centre");
  assert.equal(pigeonPerchVisual("hero","native/1",i,true,.4),"perch-look-right");
  assert.equal(pigeonPerchVisual("hero","native/1",i,true,-.4),"perch-look-left");
  assert.equal(pigeonPerchVisual("hero","native/1",i,true,NaN),pigeonPerchVisual("hero","native/1",i,true));
 }
 const base=pigeonModel("hero","perch").positions;let tip=0;
 for(let i=0;i<base.length;i+=3)if(base[i+2]>base[tip+2])tip=i;
 for(const relative of [.4,-.4]){
  const p=pigeonModel("hero",pigeonPerchVisual("hero","native/1",0,true,relative)).positions,dx=p[tip]-base[tip],dz=p[tip+2]-base[tip+2];
  for(const heading of [0,Math.PI/2,Math.PI,-Math.PI/2]){
   const yaw=Math.PI-heading,x=Math.cos(yaw)*dx+Math.sin(yaw)*dz,z=-Math.sin(yaw)*dx+Math.cos(yaw)*dz;
   assert((x*Math.cos(heading)+z*Math.sin(heading))*Math.sign(relative)>.015);
  }
 }
 const s=readFileSync(new URL("../src/pigeon-preview.ts",import.meta.url),"utf8"),scene=readFileSync(new URL("../src/pigeon-scene.ts",import.meta.url),"utf8");
 assert.match(s,/pose==="perch"&&tier==="hero"&&view!==undefined&&greatCircleDistance\(view,s.position\)<12/);
 assert.match(s,/const visualPose=near\?pigeonPerchVisual\(tier,s.code,tick,true,gaze\?\.\(s\)\):pose/);
 assert.match(s,/slot.item.mesh=visual;slot.item.setCustomAabb\(visual.aabb\)/);
 assert.match(scene,/preview.update\(current,current!==null,tick,tier,actual,sourceToLonLat\(x,z\),gaze\)/);
});
