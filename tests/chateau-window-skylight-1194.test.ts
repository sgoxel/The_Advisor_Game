import assert from "node:assert/strict";
import test from "node:test";
import {isMainThread,parentPort,Worker,workerData} from "node:worker_threads";
const sites=[
 {seed:"ADVISOR-0126-ALDERWICK",name:"Greyfield Tower",x:-47536.73124403151,z:10112.624961004529,levels:4},
 {seed:"ADVISOR-0126-KERRAN",name:"Ald Keep",x:-41095.43418933238,z:15684.01326951478,levels:5}
] as const;
if(isMainThread){
 test("installed château glass rejects disabled hierarchy/component, hidden or foreign/empty meshes without requiring camera visibility",async()=>{
  const {chateauInstalledGlassVisible}=await import("../src/residence-window-skylight.ts");
  const material={},entity={enabled:true,render:{enabled:true,meshInstances:[] as {visible:boolean;node:unknown;material:unknown;mesh:{primitive:{count:number}[]};visibleThisFrame:boolean}[]}};
  const m={visible:true,node:entity,material,mesh:{primitive:[{count:12}]},visibleThisFrame:false};
  entity.render.meshInstances.push(m);
  assert(chateauInstalledGlassVisible(entity,material),"looking away must not turn off the sky");
  entity.enabled=false;assert(!chateauInstalledGlassVisible(entity,material));entity.enabled=true;
  entity.render.enabled=false;assert(!chateauInstalledGlassVisible(entity,material));entity.render.enabled=true;
  m.visible=false;assert(!chateauInstalledGlassVisible(entity,material));m.visible=true;
  m.mesh.primitive[0].count=0;assert(!chateauInstalledGlassVisible(entity,material));m.mesh.primitive[0].count=12;
  assert(!chateauInstalledGlassVisible(entity,{}));
  entity.render.meshInstances[0]={...m,node:{}};assert(!chateauInstalledGlassVisible(entity,material));
  entity.render.meshInstances=[];assert(!chateauInstalledGlassVisible(entity,material));
  assert(!chateauInstalledGlassVisible(undefined,material));
 });

 for(const site of sites)test("actual "+site.name+" rear chamber sky only",async t=>{
  const w=new Worker(new URL(import.meta.url),{workerData:site});
  const result=await new Promise<unknown>((resolve,reject)=>{w.once("message",resolve);w.once("error",reject);w.once("exit",n=>{if(n)reject(new Error("worker exit "+n))});});
  t.diagnostic(JSON.stringify(result));
 });
}else{
 const site=workerData as typeof sites[number];Object.assign(globalThis,{__ADVISOR_SEED__:site.seed});
 const [{featuresFor,finalSurfaceAt},{inspectionTile},{buildTile},{buildResidenceTileShell},{residenceDressingRooms},{LocalRenderFrame},{residenceWindowSky,nativeChateauSkyPanes,windowSkyWeight},{planNativeChateau}]=await Promise.all([
 import("../src/world.ts"),import("../src/inspection-view.ts"),import("../src/geometry.ts"),import("../src/residence-tile-shell.ts"),import("../src/residence-dressing-stream.ts"),import("../src/render-frame.ts"),import("../src/residence-window-skylight.ts"),import("../src/chateau-native-plan.ts")]);
 const tile=inspectionTile(site.x,site.z)!,feature=featuresFor(tile).find(q=>q.name===site.name&&q.kind==="keep");assert(feature);
 const exterior=buildTile(tile,{skipBaseTerrain:true,includeResidenceInteriorSources:true}),source=exterior.residenceInteriorSources?.find(s=>s.interiorId===feature.code);assert(source?.chateauInteriorPilot&&source.closedLeafDetailRange&&exterior.residenceGlass?.indices.length);
 const plan=planNativeChateau(site.seed,tile,feature);assert(plan&&plan.glass.length===site.levels*8);
 const sample=(d:number)=>finalSurfaceAt(source.entranceX-d*source.sinYaw*source.unitsPerMetreX,source.entranceZ-d*source.cosYaw*source.unitsPerMetreZ).surfaceHeight;
 const packet=buildResidenceTileShell(tile,site.seed,source,{outsideY:sample(-.20),insideY:sample(.20)},{groundFloorRenderLiftM:.035});assert(packet);
 const draw={plan:packet.shell,placement:packet.placement,floorYM:packet.floor.floorY},frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2),rooms=residenceDressingRooms(packet,feature.code),proof={seed:site.seed,tile,serial:7,drawSerial:7,glassVisible:true},sky=[.8,.9,1] as const;
 const render=(x:number,z:number,y:number)=>{const q=packet.placement.toWorld(x,z,y),v=frame.sourceToRender(q.x,q.z,q.y);return [v.x,v.y,v.z] as const;};
 const result=[];
 for(const level of [0,site.levels-1])for(const index of [0,1]){
  const room=rooms.find(q=>q.key===feature.code+"/FLOOR/"+level+"/CHAMBER/"+index)!;assert(room);
  const roof=level===site.levels-1?packet.shell.ceiling.yM:packet.shell.floors[level+1].yM-packet.shell.slabThicknessM;
  const panes=nativeChateauSkyPanes(draw,source,room,roof,proof);assert.equal(panes.length,2);assert.equal(new Set(panes.map(p=>p.side)).size,2);assert(panes.some(p=>p.side===2));
  const b=residenceWindowSky(draw,source,room.key,frame,.9,sky,true,proof);assert(b&&b.owner===feature.code&&b.room===room.key&&b.half.every(v=>v<=5));assert.deepEqual(b,residenceWindowSky(draw,source,room.key,frame,.9,sky,true,proof));
  const [l,n,r,f]=room.rect,mid=[(l+r)/2,(n+f)/2,room.floorYM+1.2] as const;
  assert(windowSkyWeight(b,render(...mid))>0);assert.equal(windowSkyWeight(b,render(mid[0],mid[1],mid[2]+3.1)),0);assert.equal(windowSkyWeight(b,render(-mid[0],mid[1],mid[2])),0);
  for(const invalid of [{...proof,serial:8},{...proof,glassVisible:false},{...proof,tile:{...tile,key:"foreign"}},{...proof,seed:"foreign"}])assert(!residenceWindowSky(draw,source,room.key,frame,.9,sky,true,invalid));
  assert(!residenceWindowSky(draw,{...source,centreY:source.centreY+.01},room.key,frame,.9,sky,true,proof));assert(!residenceWindowSky(draw,source,room.key,frame,0,sky,true,proof));assert(!residenceWindowSky(draw,source,room.key,frame,.9,sky,false,proof));
  assert(!residenceWindowSky(draw,source,room.key,frame,.9,sky,true));assert(!residenceWindowSky(draw,source,room.key.replace("/CHAMBER/"+index,"/GALLERY"),frame,.9,sky,true,proof));
  result.push({level,index,panes:panes.map(p=>({side:p.side,area:p.area})),half:b.half});
 }
 parentPort!.postMessage({owner:feature.code,tile:tile.key,windows:plan.windows.length,nativeGlassTriangles:exterior.residenceGlass!.indices.length/3,rooms:result});
}
