import assert from "node:assert/strict";
import test from "node:test";
import {readFile} from "node:fs/promises";
import type {TileGeometry} from "../src/geometry-core.ts";
Object.assign(globalThis,{__ADVISOR_SEED__:"ADVISOR-0126-ALDERWICK"});
test("actual three native shack entrances receive matching .95m facade, entry and one-room plan; diagonal Thornmore crossing and return",async t=>{
 const {WORLD_SEED,featuresFor,finalSurfaceAt}=await import("../src/world.ts");
 const {inspectionTile,inspectionHalo}=await import("../src/inspection-view.ts");
 const {residenceInteriorSource}=await import("../src/residence-interior-source.ts");
 const {buildResidenceEntryPlan}=await import("../src/residence-entry-plan.ts");
 const {placeResidenceEntry}=await import("../src/residence-entry-placement.ts");
 const {buildResidenceTileShell,planResidencePrewarmShell}=await import("../src/residence-tile-shell.ts");
 const {residenceDressingRooms,createResidenceDressingStream}=await import("../src/residence-dressing-stream.ts");
 const {residenceRoomPendant}=await import("../src/residence-room-light.ts");
 const {planGenericHomeDressing}=await import("../src/residence-dressing-generic.ts");
 const {captureInspectionTileSource}=await import("../src/inspection-detail-cache.ts");
 const {buildInspectionNativeIndex}=await import("../src/inspection-native-index.ts");
 const {LocalRenderFrame}=await import("../src/render-frame.ts");
 const {CANONICAL_METRES_PER_SOURCE_UNIT:SCALE}=await import("../src/planet.ts");
 const {createInspectionNativeWorld}=await import("../src/inspection-native-world.ts");
 const {INSPECTION_BODY}=await import("../src/inspection-locomotion.ts");
 const {retainResidenceLeaf,prepareExteriorLeaf}=await import("../src/residence-detail-leaf.ts");
 const {startRoomHinge,advanceRoomHinge}=await import("../src/residence-door-hinge.ts");
 const {LazySimulation}=await import("../src/simulation.ts");
 assert.equal(WORLD_SEED,"ADVISOR-0126-ALDERWICK");
 type P={data?:TileGeometry;natural?:{surfaceVertices:number};error?:string};let packet:P|undefined;
 const before=globalThis.fetch,self=Object.getOwnPropertyDescriptor(globalThis,"self");
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(p:P){packet=p;}}});
 globalThis.fetch=async input=>{const url=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);assert.equal(url.protocol,"file:");return new Response(await readFile(url));};
 t.after(()=>{globalThis.fetch=before;if(self)Object.defineProperty(globalThis,"self",self);else Reflect.deleteProperty(globalThis,"self");});
 const {renderTileJob}=await import("../src/tile-render-worker.ts");
 for(const [name,x,z] of [["Thornmore House",-49363.285114741535,20831.511320850503],["Grey House",-49730.82368102716,11594.142006631399],["Stonewright House",-49732.99594550518,11597.14051364309]] as const){
  const tile=inspectionTile(x,z)!;const f=featuresFor(tile).find(f=>f.kind==="residence"&&f.name===name&&Math.abs(f.x-x)<1e-8&&Math.abs(f.z-z)<1e-8);assert(f);
  const initial=residenceInteriorSource(f,tile.size)!;assert(initial);assert.equal(initial.openingWidthM,.95);
  assert.equal(buildResidenceEntryPlan(WORLD_SEED,{...initial,openingWidthM:.72}),undefined);
  assert.equal(initial.authoredRoomCount,1);assert.equal(initial.authoredStoreys,1);assert.equal(initial.layoutHints?.houseType,"shack");
  const indices=new Map<string,NonNullable<ReturnType<typeof buildInspectionNativeIndex>>>();let owner:TileGeometry|undefined;
  const ring=name==="Thornmore House"?inspectionHalo(tile)!:[tile];
  for(const q of ring){packet=undefined;await renderTileJob({tile:q,kind:"detail",includeResidenceInteriorSources:true},performance.now());const p=packet as P|undefined;
   assert(p?.data&&p.natural,p?.error);const rec=captureInspectionTileSource(p.natural.surfaceVertices,p.data);assert(rec);
   const idx=buildInspectionNativeIndex(...rec.layerArgs);assert(idx);indices.set(q.key,idx);if(q.key===tile.key)owner=p.data;
  }
  assert(owner);const src=owner.residenceInteriorSources?.find(s=>s.interiorId===f.code);assert(src?.closedLeafDetailRange);
  assert.equal(src.openingWidthM,.95);assert.equal(src.closedLeafDetailRange[1]-src.closedLeafDetailRange[0],30);
  const plan=buildResidenceEntryPlan(WORLD_SEED,src);assert(plan);assert(planResidencePrewarmShell(tile,WORLD_SEED,src,plan));
  const placement=placeResidenceEntry(WORLD_SEED,src,plan,src.centreY);assert(placement);assert.equal(placement.closedLeaf.widthM,.99);
  const sim=new LazySimulation(),access=sim.residenceCameraAccess(f.ownerId,src);
  assert(access.ok);assert(!sim.residenceCameraAccess(undefined,src).ok);
  if(name!=="Thornmore House"){const shell=buildResidenceTileShell(tile,WORLD_SEED,src,{outsideY:src.centreY,insideY:src.centreY});assert(shell);assert.equal(residenceDressingRooms(shell,src.interiorId).length,1);continue;}
  const frame=new LocalRenderFrame(src.entranceX,src.entranceZ);
  const retained=retainResidenceLeaf(owner.detail,src.closedLeafDetailRange);assert(retained);
  const pivotWorld=placement.toWorld(-placement.closedLeaf.widthM/2,.34,0),pivot=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2).sourceToRender(pivotWorld.x,pivotWorld.z,pivotWorld.y);
  const pose=prepareExteriorLeaf(retained,pivot,frame.patchTransform(tile));let hinge=startRoomHinge(-.95,.34),ownerCurrent=false;
  const world=createInspectionNativeWorld({frame,index:q=>indices.get(q.key),tileAtSource:p=>inspectionTile(p.x,p.z),neighbourhood:inspectionHalo,
   isDryWalkable(p){const s=finalSurfaceAt(p.x,p.z);return s.walkable&&s.water.kind==="none"&&s.deckHeight===null;},
   openResidenceLeaf:(q,id)=>ownerCurrent&&q.key===tile.key&&id===src.interiorId,activeResidenceLeaf:bounds=>ownerCurrent?pose.solidsAt(hinge.angle,bounds):[]});
  function at(a:number,d:number){const p=placement.toWorld(a,d),r=frame.sourceToRender(p.x,p.z,p.y);const feet={x:r.x*SCALE,z:r.z*SCALE,y:r.y*SCALE};const g=world.ground(feet.x,feet.z,INSPECTION_BODY.radiusM);assert(g?.walkable,"native support "+a+","+d);return {...feet,y:g.heightM};}
  const points=[-.95,-.52,-.2,0,.2,.45,.7,1.1,1.5].map(d=>at(0,d));
  const near=points[0],inside=points.at(-1)!;
  assert.equal(world.clear(near,inside,INSPECTION_BODY),false);
  ownerCurrent=true;assert.equal(world.clear(near,inside,INSPECTION_BODY),false);
  const player={across:placement.closedLeaf.widthM*.5,depth:-1.29,dx:0,dz:0,radius:INSPECTION_BODY.radiusM*Math.SQRT2};
  for(let i=0;i<18;i++)hinge=advanceRoomHinge(hinge,1/60,player,placement.closedLeaf.widthM);
  assert.ok(Math.abs(hinge.angle-86)<1e-8);
  for(let i=1;i<points.length;i++){
   assert(world.clear(points[i-1],points[i],INSPECTION_BODY),"inbound "+i);
   assert(world.clear(points[i],points[i-1],INSPECTION_BODY),"outbound "+i);
  }
  assert.equal(world.clear(at(.7,-.95),at(.7,.85),INSPECTION_BODY),false);
  ownerCurrent=false;assert.equal(world.clear(near,inside,INSPECTION_BODY),false);
  const shell=buildResidenceTileShell(tile,WORLD_SEED,src,{outsideY:points[2].y,insideY:points[4].y},{groundFloorRenderLiftM:.035,preparePhysicsProps:true});assert(shell);
  assert.equal(shell.shell.storeys,1);assert.equal(shell.shell.roomPlan,undefined);assert.equal(shell.shell.stairs.length,0);
  assert.equal(residenceDressingRooms(shell,src.interiorId).length,1);
  const stamp={tileKey:tile.key,serial:1,seed:WORLD_SEED,interiorId:src.interiorId};
  const rows=planGenericHomeDressing({tile,packet:shell,source:src,installed:stamp,opened:stamp,access,inventory:{stamp,complete:true,fixtures:[]}});
  assert.equal(rows.length,1);assert.equal(rows[0].recipe.key,"travel-trunk");assert(rows[0].bounds.z0>=1.8);
  const room=residenceDressingRooms(shell,src.interiorId)[0],lamp=residenceRoomPendant(shell,tile,room,src.interiorId);assert(lamp,"actual low-ceiling fixture clears 1.88m");
  const stream=createResidenceDressingStream(shell,src.interiorId,()=>rows,r=>({id:r.id,art:{family:"residence",kind:r.recipe.key,variant:0},x:r.worldCenter.x,y:r.worldCenter.y,z:r.worldCenter.z,yaw:r.yawRad}),r=>residenceRoomPendant(shell,tile,r,src.interiorId));
  assert.equal(stream.update({acrossM:0,inwardM:-.2,aboveFloorM:0},1000,true).length,0);
  assert.equal(stream.update({acrossM:0,inwardM:.5,aboveFloorM:0},1200,true).length,2);
  assert.equal(stream.update({acrossM:0,inwardM:1.5,aboveFloorM:0},1400,true).length,2);
  assert.equal(stream.evidence().roomCount,1);
  t.diagnostic(JSON.stringify({name,owner:f.ownerId,tile:tile.key,ring:ring.length,opening:src.openingWidthM,angle:hinge.angle,points,storage:rows[0].bounds}));
 }
});
