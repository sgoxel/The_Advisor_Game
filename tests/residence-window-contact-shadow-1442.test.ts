import assert from "node:assert/strict";
import test from "node:test";
import {isMainThread,parentPort,Worker,workerData} from "node:worker_threads";
const sites=[
 {seed:"ADVISOR-0126-ALDERWICK",name:"Greyfield Tower",x:-47536.73124403151,z:10112.624961004529},
 {seed:"ADVISOR-0126-KERRAN",name:"Ald Keep",x:-41095.43418933238,z:15684.01326951478}
] as const;
if(isMainThread){
 test("shell-only diffuse contact shader has four bounded, zeroable slots; no prop caster or lamp mutation",async()=>{
  const pc=await import("playcanvas"),{installResidenceBounce,residenceBounceEmission}=await import("../src/residence-room-bounce.ts"),{residencePropBounceEmission}=await import("../src/residence-prop-bounce.ts"),{applyWindowContact,WINDOW_CONTACT_LIMIT}=await import("../src/residence-window-contact-shadow.ts");
  assert.equal(WINDOW_CONTACT_LIMIT,4);
  for(const w of [false,true]){const shell=residenceBounceEmission(w);assert.match(shell,/contactPreSky=dEmission/);assert.match(shell,/dEmission=mix\(contactPreSky,dEmission/);assert.match(shell,/dVertexNormalW.y>=.9/);assert.doesNotMatch(residencePropBounceEmission(w),/homeContactFoot/);}
  const m=new pc.StandardMaterial();installResidenceBounce(m);const f=[1,2,.5,.25] as const;applyWindowContact(m,[{id:"fixture",foot:f,axis:[0,1,0,0]}]);assert.deepEqual(m.getParameter("homeContactFoot0").data,[...f]);applyWindowContact(m,[]);for(let i=0;i<WINDOW_CONTACT_LIMIT;i++)assert.deepEqual(m.getParameter("homeContactFoot"+i).data,[0,0,0,0]);m.destroy();
 });
 for(const site of sites)test("native "+site.name+" admitted supported furniture contact shadow, floor only",async t=>{
  const w=new Worker(new URL(import.meta.url),{workerData:site});const result=await new Promise<unknown>((resolve,reject)=>{w.once("message",resolve);w.once("error",reject);w.once("exit",n=>{if(n)reject(new Error("worker exit "+n))});});t.diagnostic(JSON.stringify(result));
 });
}else{
 const site=workerData as typeof sites[number];Object.assign(globalThis,{__ADVISOR_SEED__:site.seed});
 const [{featuresFor,finalSurfaceAt},{inspectionTile},{buildTile},{buildResidenceTileShell},{residenceDressingRooms},{LocalRenderFrame},{residenceWindowSky},{createKeepFloorDressing},{windowContactShadows,windowContactMask}]=await Promise.all([
 import("../src/world.ts"),import("../src/inspection-view.ts"),import("../src/geometry.ts"),import("../src/residence-tile-shell.ts"),import("../src/residence-dressing-stream.ts"),import("../src/render-frame.ts"),import("../src/residence-window-skylight.ts"),import("../src/keep-floor-dressing.ts"),import("../src/residence-window-contact-shadow.ts")]);
 const tile=inspectionTile(site.x,site.z),feature=featuresFor(tile).find(q=>q.name===site.name&&q.kind==="keep");assert(feature);
 const exterior=buildTile(tile,{skipBaseTerrain:true,includeResidenceInteriorSources:true}),source=exterior.residenceInteriorSources?.find(s=>s.interiorId===feature.code);assert(source?.chateauInteriorPilot&&exterior.residenceGlass?.indices.length);
 const sample=(d:number)=>finalSurfaceAt(source.entranceX-d*source.sinYaw*source.unitsPerMetreX,source.entranceZ-d*source.cosYaw*source.unitsPerMetreZ).surfaceHeight;
 const packet=buildResidenceTileShell(tile,site.seed,source,{outsideY:sample(-.20),insideY:sample(.20)},{groundFloorRenderLiftM:.035});assert(packet);
 const stream=createKeepFloorDressing(packet,tile,source,()=>true);assert(stream);
 const room=residenceDressingRooms(packet,feature.code).find(r=>r.key===feature.code+"/FLOOR/0/CHAMBER/1");assert(room);const [l,n,r,f]=room.rect,viewer={acrossM:(l+r)/2,inwardM:(n+f)/2,aboveFloorM:room.floorYM};
 let rows=stream.update(viewer,0,true);for(let i=1;i<6;i++)rows=stream.update(viewer,i*300,true);
 const trunk=rows.find(p=>p.id===room.key+"/travel-trunk");assert(trunk);
 const native={id:"residence/"+feature.code,serial:7,props:rows,residenceLightRoom:room.key},draw={plan:packet.shell,placement:packet.placement,floorYM:packet.floor.floorY},frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2),sky=residenceWindowSky(draw,source,room.key,frame,.9,[.8,.9,1],true,{seed:site.seed,tile,serial:7,drawSerial:7,glassVisible:true});assert(sky);
 const contact=windowContactShadows(packet,tile,native,sky,[trunk],viewer);assert.equal(contact.length,1);const c=contact[0];assert.equal(c.id,trunk.id);assert.deepEqual(c.foot.slice(2),[.375,.215]);
 const [x,z,w]=c.foot,[fx,fz,ox,oz]=c.axis,dy=-sky.half[1]+.035;
 const probe=(gap:number)=>[x+ox+(w+gap)*fz,dy,z+oz-(w+gap)*fx] as const;
 const at=windowContactMask(contact,probe(0),sky.half,1),near=windowContactMask(contact,probe(.10),sky.half,1),far=windowContactMask(contact,probe(.23),sky.half,1);assert(at>near&&near>0);assert.equal(far,0);assert.equal(windowContactMask(contact,probe(0),sky.half,.1),0);assert.equal(windowContactMask(contact,[x,dy+1,z],sky.half,1),0);
 assert.deepEqual(windowContactShadows(packet,tile,native,sky,[],viewer),[]);assert.deepEqual(windowContactShadows(packet,tile,native,sky,[{...trunk}],viewer),[]);assert.deepEqual(windowContactShadows(packet,tile,{...native,serial:0},sky,[trunk],viewer),[]);assert.deepEqual(windowContactShadows(packet,tile,{...native,residenceLightRoom:"wrong"},sky,[trunk],viewer),[]);assert.deepEqual(windowContactShadows(packet,tile,native,{...sky,gain:[0,0,0]},[trunk],viewer),[]);assert.deepEqual(windowContactShadows(packet,tile,native,sky,rows.filter(p=>p.art.family==="residence-light"),viewer),[]);
 parentPort!.postMessage({owner:feature.code,room:room.key,trunk:trunk.id,contact:c.foot,at,near,far});
}
