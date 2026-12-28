import assert from "node:assert/strict";
import test from "node:test";
import {isMainThread,parentPort,Worker,workerData} from "node:worker_threads";
const sites=[
 {seed:"ADVISOR-0126-ALDERWICK",name:"Lakewell Hall",x:-46849.97681009974,z:14122.004262357414},
 {seed:"ADVISOR-0126-KERRAN",name:"Ald Keep",x:-41095.43418933238,z:15684.01326951478}
] as const;
if(isMainThread){
 test("real rectangular reveal requires both wall faces, margin, sun height and incidence",async()=>{
  const {rayThroughDirectAperture}=await import("../src/residence-window-direct-shadow.ts");
  const a={id:"pane",side:1,inner:[2,0,0] as const,width:1.2,height:1.0,thickness:.42} as const;
  assert(rayThroughDirectAperture([1.5,-.2,0],[.98,.18,0],a));
  assert(!rayThroughDirectAperture([1.8,.15,0],[.74,.66,0],a),"enters inner face, exits above outer lintel");
  assert(!rayThroughDirectAperture([1.8,0,.54],[.98,.18,0],a),"frame margin");
  assert(!rayThroughDirectAperture([1.5,-.2,0],[-.98,.18,0],a),"away-facing pane");
  assert(!rayThroughDirectAperture([1.5,-.2,0],[.98,-.18,0],a),"below horizon");
  assert(!rayThroughDirectAperture([1.5,-.2,0],[.98,.18,0],{...a,thickness:0}),"unproven wall");
 });
 for(const site of sites)test("native "+site.name+" current grounded furniture only with actual sun-facing pane",async t=>{
  const w=new Worker(new URL(import.meta.url),{workerData:site});
  const result=await new Promise<unknown>((resolve,reject)=>{w.once("message",resolve);w.once("error",reject);w.once("exit",n=>{if(n)reject(new Error("worker exit "+n))});});t.diagnostic(JSON.stringify(result));
 });
}else{
 const site=workerData as typeof sites[number];Object.assign(globalThis,{__ADVISOR_SEED__:site.seed});
 const [{featuresFor,finalSurfaceAt},{inspectionTile},{buildTile},{buildResidenceTileShell},{residenceDressingRooms},{LocalRenderFrame},{residenceWindowSky},{createKeepFloorDressing},{windowContactShadows},{windowDirectShadowIds},{nearSkyCelestial},{nearSkySeedPhase},pc]=await Promise.all([
 import("../src/world.ts"),import("../src/inspection-view.ts"),import("../src/geometry.ts"),import("../src/residence-tile-shell.ts"),import("../src/residence-dressing-stream.ts"),import("../src/render-frame.ts"),import("../src/residence-window-skylight.ts"),import("../src/keep-floor-dressing.ts"),import("../src/residence-window-contact-shadow.ts"),import("../src/residence-window-direct-shadow.ts"),import("../src/near-sky-celestial.ts"),import("../src/near-sky-weather.ts"),import("playcanvas")]);
 const tile=inspectionTile(site.x,site.z),feature=featuresFor(tile).find(q=>q.name===site.name&&q.kind==="keep");assert(feature);
 const exterior=buildTile(tile,{skipBaseTerrain:true,includeResidenceInteriorSources:true}),source=exterior.residenceInteriorSources?.find(s=>s.interiorId===feature.code);assert(source?.chateauInteriorPilot&&exterior.residenceGlass?.indices.length);
 const sample=(d:number)=>finalSurfaceAt(source.entranceX-d*source.sinYaw*source.unitsPerMetreX,source.entranceZ-d*source.cosYaw*source.unitsPerMetreZ).surfaceHeight;
 const packet=buildResidenceTileShell(tile,site.seed,source,{outsideY:sample(-.20),insideY:sample(.20)},{groundFloorRenderLiftM:.035});assert(packet);
 const frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2),draw={plan:packet.shell,placement:packet.placement,floorYM:packet.floor.floorY},proof={seed:site.seed,tile,serial:7,drawSerial:7,glassVisible:true};
 const proj=(a:number,b:number)=>{const q=packet.placement.toWorld(a,b,0);return frame.sourceToRender(q.x,q.z,q.y);};
 const o=proj(0,0),X=proj(1,0),Z=proj(0,1),basis=(p:typeof o)=>{const len=Math.hypot(p.x-o.x,p.z-o.z);return [(p.x-o.x)/len,(p.z-o.z)/len] as const;},ax=basis(X),az=basis(Z);
 const celestial=(seconds:number)=>{const sun=nearSkyCelestial(seconds,nearSkySeedPhase(site.seed)),dir=new pc.Quat().setFromEulerAngles(sun.pitchDeg,sun.yawDeg,0).transformVector(new pc.Vec3(0,1,0));return [dir.x*ax[0]+dir.z*ax[1],dir.y,dir.x*az[0]+dir.z*az[1]] as const;};
 const stream=createKeepFloorDressing(packet,tile,source,()=>true);assert(stream);
 const result=[];
 for(const [ordinal,[level,idx]] of (site.name==="Ald Keep"?[[0,0],[0,1],[packet.shell.storeys-1,0]]:[[0,0],[0,1]]).entries()){
  const room=residenceDressingRooms(packet,feature.code).find(r=>r.key===feature.code+"/FLOOR/"+level+"/CHAMBER/"+idx)!;assert(room);const [l,n,r,f]=room.rect,viewer={acrossM:(l+r)/2,inwardM:(n+f)/2,aboveFloorM:room.floorYM};
  let rows=stream.update(viewer,ordinal*3000,true);for(let i=1;i<6;i++)rows=stream.update(viewer,ordinal*3000+i*300,true);
  const trunk=rows.find(p=>p.id===room.key+(level===0?"/travel-trunk":"/food-hutch"));assert(trunk);
  const native={id:"residence/"+feature.code,serial:7,props:rows,residenceLightRoom:room.key},sky=residenceWindowSky(draw,source,room.key,frame,.9,[.8,.9,1],true,proof);assert(sky?.apertures?.length===2&&sky.apertureAuthority?.serial===7);
  assert(sky.apertures.every(p=>Math.abs(p.thickness-.42)<1e-9&&Math.abs(p.width-1.32)<1e-6&&Math.abs(p.height-1.58)<1e-6));
  const contact=windowContactShadows(packet,tile,native,sky,[trunk],viewer);assert.equal(contact.length,1);
  const sweep=[];for(let sec=6*3600;sec<=19*3600;sec+=900){const d=celestial(sec);if(windowDirectShadowIds(packet,native,native,sky,contact,[trunk],d,true).length)sweep.push(sec);}
  const positive=sweep[0];
  if(positive!==undefined){
   const d=celestial(positive);assert.deepEqual(windowDirectShadowIds(packet,native,native,sky,contact,[trunk],d,true),[trunk.id]);
   assert.deepEqual(windowDirectShadowIds(packet,native,{...native,serial:8},sky,contact,[trunk],d,true),[]);
   const stale={...native,serial:8};assert.deepEqual(windowDirectShadowIds(packet,stale,stale,sky,contact,[trunk],d,true),[]);
   assert.deepEqual(windowDirectShadowIds(packet,native,native,{...sky,apertureAuthority:{tileKey:"foreign",serial:7}},contact,[trunk],d,true),[]);
   assert.deepEqual(windowDirectShadowIds(packet,native,native,{...sky,apertures:undefined},contact,[trunk],d,true),[]);
   assert.deepEqual(windowDirectShadowIds(packet,native,native,{...sky,apertures:sky.apertures!.map(a=>({...a,width:a.width+.1}))},contact,[trunk],d,true),[]);
   assert.deepEqual(windowDirectShadowIds(packet,native,native,sky,contact,[{...trunk}],d,true),[]);
   assert.deepEqual(windowDirectShadowIds(packet,native,native,sky,contact,[trunk,trunk],d,true),[]);
   assert.deepEqual(windowDirectShadowIds(packet,native,native,sky,contact,[trunk],d,false),[]);
   assert.deepEqual(windowDirectShadowIds(packet,native,native,sky,contact,[trunk],[0,-1,0],true),[]);
   assert.deepEqual(windowDirectShadowIds(packet,native,native,sky,[{...contact[0],foot:[contact[0].foot[0]+.1,...contact[0].foot.slice(1)] as unknown as typeof contact[0]["foot"]}],[trunk],d,true),[]);
  }
  // Known actual left Lakewell owner at 13:33 is shaded. Do not invent a
  // directional silhouette there just because diffuse contact is present.
  if(site.name==="Lakewell Hall"&&idx===0)assert.deepEqual(windowDirectShadowIds(packet,native,native,sky,contact,[trunk],celestial(13*3600+33*60),true),[]);
  result.push({room:room.key,positiveSeconds:sweep,contact:contact[0].foot,apertures:sky.apertures});
 }
 if(site.name==="Lakewell Hall")assert(result.some(r=>r.positiveSeconds.length),"at least one real native trunk must be sun-reachable without synthetic sun");
 else assert(result.filter(r=>r.room.includes("/FLOOR/0/")).every(r=>r.positiveSeconds.length===0),"Ald low ground trunk has no actual daylight ray at surveyed times");
 parentPort!.postMessage({owner:feature.code,result});
}
