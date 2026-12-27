import test from "node:test";
import assert from "node:assert/strict";
import {WORLD_SEED,featuresFor,finalSurfaceAt} from "../src/world.ts";
import {LazySimulation} from "../src/simulation.ts";
import {inspectionTile} from "../src/inspection-view.ts";
import {buildTile} from "../src/geometry.ts";
import {rebuildNaturalSurface} from "../src/natural-surface-mesh.ts";
import {refineTileSurfacePresentation} from "../src/surface-refinement.ts";
import {convertTileGeometryToEnu} from "../src/render-frame.ts";
import {retainResidenceLeaf} from "../src/residence-detail-leaf.ts";
import {climateSampleAt} from "../src/climate.ts";
import {sourceToLonLat} from "../src/planet.ts";
import {buildResidenceTileShell,residenceRuntimeLayoutFactsNeeded} from "../src/residence-tile-shell.ts";
import {debugHomeDressingView,planGenericHomeDressing} from "../src/residence-dressing-generic.ts";
import {residenceDressingRooms,createResidenceDressingStream} from "../src/residence-dressing-stream.ts";
import {inspectDoorMode} from "../src/debug-mode.ts";
import {verifyRetainedResidenceRoutes} from "../src/residence-layout-admission.ts";
const cases={
 "ADVISOR-0126-ALDERWICK":{x:-48946.21648808209,z:11612.698514395777,roomIndex:1},
 "ADVISOR-0126-KERRAN":{x:-32922.57825707561,z:9328.210338870394,roomIndex:0}
};
test("exact native open Debug room retains ordinary owner furnishings without owner or write authority",()=>{
 const c=cases[WORLD_SEED as keyof typeof cases];assert(c);const tile=inspectionTile(c.x,c.z)!;
 // Actual canonical native feature. Coordinates only in test fixtures.
 const feature=featuresFor(tile).find(f=>f.kind==="residence"&&Math.hypot(f.x-c.x,f.z-c.z)<.00001);assert(feature);
 const empty={positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()};
 const natural=rebuildNaturalSurface(tile,empty),data=buildTile(tile,{skipBaseTerrain:natural.replaced,includeResidenceInteriorSources:true});
 if(natural.replaced)data.terrain=natural.geometry;
 const refined=refineTileSurfacePresentation(tile,data,natural.replaced,natural.waterBoundary4);convertTileGeometryToEnu(tile,refined);
 const source=refined.residenceInteriorSources?.find(q=>q.interiorId===feature.code);assert(source?.ownerId&&source.closedLeafDetailRange);
 const leaf=retainResidenceLeaf(refined.detail,source.closedLeafDetailRange);assert(leaf);
 const sim=new LazySimulation(),access=sim.residenceCameraAccess(source.ownerId,source);assert(access.ok);
 const visitor=sim.residenceCameraAccess(undefined,source);assert(!visitor.ok);
 const sample=(b:number)=>finalSurfaceAt(source.entranceX-b*source.sinYaw*source.unitsPerMetreX,source.entranceZ-b*source.cosYaw*source.unitsPerMetreZ).surfaceHeight;
 const layoutFacts=residenceRuntimeLayoutFactsNeeded(WORLD_SEED,source,tile)?{identity:sim.residentIdentityByCode(source.ownerId),zone:climateSampleAt(sourceToLonLat(source.centreX,source.centreZ),source.centreY).zone}:undefined;
 const stamp={tileKey:tile.key,serial:1,seed:WORLD_SEED,interiorId:source.interiorId};
 const nativeExterior={tile,sourceId:source.interiorId,serial:stamp.serial,geometry:leaf};
 const packet=buildResidenceTileShell(tile,WORLD_SEED,source,{outsideY:sample(-.2),insideY:sample(.2)},
  {groundFloorRenderLiftM:.035,preparePhysicsProps:true,layoutFacts,nativeExterior,requireNativeExterior:true});assert(packet&&!packet.livedIn&&!packet.physicsProps?.length);
 const input={tile,source,packet,installed:stamp,opened:stamp,layoutFacts:packet.shell.storeys===2?layoutFacts:undefined,inventory:{stamp,complete:true as const,fixtures:[]}};
 const normal=planGenericHomeDressing({...input,access});assert(normal.length>0);
 assert.equal(inspectDoorMode(visitor.ok,false,true),"denied");
 assert.equal(inspectDoorMode(visitor.ok,true,false),"denied");
 assert.equal(inspectDoorMode(visitor.ok,true,true),"debug");
 assert.deepEqual(planGenericHomeDressing(input),[],"locked/ordinary non-owner no props");
 assert.deepEqual(planGenericHomeDressing({...input,debugReadOnly:stamp}),[],"ordinary open stamp alone is not a Debug view receipt");
 assert.deepEqual(planGenericHomeDressing({...input,debugReadOnly:debugHomeDressingView(stamp,stamp,true,false,access.ok)}),[]);
 assert.deepEqual(planGenericHomeDressing({...input,debugReadOnly:debugHomeDressingView(stamp,undefined,true,true,access.ok)}),[]);
 assert.deepEqual(planGenericHomeDressing({...input,opened:{...stamp,serial:2},debugReadOnly:stamp}),[]);
 assert.deepEqual(planGenericHomeDressing({...input,debugReadOnly:{...stamp,seed:"wrong"}}),[]);
 assert.equal(debugHomeDressingView(stamp,stamp,true,true,false),undefined,"missing canonical owner source proof");
 const debugReadOnly=debugHomeDressingView(stamp,stamp,true,true,access.ok);assert(debugReadOnly);
 const debug=planGenericHomeDressing({...input,debugReadOnly});assert.deepEqual(debug,normal,"same exact native IDs, geometry, support and fixture bounds");
 assert(!sim.residenceCameraAccess(undefined,source).ok,"read-only rendering token cannot change access");
 assert(verifyRetainedResidenceRoutes(packet,debug,nativeExterior),"unchanged genuine door/route support and clear furnishings");
 for(const [l,n,r,f] of packet.shell.roomPlan?.circulation??[])for(const row of debug){const b=row.bounds;assert(!(b.x0<r&&b.x1>l&&b.z0<f&&b.z1>n),"native exclusive corridor receives no fixture");}
 const rooms=residenceDressingRooms(packet,source.interiorId),room=rooms[c.roomIndex];assert(room);
 const wanted=debug.filter(r=>r.roomKey===room.key);assert(wanted.length>0);
 let calls=0;
 const stream=createResidenceDressingStream(packet,source.interiorId,roomKeys=>{calls++;return planGenericHomeDressing({...input,debugReadOnly,roomKeys});},d=>({id:d.id,art:{family:"residence",kind:d.recipe.key,variant:0},...d.worldCenter,yaw:d.yawRad}));
 assert.deepEqual(stream.update({acrossM:0,inwardM:-.2,aboveFloorM:0},1000,true),[]);assert.equal(calls,0,"outside portal never generates furniture");
 const [l,n,r,f]=room.rect;
 const camera=WORLD_SEED==="ADVISOR-0126-ALDERWICK"?packet.placement.fromWorld({x:-67.217262/360*262144,z:15.948012/360*262144,y:36.5}):{acrossM:(l+r)*.5,inwardM:(n+f)*.5,aboveFloorM:0};
 assert(camera.acrossM>=l&&camera.acrossM<=r&&camera.inwardM>=n&&camera.inwardM<=f,"actual specified room");
 assert.deepEqual(stream.update(camera,1000,false),[]);assert.equal(calls,0,"existing admission budget retained");
 const shown=stream.update(camera,1000,true),ids=new Set(shown.map(p=>p.id));assert(wanted.every(q=>ids.has(q.id)),"admit actual current room's original furnishings first");assert.equal(calls,1);
 console.log(JSON.stringify({seed:WORLD_SEED,feature:feature.name,owner:source.ownerId,home:source.interiorId,room:room.key,local:camera,all:debug.length,roomProps:wanted.map(r=>({id:r.id,kind:r.recipe.key,bounds:r.bounds})),shown:shown.length}));
});
