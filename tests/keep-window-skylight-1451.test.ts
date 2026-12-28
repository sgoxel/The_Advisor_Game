import assert from "node:assert/strict";
import test from "node:test";
import {isMainThread,parentPort,Worker,workerData} from "node:worker_threads";
const sites=[
 {seed:"ADVISOR-0126-ALDERWICK",name:"Gar Keep",x:-44907.05476478573,z:15098.24239143859},
 {seed:"ADVISOR-0126-KERRAN",name:"Alderwick Tower",x:-30821.994365089144,z:14947.845005389965},
] as const;
if(isMainThread){
 for(const site of sites)test("actual "+site.name+" native keep daylight only",async t=>{
  const w=new Worker(new URL(import.meta.url),{workerData:site});const result=await new Promise<unknown>((resolve,reject)=>{w.once("message",resolve);w.once("error",reject);w.once("exit",n=>{if(n)reject(new Error("worker "+n));});});t.diagnostic(JSON.stringify(result));
 });
}else{
 const site=workerData as typeof sites[number];Object.assign(globalThis,{__ADVISOR_SEED__:site.seed});
 const [{featuresFor,finalSurfaceAt},{inspectionTile},{buildTile},{buildResidenceTileShell},{residenceDressingRooms},{LocalRenderFrame},{residenceWindowSky,nativeKeepSkyPanes,windowSkyWeight,chateauInstalledGlassVisible},{planNativeKeepInterior},{retainResidenceLeaf}]=await Promise.all([
 import("../src/world.ts"),import("../src/inspection-view.ts"),import("../src/geometry.ts"),import("../src/residence-tile-shell.ts"),import("../src/residence-dressing-stream.ts"),import("../src/render-frame.ts"),import("../src/residence-window-skylight.ts"),import("../src/keep-native-plan.ts"),import("../src/residence-detail-leaf.ts")]);
 const tile=inspectionTile(site.x,site.z)!,feature=featuresFor(tile).find(q=>q.name===site.name&&q.kind==="keep");assert(feature);
 const exterior=buildTile(tile,{skipBaseTerrain:true,includeResidenceInteriorSources:true}),source=exterior.residenceInteriorSources?.find(s=>s.interiorId===feature.code);assert(source?.keepInteriorPilot&&source.closedLeafDetailRange&&exterior.residenceGlass?.indices.length);
 const plan=planNativeKeepInterior(site.seed,tile,feature);assert(plan?.projected&&plan.glass.length===plan.windows.length);
 const leaf=retainResidenceLeaf(exterior.detail,source.closedLeafDetailRange);assert(leaf);
 const sample=(d:number)=>finalSurfaceAt(source.entranceX-d*source.sinYaw*source.unitsPerMetreX,source.entranceZ-d*source.cosYaw*source.unitsPerMetreZ).surfaceHeight;
 const packet=buildResidenceTileShell(tile,site.seed,source,{outsideY:sample(-.20),insideY:sample(.20)},{groundFloorRenderLiftM:.035,nativeExterior:{tile,serial:7,sourceId:source.interiorId,geometry:leaf},requireNativeExterior:true});assert(packet);
 const draw={plan:packet.shell,placement:packet.placement,floorYM:packet.floor.floorY},frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2),rooms=residenceDressingRooms(packet,feature.code),proof={seed:site.seed,tile,serial:7,drawSerial:7,glassVisible:true},sky=[.8,.9,1] as const;
 const render=(x:number,z:number,y:number)=>{const q=packet.placement.toWorld(x,z,y),v=frame.sourceToRender(q.x,q.z,q.y);return [v.x,v.y,v.z] as const;};
 const result=[];
 for(const room of rooms){
  const roof=packet.shell.floors[room.storey+1]?.yM!==undefined?packet.shell.floors[room.storey+1].yM-packet.shell.slabThicknessM:packet.shell.ceiling.yM;
  const panes=nativeKeepSkyPanes(draw,source,room,roof,proof);assert.equal(panes.length,2);assert.equal(new Set(panes.map(p=>p.side)).size,2);assert(panes.every(p=>p.side!==0));
  const b=residenceWindowSky(draw,source,room.key,frame,.9,sky,true,proof);assert(b&&b.owner===feature.code&&b.room===room.key&&b.half[0]>5&&b.half[2]>5);assert.deepEqual(b,residenceWindowSky(draw,source,room.key,frame,.9,sky,true,proof));
  assert.equal(b.apertures,undefined);assert.equal(b.apertureAuthority,undefined,"uncertified turret/slab direct rays must remain off");
  const [l,n,r,f]=room.rect,mid=[(l+r)/2,(n+f)/2,room.floorYM+1.2] as const;
  const centre=windowSkyWeight(b,render(...mid));assert(centre>0&&centre<=.65);
  assert.equal(windowSkyWeight(b,render(mid[0],mid[1],mid[2]+3.4)),0);assert.equal(windowSkyWeight(b,render(r+.1,mid[1],mid[2])),0);assert.equal(windowSkyWeight(b,render(mid[0],n-.1,mid[2])),0);
  for(const invalid of [{...proof,serial:8},{...proof,glassVisible:false},{...proof,tile:{...tile,key:"foreign"}},{...proof,seed:"foreign"}])assert(!residenceWindowSky(draw,source,room.key,frame,.9,sky,true,invalid));
  for(const invalid of [{...source,centreY:source.centreY+.01},{...source,entranceAcrossM:source.entranceAcrossM!+.1},{...source,closedLeafDetailRange:[-1,29] as const},{...source,ownerId:"foreign"}])assert(!residenceWindowSky(draw,invalid,room.key,frame,.9,sky,true,proof));
  assert(!residenceWindowSky(draw,source,room.key,frame,0,sky,true,proof));assert(!residenceWindowSky(draw,source,room.key,frame,.9,sky,false,proof));
  assert(!residenceWindowSky(draw,source,room.key,frame,.9,sky,true));assert(!residenceWindowSky(draw,source,room.key.replace("OPEN-HALL","OTHER"),frame,.9,sky,true,proof));
  assert.deepEqual(nativeKeepSkyPanes(draw,source,{...room,rect:[l+.1,n,r,f]},roof,proof),[]);
  assert.deepEqual(nativeKeepSkyPanes({...draw,floorYM:draw.floorYM+.1},source,room,roof,proof),[]);
  result.push({level:room.storey,panes:panes.map(p=>({side:p.side,width:p.width,area:p.area,center:p.center})),half:b.half,centre});
 }
 const material={},entity={enabled:true,render:{enabled:true,meshInstances:[] as {visible:boolean;node:unknown;material:unknown;mesh:{primitive:{count:number}[]}}[]}};
 entity.render.meshInstances.push({visible:true,node:entity,material,mesh:{primitive:[{count:exterior.residenceGlass!.indices.length}]}});
 assert(chateauInstalledGlassVisible(entity,material));entity.render.meshInstances[0].visible=false;assert(!chateauInstalledGlassVisible(entity,material));
 parentPort!.postMessage({owner:feature.code,tile:tile.key,projected:plan.projected,windows:plan.windows.length,nativeGlassTriangles:exterior.residenceGlass!.indices.length/3,rooms:result});
}
