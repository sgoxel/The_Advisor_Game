import assert from "node:assert/strict";
import test from "node:test";
import {createHash} from "node:crypto";
import * as pc from "playcanvas";
import {wildDuckModel,type DuckVisualKey} from "../src/wild-duck-model.ts";
import {createWildDuckPreview,duckStationaryVisualKey,DUCK_VISUAL_MAX_MESHES,DUCK_VISUAL_SAMPLE_MS} from "../src/wild-duck-preview.ts";
import {seededWildDuckRaftForLake} from "../src/world-wild-ducks.ts";
import {wildDucksAt,type WildDuckState} from "../src/wild-duck-raft.ts";
import {macroLakes} from "../src/macro-geography.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import {greatCircleDistance,lonLatToSource} from "../src/planet.ts";
import {tickAtLocalTime} from "../src/clock.ts";
const hash=(m:ReturnType<typeof wildDuckModel>)=>createHash("sha256").update(Buffer.from(m.positions.buffer)).update(Buffer.from(m.colors.buffer)).digest("hex");

test("stock six duck meshes byte-identical; four matching hero station variants keep the entire waterline and body",t=>{
 const stock={hero:["4cea64ef27e16008c84dda157576e0c8e3fa88af5da997f03519ac5339dffd10","6f4c846bff3efdb5b42439b618622231fa665c21cc321bd2429a53e5e523d433","f857c88deabb31b80d5ab4fca78289c64391d3f5aa067ed53986268a04c721c3"],close:["bf21c771708f195b2c4a0a9831544cb29a5cae7bb352a715de456cc6c87e2fb1","c9fc1329162e1149263a690e58099bbe735aa266375257bd4c59cac17aef9e41","ca76a49503ae6b59e9c27b25a5f0cabc60e3571489d6280ba45573af9e5f109a"]};
 const keys=["dabble-dip","dabble-lift","preen-nuzzle","preen-release"] as const;
 assert.equal(keys.length,DUCK_VISUAL_MAX_MESHES);const billBounds:Record<string,number[]>={};
 for(const tier of ["hero","close"] as const)for(const [i,action] of (["swim","dabble","preen"] as const).entries()){
  const base=wildDuckModel(tier,action);assert.equal(hash(base),stock[tier][i]);
  for(const key of keys){
   const mesh=wildDuckModel(tier,action,key);
   if(tier!=="hero"||!key.startsWith(action+"-")){assert.equal(hash(mesh),hash(base));continue;}
   assert.equal(mesh.triangles,704);assert.deepEqual(mesh.colors,base.colors);
   assert.deepEqual(mesh.positions.subarray(0,6*64*9),base.positions.subarray(0,6*64*9),"same root, hull, wings, tail and waterline");
   assert.notEqual(hash(mesh),hash(base));
   const ys=[];for(let j=8*64*9+1;j<9*64*9;j+=3)ys.push(mesh.positions[j]);
   billBounds[key]=[Math.min(...ys),Math.max(...ys)];
   for(let j=0;j<mesh.positions.length;j+=3){
    const [x,y,z]=mesh.positions.subarray(j,j+3);assert(Number.isFinite(x+y+z)&&y>=-.09&&y<=.36&&Math.hypot(x,z)<.43);
   }
  }
 }
 assert(billBounds["dabble-dip"][0]<-.02&&billBounds["dabble-lift"][0]>0,"genuine feeding bill dips through then lifts above water");
 assert(billBounds["preen-nuzzle"][0]<billBounds["preen-release"][0]);t.diagnostic(JSON.stringify(billBounds));
});
test("real existing lake-2 native phase permits four hero keys only on actual stationary wet endpoints",()=>{
 const raft=seededWildDuckRaftForLake(macroLakes[2].code)!;
 assert(raft);const keys=new Set<DuckVisualKey>();let dabble=0,preen=0,swim=0;
 for(let second=0;second<120;second++){
  const tick=tickAtLocalTime(3,second,raft.shore.lon),states=wildDucksAt(raft,tick),next=wildDucksAt(raft,tick+1);
  for(const [i,a] of states.entries()){
   assert.equal(a.position.elevation,raft.waterElevation);
   for(let f=0;f<10;f++){
    const q=second+f*DUCK_VISUAL_SAMPLE_MS/1000,k=duckStationaryVisualKey("hero",a.action,a.code,q);
    assert.equal(duckStationaryVisualKey("close",a.action,a.code,q),undefined);
    if(a.action==="swim"){swim++;assert.equal(k,undefined);}
    else{assert(k&&k.startsWith(a.action+"-"));keys.add(k);if(a.action==="dabble")dabble++;else preen++;
      if(next[i].action===a.action)assert(greatCircleDistance(a.position,next[i].position)<1e-7);}
   }
  }
 }
 assert(dabble&&preen&&swim);assert.equal(keys.size,4);
});

test("CPU null device: actual duck entity and MeshInstance retained across native dabble, preen, swim and LOD; cached mesh survives retirement",t=>{
 // Actual PlayCanvas null device exercises entity/mesh lifecycle only, not a render or GPU benchmark.
 const canvas={width:1,height:1,id:"native-duck-null-test"} as HTMLCanvasElement;
 const device=new pc.NullGraphicsDevice(canvas),app=new pc.AppBase(canvas),options=new pc.AppOptions();
 options.graphicsDevice=device;options.componentSystems=[pc.RenderComponentSystem];app.init(options);
 t.after(()=>app.destroy());
 let now=1000;t.mock.method(performance,"now",()=>now);
 const raft=seededWildDuckRaftForLake(macroLakes[2].code)!;assert(raft);
 const start=lonLatToSource(raft.shore.lon,raft.shore.lat),frame=new LocalRenderFrame(start.x,start.z);
 const preview=createWildDuckPreview(app,app.root,frame),root=app.root.findByName("Wild fauna: duck preview") as pc.Entity;
 const one=raft.members[0].code,time=(s:number)=>tickAtLocalTime(3,s,raft.shore.lon);
 const native=new Map<WildDuckState["action"],number>();
 for(let s=0;s<120;s++){const a=wildDucksAt(raft,time(s)).find(a=>a.code===one)!;if(!native.has(a.action))native.set(a.action,time(s));}assert.equal(native.size,3);
 const tick=native.get("dabble")!,states=wildDucksAt(raft,tick);preview.update(raft,true,tick,"hero");
 const e=root.findByName(one) as pc.Entity,draw=e.render!.meshInstances[0],serial=preview.evidence().find(x=>x.code===one)?.entitySerial;
 assert(e&&draw&&serial);
 const firstMesh=draw.mesh,firstRoot=e.getLocalPosition().clone(),before=preview.evidence().find(x=>x.code===one)!;
 now+=800;preview.update(raft,true,tick,"hero");
 assert.equal(root.findByName(one),e);assert.equal(e.render!.meshInstances[0],draw);
 assert.equal(preview.evidence().find(x=>x.code===one)?.entitySerial,serial);assert.notEqual(draw.mesh,firstMesh);
 assert(e.getLocalPosition().equals(firstRoot));assert.deepEqual(preview.evidence().find(x=>x.code===one)!.position,before.position);
 for(const pose of ["preen","swim","dabble"] as const){
  const at=native.get(pose)!;preview.update(raft,true,at,"hero");
  assert.equal(root.findByName(one),e);assert.equal(e.render!.meshInstances[0],draw);
  const got=preview.evidence().find(x=>x.code===one)!;assert.equal(got.action,pose);assert.equal(got.entitySerial,serial);
  assert.deepEqual(got.position,wildDucksAt(raft,at).find(x=>x.code===one)!.position);
  if(pose==="swim")assert.equal(got.visualKey,undefined);
 }
 preview.update(raft,true,tick,"close");assert.equal(root.findByName(one),e);
 assert.equal(e.render!.meshInstances[0],draw);assert(preview.evidence().every(a=>a.visualKey===undefined));
 preview.update(raft,true,tick,"hero");
 const cached=draw.mesh;assert(cached?.vertexBuffer);
 // Pure compositor empty-roster control; no claim native ducks disappear.
 preview.update(raft,true,tick+1,"hero",[]);
 assert.equal(root.findByName(one),null);assert(cached.vertexBuffer&&cached.refCount===1);
 preview.update(raft,true,tick,"hero",states);const revived=root.findByName(one) as pc.Entity;
 assert(revived&&revived!==e);assert.equal(revived.render!.meshInstances[0].mesh,cached);
 const metrics=preview.visualEvidence();assert(metrics.meshSwaps>0&&metrics.modelsCached<=10);
 assert.equal(metrics.retired,raft.members.length);assert.equal(metrics.created,raft.members.length*2);
 t.diagnostic(JSON.stringify(metrics));
});
