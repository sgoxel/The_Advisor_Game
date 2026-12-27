import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import test from "node:test";
import type {TileGeometry} from "../src/geometry-core.ts";
const seed=process.env.AD_WORKSHOP_SEED??"ADVISOR-0126-ALDERWICK";
(globalThis as {__ADVISOR_SEED__?:string}).__ADVISOR_SEED__=seed;
const {WORLD_SEED,featuresFor,finalSurfaceAt}=await import("../src/world.ts");
const {inspectionTile}=await import("../src/inspection-view.ts");
const {buildResidenceTileShell,residenceRuntimeLayoutFactsNeeded}=await import("../src/residence-tile-shell.ts");
const {retainResidenceLeaf}=await import("../src/residence-detail-leaf.ts");
const {LazySimulation}=await import("../src/simulation.ts");
const {climateSampleAt}=await import("../src/climate.ts");
const {sourceToLonLat}=await import("../src/planet.ts");
const {planGenericHomeDressing}=await import("../src/residence-dressing-generic.ts");
const {verifyRetainedResidenceRoutes,retainedFixtureClearOfDoorSweep}=await import("../src/residence-layout-admission.ts");
const {residenceFootSupport}=await import("../src/residence-foot-support.ts");
const {WORKSHOP_SIZE,WORKSHOP_GROUP,WORKSHOP_ART,workshopReplacement,workshopSlot}=await import("../src/leatherworker-workshop-placement.ts");
const {decodeWorkshopGlb,WORKSHOP_GLB_SHA,selectWorkshopCandidates}=await import("../src/leatherworker-workshop-art.ts");
const {themedArtGeometry,themedArtId}=await import("../src/themed-art-geometry.ts");
assert.equal(WORLD_SEED,seed);
const hash=(data:Uint8Array)=>createHash("sha256").update(data).digest("hex");
const bytes=await readFile(new URL("../src/generated/leatherworker/cobbler-last-tray.glb",import.meta.url));
assert.equal(hash(bytes),WORKSHOP_GLB_SHA);
const model=decodeWorkshopGlb(Uint8Array.from(bytes).buffer);
const site=seed==="ADVISOR-0126-KERRAN"?{name:"Greyford House",x:-34063.88397564816,z:23533.927101570243,slot:"room-set/hearth-tool-basket/1/0/1",count:7,otherX:-34004.59819751023,otherZ:23544.392733343757}:{name:"Embermore House",x:-48962.00371871383,z:11608.877878806225,slot:"room-set/hearth-tool-basket/0/0/0",count:8,otherX:-48948.06200933019,otherZ:11616.464628623502};
test("native seeded artisan storage alternate "+site.name,async()=>{
 const tile=inspectionTile(site.x,site.z)!,f=featuresFor(tile).find(f=>f.kind==="residence"&&f.name===site.name&&Math.hypot(f.x-site.x,f.z-site.z)<.00001);assert(f);
 type Packet={data?:TileGeometry;error?:string};let received:Packet|undefined;
 const before=globalThis.fetch,descriptor=Object.getOwnPropertyDescriptor(globalThis,"self");
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(q:Packet){received=q;}}});
 globalThis.fetch=async input=>{const u=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);if(u.protocol!=="file:")throw Error("Offline CPU test");return new Response(await readFile(u));};
 try{const {renderTileJob}=await import("../src/tile-render-worker.ts");await renderTileJob({tile,kind:"detail",includeResidenceInteriorSources:true},performance.now());}finally{globalThis.fetch=before;if(descriptor)Object.defineProperty(globalThis,"self",descriptor);else Reflect.deleteProperty(globalThis,"self");}
 const data=(received as Packet|undefined)?.data;assert(data?.detail);const source=data.residenceInteriorSources?.find(q=>q.interiorId===f.code);assert(source?.ownerId&&source.closedLeafDetailRange);
 const sim=new LazySimulation(),identity=sim.residentIdentityByCode(source.ownerId),access=sim.residenceCameraAccess(source.ownerId,source);assert(identity&&access.ok&&access.scope==="camera-only");assert.equal(identity.role,"artisan");assert.equal(identity.character,"leatherworker_male");
 const leaf=retainResidenceLeaf(data.detail,source.closedLeafDetailRange);assert(leaf&&leaf.indices.length===30);
 const exterior={tile,serial:7,sourceId:source.interiorId,geometry:leaf};
 const sample=(d:number)=>finalSurfaceAt(source.entranceX-d*source.sinYaw*source.unitsPerMetreX,source.entranceZ-d*source.cosYaw*source.unitsPerMetreZ).surfaceHeight;
 const layoutFacts=residenceRuntimeLayoutFactsNeeded(WORLD_SEED,source,tile)?{identity,zone:climateSampleAt(sourceToLonLat(source.centreX,source.centreZ),source.centreY).zone}:undefined;
 const p=buildResidenceTileShell(tile,WORLD_SEED,source,{outsideY:sample(-.2),insideY:sample(.2)},{groundFloorRenderLiftM:.035,preparePhysicsProps:true,layoutFacts,nativeExterior:exterior,requireNativeExterior:true});
 assert(p&&p.shell.roomPlan);
 const stamp={tileKey:tile.key,serial:7,seed:WORLD_SEED,interiorId:source.interiorId};
 const input={tile,packet:p,source,installed:stamp,opened:stamp,access,inventory:{stamp,complete:true as const,fixtures:[]}};
 const rows=planGenericHomeDressing(input);assert.equal(rows.length,site.count);assert(verifyRetainedResidenceRoutes(p,rows,exterior));
 const stock=rows.find(r=>r.slotKey===site.slot);assert(stock);
 const r=workshopReplacement(p,source,stock,stamp,stamp,access,identity);assert(r,JSON.stringify({identity,stock:stock.id,room:stock.roomKey,portal:p.portalKey,actual:access}));
 assert.equal(rows.filter(x=>workshopReplacement(p,source,x,stamp,stamp,access,identity)).length,1);
 assert.deepEqual(planGenericHomeDressing(input),rows);assert.deepEqual(workshopReplacement(p,source,stock,stamp,stamp,access,identity),r);
 assert.equal(r.id,stock.id);assert.equal(r.owner,stamp);assert.equal(r.roomKey,stock.roomKey);
 assert(Math.abs(r.centerY-stock.worldCenter.y-(WORKSHOP_SIZE[1]-.67)/2)<1e-8);
 const candidate={...stock,bounds:r.bounds,centerM:[stock.centerM[0],WORKSHOP_SIZE[1]/2,stock.centerM[2]] as const};
 const altered=rows.map(q=>q===stock?candidate:q);assert.equal(altered.length,rows.length);assert(verifyRetainedResidenceRoutes(p,altered,exterior));
 const ground=new Set<string>();
 for(let k=0;k<model.positions.length;k+=3)if(Math.abs(model.positions[k+1]+.5)<1e-5){
  const x=model.positions[k]*WORKSHOP_SIZE[0],z=model.positions[k+2]*WORKSHOP_SIZE[2],yaw=stock.yawRad;
  const px=stock.centerM[0]+x*Math.cos(yaw)+z*Math.sin(yaw),pz=stock.centerM[2]-x*Math.sin(yaw)+z*Math.cos(yaw);
  assert.equal(residenceFootSupport(p.shell,px,pz,{minYM:-.001,maxYM:.001}),0);ground.add(px.toFixed(5)+"/"+pz.toFixed(5));
 }
 assert(ground.size>=20);
 assert.equal(p.shell.roomPlan.partitions.length,2);assert(p.shell.roomPlan.partitions.every(p=>retainedFixtureClearOfDoorSweep(p,r.bounds,0)));
 for(const row of rows.filter(q=>q!==stock)){const a=row.bounds,b=r.bounds;assert(a.x0>=b.x1||a.x1<=b.x0||a.z0>=b.z1||a.z1<=b.z0||a.y0>=b.y1||a.y1<=b.y0);}
 const other=featuresFor(inspectionTile(site.otherX,site.otherZ)!).find(f=>f.kind==="residence"&&Math.hypot(f.x-site.otherX,f.z-site.otherZ)<.00001);assert(other?.ownerId);
 const non=sim.residentIdentityByCode(other.ownerId);assert(non&&non.role==="artisan"&&non.character!=="leatherworker_male");
 assert.equal(workshopReplacement(p,source,stock,stamp,stamp,access,non),undefined);
 assert.equal(workshopReplacement(p,source,stock,stamp,stamp,access,{...identity,character:non.character}),undefined);
 // Independent actual native non-leatherworker source: its existing retained
 // inventory must generate identically and never receive the alternate marker.
 const foreignTile=inspectionTile(site.otherX,site.otherZ)!;
 received=undefined;
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(q:Packet){received=q;}}});
 globalThis.fetch=async input=>{const url=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);if(url.protocol!=="file:")throw Error("Offline CPU test");return new Response(await readFile(url));};
 try{const {renderTileJob}=await import("../src/tile-render-worker.ts");await renderTileJob({tile:foreignTile,kind:"detail",includeResidenceInteriorSources:true},performance.now());}
 finally{globalThis.fetch=before;if(descriptor)Object.defineProperty(globalThis,"self",descriptor);else Reflect.deleteProperty(globalThis,"self");}
 const foreignData=(received as Packet|undefined)?.data;assert(foreignData?.detail);
 const foreignSource=foreignData.residenceInteriorSources?.find(q=>q.interiorId===other.code);assert(foreignSource?.ownerId&&foreignSource.closedLeafDetailRange);
 const foreignAccess=sim.residenceCameraAccess(non.code,foreignSource);assert(foreignAccess.ok&&foreignAccess.scope==="camera-only");
 const foreignLeaf=retainResidenceLeaf(foreignData.detail,foreignSource.closedLeafDetailRange);assert(foreignLeaf);
 const foreignExterior={tile:foreignTile,serial:9,sourceId:foreignSource.interiorId,geometry:foreignLeaf};
 const foreignSample=(d:number)=>finalSurfaceAt(foreignSource.entranceX-d*foreignSource.sinYaw*foreignSource.unitsPerMetreX,foreignSource.entranceZ-d*foreignSource.cosYaw*foreignSource.unitsPerMetreZ).surfaceHeight;
 const foreignFacts=residenceRuntimeLayoutFactsNeeded(WORLD_SEED,foreignSource,foreignTile)?{identity:non,zone:climateSampleAt(sourceToLonLat(foreignSource.centreX,foreignSource.centreZ),foreignSource.centreY).zone}:undefined;
 const foreignPacket=buildResidenceTileShell(foreignTile,WORLD_SEED,foreignSource,{outsideY:foreignSample(-.2),insideY:foreignSample(.2)},{groundFloorRenderLiftM:.035,layoutFacts:foreignFacts,nativeExterior:foreignExterior,requireNativeExterior:true});assert(foreignPacket);
 const foreignStamp={tileKey:foreignTile.key,serial:9,seed:WORLD_SEED,interiorId:foreignSource.interiorId},foreignInput={tile:foreignTile,packet:foreignPacket,source:foreignSource,installed:foreignStamp,opened:foreignStamp,access:foreignAccess,inventory:{stamp:foreignStamp,complete:true as const,fixtures:[]}};
 const foreignRows=planGenericHomeDressing(foreignInput);
 assert(foreignRows.length>0);assert.deepEqual(planGenericHomeDressing(foreignInput),foreignRows);
 assert(foreignRows.every(row=>!workshopReplacement(foreignPacket,foreignSource,row,foreignStamp,foreignStamp,foreignAccess,non)));

 assert.equal(workshopReplacement(p,source,stock,stamp,{...stamp,serial:8},access,identity),undefined);
 assert.equal(workshopReplacement(p,source,stock,stamp,stamp,undefined,identity),undefined);
 const props=rows.map(q=>{const art={family:"residence",kind:q.recipe.key,variant:q.recipe.condition==="maintained"?0:1} as const;return {id:q.id,art,x:q.worldCenter.x,z:q.worldCenter.z,y:q.worldCenter.y,yaw:q.yawRad,...(q===stock?{workshopReplacement:r}:{})};});
 const roster={id:"residence/"+source.interiorId,serial:7,residenceLightRoom:r.roomKey};
 const candidates=props.map(row=>({id:row.id,row,group:themedArtId(row.art),triangles:themedArtGeometry(row.art)!.triangles,distanceM:2,workshop:workshopSlot(roster,row)}));
 const load={state:"ready" as const,body:{geometry:model,pixels:[]},ensure(){}};
 const select=(admit:boolean)=>selectWorkshopCandidates(candidates,"low",new Set(),load,q=>({...q,row:{...q.row,art:WORKSHOP_ART,y:r.centerY},group:WORKSHOP_GROUP,triangles:168}),()=>false,()=>admit);
 const yes=select(true);assert.equal(yes.rows.filter(q=>q.group===WORKSHOP_GROUP).length,1);assert.deepEqual(yes.rows.map(q=>q.id),candidates.map(q=>q.id));
 assert.equal(select(false).rows,candidates);assert(yes.rows.every((q,i)=>q===candidates[i]||q.id===stock.id));
 assert.equal(workshopSlot({...roster,serial:8},props.find(q=>q.id===stock.id)!),undefined);
 assert.equal(model.triangles,168);
 assert.deepEqual(model.png.map(hash),["ade3dc6932aadad1f1d27fe57ffccef2226a69588bbc49feea44c8857482a483","ec997af22bb4d3515839fee3ec3752d61102ddd73f7a57d100debf45222992a4"]);
 console.log(JSON.stringify({seed,owner:identity.code,room:r.roomKey,rows:rows.length,foreignRows:foreignRows.length,ground:ground.size,stockTriangles:candidates.find(q=>q.id===stock.id)?.triangles,modelTriangles:168,bounds:r.bounds,lift:stock.sceneCenterM[1]-stock.centerM[1]}));
});
