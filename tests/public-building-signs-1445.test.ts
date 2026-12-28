import assert from "node:assert/strict";
import test from "node:test";
import {Worker,isMainThread,parentPort,workerData} from "node:worker_threads";
import {readFile} from "node:fs/promises";
import type {TileGeometry} from "../src/geometry-core.ts";
const cases=[
 {seed:"ADVISOR-0126-ALDERWICK",sites:[{name:"The Hungry Pony",x:-49741.55308581757,z:11597.482725063695},{name:"Anvil of Reed",x:-48948.09578281478,z:11613.728599510843},{name:"Gar Keep",x:-44907.05476478573,z:15098.24239143859}]},
 {seed:"ADVISOR-0126-KERRAN",sites:[{name:"The Silver Barrel",x:-37448.67169055249,z:20919.804050838473}]},
] as const;
if(isMainThread){
 for(const fixture of cases)test("actual "+fixture.seed+" native public wall plates and stable names",async t=>{
   const worker=new Worker(new URL(import.meta.url),{workerData:fixture});
   const receipt=await new Promise((resolve,reject)=>{worker.once("message",resolve);worker.once("error",reject);worker.once("exit",code=>{if(code!==0)reject(Error("worker "+code));});});t.diagnostic(JSON.stringify(receipt));
 });
}else{
 const fixture=workerData as typeof cases[number];(globalThis as {__ADVISOR_SEED__?:string}).__ADVISOR_SEED__=fixture.seed;
 const [{featuresFor,WORLD_SEED},{inspectionTile},{nativePublicBuildingSigns,selectPublicSigns,publicSignGeometry,PUBLIC_SIGN_LIMIT,PUBLIC_SIGN_ATLAS_BYTES,PUBLIC_SIGN_HEIGHT_M},{sourceUnitsPerMetreAt},{wrapSourceX},{LocalRenderFrame}]=await Promise.all([import("../src/world.ts"),import("../src/inspection-view.ts"),import("../src/public-building-signs.ts"),import("../src/physical-scale.ts"),import("../src/planet.ts"),import("../src/render-frame.ts")]);
 assert.equal(WORLD_SEED,fixture.seed);const saved=globalThis.fetch,self=Object.getOwnPropertyDescriptor(globalThis,"self");
 type Packet={data?:TileGeometry;error?:string};let packet:Packet|undefined;
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(p:Packet){packet=p;}}});
 globalThis.fetch=async input=>{const url=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);if(url.protocol!=="file:")throw Error("offline native");return new Response(await readFile(url));};
 const receipts=[];
 try{
  const {renderTileJob}=await import("../src/tile-render-worker.ts");
  for(const site of fixture.sites){
   const tile=inspectionTile(site.x,site.z)!;const features=featuresFor(tile),f=features.find(f=>f.name===site.name||f.kind==="service"&&f.service==="blacksmith"&&Math.hypot(f.x-site.x,f.z-site.z)<1e-7);assert(f,JSON.stringify({site,features:features.map(f=>[f.name,f.kind,f.x,f.z])}));
   packet=undefined;await renderTileJob({tile,kind:"detail",includeResidenceInteriorSources:true},performance.now());const p=packet as Packet|undefined;assert(p?.data,p?.error);
   const g=p.data.structures;
   const rows=nativePublicBuildingSigns(fixture.seed,tile,7,features,g),row=rows.find(r=>r.owner===f.code);
   assert(row,JSON.stringify({site,owner:f.code,name:f.name,rows,indices:g.indices.length,serviceEntrance:f.serviceEntrance}));
   assert.equal(row.name,f.name);assert.equal(row.serial,7);assert.equal(row.tileKey,tile.key);assert.equal(row.seed,fixture.seed);assert.equal(row.height,PUBLIC_SIGN_HEIGHT_M);
   assert(row.y-row.height/2>f.y+(f.serviceEntrance?.height??2.35)+.10);
   assert.deepEqual(nativePublicBuildingSigns(fixture.seed,tile,7,features,g),rows);
   assert.equal(nativePublicBuildingSigns("OTHER",tile,7,features,g).length,0);
   assert.equal(nativePublicBuildingSigns(fixture.seed,tile,0,features,g).length,0);
   assert.equal(nativePublicBuildingSigns(fixture.seed,{...tile,size:8},7,features,g).length,0);
   assert.equal(nativePublicBuildingSigns(fixture.seed,tile,7,[{...f,kind:"residence",label:"house"}],g).length,0);
   assert.equal(nativePublicBuildingSigns(fixture.seed,tile,7,[{...f,fpsSupplement:true}],g).length,0);
   assert.equal(nativePublicBuildingSigns(fixture.seed,tile,7,[f],{positions:g.positions,indices:new Uint32Array()}).length,0);
   const u=sourceUnitsPerMetreAt(row.z),outside={x:wrapSourceX(row.x+Math.sin(row.yaw)*6*u.x),z:row.z+Math.cos(row.yaw)*6*u.z},
    inside={x:wrapSourceX(row.x-Math.sin(row.yaw)*6*u.x),z:row.z-Math.cos(row.yaw)*6*u.z};
   assert(selectPublicSigns(rows,outside).some(r=>r.id===row.id));assert(!selectPublicSigns(rows,inside).some(r=>r.id===row.id));
   const oversubscribed=Array.from({length:30},(_,i)=>({...row,id:row.id+i}));assert.equal(selectPublicSigns(oversubscribed,outside).length,PUBLIC_SIGN_LIMIT);
   assert(PUBLIC_SIGN_ATLAS_BYTES<=524288);
   const batch=publicSignGeometry(oversubscribed,new LocalRenderFrame(row.x,row.z));
   assert.equal(batch.indices.length/3,PUBLIC_SIGN_LIMIT*10);
   assert(batch.positions.every(Number.isFinite)&&batch.normals.every(Number.isFinite)&&batch.uvs.every(u=>Number.isFinite(u)&&u>=0&&u<=1));
   assert.equal(batch.positions.length,batch.normals.length);assert.equal(batch.uvs.length/2,batch.positions.length/3);
   assert(batch.indices.every(i=>i>=0&&i<batch.positions.length/3));
   for(let i=0;i<batch.indices.length;i+=3){const [a,b,c]=batch.indices.slice(i,i+3).map(k=>batch.positions.slice(k*3,k*3+3));const u=b.map((v,j)=>v-a[j]),v=c.map((x,j)=>x-a[j]),cross=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],normal=batch.normals.slice(batch.indices[i]*3,batch.indices[i]*3+3);assert(cross.reduce((sum,x,j)=>sum+x*normal[j],0)>0,"actual panel face winding matches its outward normal");}
   receipts.push({name:row.name,role:row.role,tile:row.tileKey,wallIndex:row.wallIndex,owner:row.owner,position:{x:row.x,y:row.y,z:row.z},yaw:row.yaw,atlasBytes:PUBLIC_SIGN_ATLAS_BYTES});
  }
 }finally{globalThis.fetch=saved;if(self)Object.defineProperty(globalThis,"self",self);else Reflect.deleteProperty(globalThis,"self");}
 parentPort!.postMessage(receipts);
}
