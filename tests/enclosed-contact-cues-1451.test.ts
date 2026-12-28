import assert from "node:assert/strict";
import test from "node:test";
import {Worker,isMainThread,parentPort,workerData} from "node:worker_threads";
const sites=[
 {seed:"ADVISOR-0126-ALDERWICK",name:"Greyfield Tower",x:-47536.73124403151,z:10112.624961004529},
 {seed:"ADVISOR-0126-KERRAN",name:"Ald Keep",x:-41095.43418933238,z:15684.01326951478}
] as const;
if(isMainThread){
 test("whole contact polygon requires exact upward coplanar native triangle coverage",async()=>{
  const {exactContactPlane}=await import("../src/enclosed-contact-cues.ts");
  const outer=[[0,0],[1,0],[1,1],[0,1]] as const;
  const a={p:[[0,0],[1,0],[1,1]] as const,height:.035},b={p:[[0,0],[1,1],[0,1]] as const,height:.035};
  assert.equal(exactContactPlane(outer,[a,b]),.035);
  assert.equal(exactContactPlane(outer,[a]),undefined,"hole rejected");
  assert.equal(exactContactPlane(outer,[a,b,a]),undefined,"overlapping support rejected");
  assert.equal(exactContactPlane(outer,[a,a]),undefined,"overlap cannot cancel a hole");
  assert.equal(exactContactPlane(outer,[a,{...b,height:.05}]),undefined,"different stairs/treads rejected");
 });
 for(const site of sites)test("actual "+site.name+" native static room contact cues",async t=>{
  const w=new Worker(new URL(import.meta.url),{workerData:site});
  const result=await new Promise<unknown>((resolve,reject)=>{w.once("message",resolve);w.once("error",reject);w.once("exit",n=>{if(n)reject(Error("worker exit "+n))});});t.diagnostic(JSON.stringify(result));
 });
}else{
 const site=workerData as typeof sites[number];Object.assign(globalThis,{__ADVISOR_SEED__:site.seed});
 const [{featuresFor,finalSurfaceAt},{inspectionTile},{buildTile},{buildResidenceTileShell},{residenceDressingRooms},{createKeepFloorDressing},{residenceContactPatches,CONTACT_ALPHA,CONTACT_INNER_ALPHA,CONTACT_SOFT_ALPHA,CONTACT_SOFT_INNER_ALPHA,CONTACT_LIMIT,CONTACT_SECTORS},{LocalRenderFrame}]=await Promise.all([
  import("../src/world.ts"),import("../src/inspection-view.ts"),import("../src/geometry.ts"),import("../src/residence-tile-shell.ts"),import("../src/residence-dressing-stream.ts"),import("../src/keep-floor-dressing.ts"),import("../src/enclosed-contact-cues.ts"),import("../src/render-frame.ts")]);
 const tile=inspectionTile(site.x,site.z)!;const feature=featuresFor(tile).find(q=>q.name===site.name&&q.kind==="keep");assert(feature);
 const exterior=buildTile(tile,{skipBaseTerrain:true,includeResidenceInteriorSources:true}),source=exterior.residenceInteriorSources?.find(s=>s.interiorId===feature.code);assert(source?.chateauInteriorPilot);
 const ground=(d:number)=>finalSurfaceAt(source.entranceX-d*source.sinYaw*source.unitsPerMetreX,source.entranceZ-d*source.cosYaw*source.unitsPerMetreZ).surfaceHeight;
 const packet=buildResidenceTileShell(tile,site.seed,source,{outsideY:ground(-.2),insideY:ground(.2)},{groundFloorRenderLiftM:.035});assert(packet);
 const stream=createKeepFloorDressing(packet,tile,source,()=>true);assert(stream);
 const room=residenceDressingRooms(packet,feature.code).find(r=>r.key===feature.code+"/FLOOR/0/CHAMBER/1");assert(room);
 const [l,n,r,f]=room.rect,viewer={acrossM:(l+r)/2,inwardM:(n+f)/2,aboveFloorM:room.floorYM};
 let rows=stream.update(viewer,0,true);for(let i=1;i<6;i++)rows=stream.update(viewer,i*300,true);
 const native={id:"residence/"+feature.code,serial:7,props:rows,residenceLightRoom:room.key};
 const stamp={owner:feature.code,tileKey:tile.key,serial:7,open:true,roomKey:room.key,presentedIds:new Set(rows.map(r=>r.id))};
 const patches=residenceContactPatches(packet,tile,native,stamp,viewer);
 assert(patches.length>0&&patches.length<=CONTACT_LIMIT,"real supported room has at least one grounded contact cue");
 const frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2);
 for(const patch of patches){
  assert(stamp.presentedIds.has(patch.id));assert.equal(patch.vertices.length,1+CONTACT_SECTORS*2);assert.equal(patch.indices.length/3,CONTACT_SECTORS*3);
  assert.equal(patch.vertices[0].alpha,CONTACT_ALPHA);assert(patch.vertices.slice(1,1+CONTACT_SECTORS).every(v=>v.alpha===CONTACT_INNER_ALPHA));
  assert(patch.vertices.slice(1+CONTACT_SECTORS).every(v=>v.alpha===0));
  assert(patch.vertices.every(v=>[v.x,v.y,v.z].every(Number.isFinite)));
  const q=patch.vertices.map(v=>frame.sourceToRender(v.x,v.z,v.y));
  for(let i=0;i<patch.indices.length;i+=3){const [a,b,c]=patch.indices.slice(i,i+3).map(k=>q[k]);assert((b.z-a.z)*(c.x-a.x)-(b.x-a.x)*(c.z-a.z)>0);}
 }
 assert.deepEqual(residenceContactPatches(packet,tile,native,{...stamp,open:false},viewer),[]);
 assert.deepEqual(residenceContactPatches(packet,tile,native,{...stamp,serial:8},viewer),[]);
 assert.deepEqual(residenceContactPatches(packet,tile,native,{...stamp,roomKey:"wrong"},viewer),[]);
 assert.deepEqual(residenceContactPatches(packet,tile,native,{...stamp,presentedIds:new Set()},viewer),[]);
 assert.deepEqual(residenceContactPatches(packet,tile,native,{...stamp,excludeIds:stamp.presentedIds},viewer),[]);
 const soft=residenceContactPatches(packet,tile,native,{...stamp,softIds:stamp.presentedIds},viewer);
 assert.deepEqual(soft.map(p=>p.id),patches.map(p=>p.id));for(const p of soft){assert.equal(p.vertices[0].alpha,CONTACT_SOFT_ALPHA);assert(p.vertices.slice(1,1+CONTACT_SECTORS).every(v=>v.alpha===CONTACT_SOFT_INNER_ALPHA));assert(p.vertices.slice(1+CONTACT_SECTORS).every(v=>v.alpha===0));}
 assert(CONTACT_SOFT_ALPHA<CONTACT_INNER_ALPHA&&CONTACT_INNER_ALPHA<CONTACT_ALPHA);
 assert.deepEqual(residenceContactPatches(packet,tile,native,stamp,{...viewer,aboveFloorM:viewer.aboveFloorM+3}),[]);
 const fake={...rows.find(r=>r.id===patches[0].id)!,id:feature.code+"/FLOOR/1/FOREIGN/travel-trunk"};
 assert.deepEqual(residenceContactPatches(packet,tile,{...native,props:[fake]},{...stamp,presentedIds:new Set([fake.id])},viewer),[]);
 parentPort!.postMessage({seed:site.seed,owner:feature.code,room:room.key,props:patches.map(p=>p.id),triangles:patches.length*CONTACT_SECTORS*3});
}
