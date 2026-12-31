import test from "node:test";
import assert from "node:assert/strict";
import {WORLD_SEED,featuresFor,finalSurfaceAt,resolvedSettlementHomeDoorFor} from "../src/world.ts";
import {villages} from "../src/geography.ts";
import {LazySimulation,residentAt,isHomeIndoorArrivalReceipt} from "../src/simulation.ts";
import {tickAtLocalTime} from "../src/clock.ts";
import {inspectionTile} from "../src/inspection-view.ts";
import {buildTile} from "../src/geometry.ts";
import {rebuildNaturalSurface} from "../src/natural-surface-mesh.ts";
import {refineTileSurfacePresentation} from "../src/surface-refinement.ts";
import {convertTileGeometryToEnu,LocalRenderFrame} from "../src/render-frame.ts";
import {retainResidenceLeaf} from "../src/residence-detail-leaf.ts";
import {climateSampleAt} from "../src/climate.ts";
import {sourceToLonLat} from "../src/planet.ts";
import {buildResidenceTileShell,residenceRuntimeLayoutFactsNeeded} from "../src/residence-tile-shell.ts";
import {planGenericHomeDressing} from "../src/residence-dressing-generic.ts";
import {residenceDressingRuntime} from "../src/residence-dressing-runtime.ts";
import {buildResidenceWalkContact} from "../src/residence-walk-contact.ts";
import {inspectionCollision} from "../src/inspection-contact.ts";
import {INSPECTION_BODY} from "../src/inspection-locomotion.ts";
import {nativeHomeIndoorPath,nativeHomeSleepingPose,residentHomeIndoorPose} from "../src/resident-home-indoor.ts";
import {createHomeResidentPresentation,homeResidentCameraRoom,homeResidentEntryRoom} from "../src/resident-home-presentation.ts";
import {createResidenceDressingStream} from "../src/residence-dressing-stream.ts";
import {PROP_PHYSICS_PROFILES} from "../src/prop-physics-profile.ts";
import {GOOD_ROAD_WALK_SPEED_MPS} from "../src/travel.ts";
import {residenceActualPlane} from "../src/residence-room-light.ts";
import type {Geometry} from "../src/geometry-core.ts";

test("1466 native single-storey Hollowford sleeping room: same resident, supported 2D anchor, no counterfeit arrival or duplicate", {skip:WORLD_SEED!=="ADVISOR-0126-ALDERWICK"},()=>{
 const place=villages.find(p=>p.code===WORLD_SEED+"/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/0/VILLAGE/0");assert(place);
 const index=9,owner=place.code+"/RESIDENT/9",home=place.code+"/RESIDENCE/9",f={x:-48952.642854145975,z:11612.012358859394};
 const sim=new LazySimulation(),tick=tickAtLocalTime(86,9*3600,place.canonicalPosition.lon);sim.tick=tick;
 const receipt=sim.homeIndoorArrivalByCode(owner);assert(receipt&&isHomeIndoorArrivalReceipt(receipt));
 assert.equal(receipt.resident.activity,"sleep");assert.equal(receipt.resident.homeIndoorTiming!.entryActivity,"rest");
 const tile=inspectionTile(f.x,f.z)!;assert(tile);
 const feature=featuresFor(tile).find(q=>q.kind==="residence"&&q.ownerId===owner&&q.code.endsWith("/"+home));assert(feature);
 const empty:Geometry={positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()};
 const natural=rebuildNaturalSurface(tile,empty);let data=buildTile(tile,{skipBaseTerrain:natural.replaced,includeResidenceInteriorSources:true});
 if(natural.replaced)data.terrain=natural.geometry;
 data=refineTileSurfacePresentation(tile,data,natural.replaced,natural.waterBoundary4);convertTileGeometryToEnu(tile,data);
 const source=data.residenceInteriorSources?.find(q=>q.interiorId===feature.code);assert(source?.closedLeafDetailRange&&source.ownerId===owner);
 const leaf=retainResidenceLeaf(data.detail,source.closedLeafDetailRange);assert(leaf);
 const sample=(b:number)=>finalSurfaceAt(source.entranceX-b*source.sinYaw*source.unitsPerMetreX,source.entranceZ-b*source.cosYaw*source.unitsPerMetreZ).surfaceHeight;
 const access=sim.residenceCameraAccess(owner,source);assert(access.ok&&access.scope==="camera-only");
 assert(!sim.residenceCameraAccess(place.code+"/RESIDENT/2",source).ok);
 const facts=residenceRuntimeLayoutFactsNeeded(WORLD_SEED,source,tile)?{identity:sim.residentIdentityByCode(owner),zone:climateSampleAt(sourceToLonLat(source.centreX,source.centreZ),source.centreY).zone}:undefined;
 const stamp={tileKey:tile.key,serial:1,seed:WORLD_SEED,interiorId:source.interiorId};
 const packet=buildResidenceTileShell(tile,WORLD_SEED,source,{outsideY:sample(-.2),insideY:sample(.2)},
 {groundFloorRenderLiftM:.035,preparePhysicsProps:true,layoutFacts:facts,nativeExterior:{tile,sourceId:source.interiorId,serial:1,geometry:leaf},requireNativeExterior:true});assert(packet);
 // Full actual native fixture register for this small one-storey test owner,
 // including ordinary authored/retained dressing (physical pilot included by planner).
 const dressing=packet.livedIn?residenceDressingRuntime(packet,stamp,stamp):planGenericHomeDressing({tile,packet,source,installed:stamp,opened:stamp,access,inventory:{stamp,complete:true,fixtures:[]}});
 const inventory={complete:true as const,interiorId:source.interiorId,tileKey:tile.key,fixtures:dressing.map(q=>q.bounds)};
 console.log("native layout",packet.shell.roomPlan?.rooms,receipt.resident.homeIndoorTiming,receipt.resident.activity,dressing.length);

 assert.equal(packet.shell.storeys,1);
 const bedroom=packet.shell.roomPlan?.rooms.find(q=>q.purpose==="sleeping");assert(bedroom?.lateral);
 assert.equal(nativeHomeIndoorPath(WORLD_SEED,receipt,source,packet,tile,inventory),undefined,"historic bedroom transition is not fabricated");
 const pose=nativeHomeSleepingPose(WORLD_SEED,receipt,source,packet,tile,inventory,bedroom.id);
 assert(pose&&pose.indoorFloorOwned&&pose.roomKey===bedroom.id,"authentic bedroom floor supports stationary actor");
 assert(pose.inwardM>bedroom.near&&pose.inwardM<bedroom.far);
 assert.deepEqual(nativeHomeSleepingPose(WORLD_SEED,receipt,source,packet,tile,inventory,bedroom.id),pose);
 assert.equal(nativeHomeSleepingPose(WORLD_SEED,{...receipt},source,packet,tile,inventory,bedroom.id),undefined,"uncertified arrival");
 assert.equal(nativeHomeSleepingPose(WORLD_SEED,receipt,source,packet,tile,inventory,homeResidentEntryRoom(packet)!.key),undefined,"not in an invented common-room spot");
 const blocked={x0:bedroom.lateral[0],x1:bedroom.lateral[1],z0:bedroom.near,z1:bedroom.far,y0:0,y1:2.2};
 assert.equal(nativeHomeSleepingPose(WORLD_SEED,receipt,source,packet,tile,{...inventory,fixtures:[...inventory.fixtures,blocked]},bedroom.id),undefined,"blocked entire bedroom");
 const stream=createResidenceDressingStream(packet,source.interiorId,roomKeys=>packet.livedIn?
   residenceDressingRuntime(packet,stamp,stamp,roomKeys):planGenericHomeDressing({tile,packet,source,installed:stamp,opened:stamp,access,roomKeys,inventory:{stamp,complete:true,fixtures:[]}}),
   q=>({id:q.id,art:{family:"residence" as const,kind:q.recipe.key,variant:0 as const},...q.worldCenter,yaw:q.yawRad}));
 const camera={acrossM:bedroom.lateral[1]-.35,inwardM:bedroom.near+.36,aboveFloorM:0};
 assert.equal(homeResidentCameraRoom(packet,camera)?.key,bedroom.id);
 stream.update(camera,1000,true);
 const rows=stream.groundFixtureRows(bedroom.id);assert(rows,"actual native bedroom ground inventory ready");
 const dynamic=(packet.physicsProps??[]).map(p=>{const [x,y,z]=p.centreM,[w,,d]=PROP_PHYSICS_PROFILES[p.profile].sizeM,r=Math.hypot(Math.hypot(w,d)*.5,.44);return {x0:x-r,x1:x+r,y0:0,y1:2,z0:z-r,z1:z+r};});
 const presenter=createHomeResidentPresentation(),input={stamp,opened:stamp,source,packet,tile,current:true,cameraOnly:true,actorCode:owner,
  tick,roomKey:bedroom.id,camera,receipt,rows,dynamic,streetCodes:[],actorLimit:8};
 const visual=presenter.resolve(input);assert(visual&&visual.resident.code===owner&&visual.pose.roomKey===bedroom.id);
 console.log(JSON.stringify({owner,bedroom:bedroom.id,pose:visual.pose,world:visual.world,fixtures:rows.length,partitions:packet.shell.roomPlan?.partitions}));
 assert.deepEqual(presenter.resolve(input)?.world,visual.world,"unchanged actor anchor reused");
 assert.equal(presenter.resolve({...input,receipt:undefined}),undefined);
 assert.equal(presenter.resolve({...input,rows:undefined}),undefined);
 assert.equal(presenter.resolve({...input,opened:{...stamp,serial:2}}),undefined);
 assert.equal(presenter.resolve({...input,streetCodes:[owner]}),undefined);
 assert.equal(presenter.resolve({...input,camera:{acrossM:0,inwardM:1.2,aboveFloorM:0}}),undefined,"adjacent room does not draw through wall");
 assert.equal(presenter.resolve({...input,tick:tick+1}),undefined,"stale receipt");
 const obstructed={...input,dynamic:[...dynamic,blocked]};
 assert.equal(presenter.resolve(obstructed),undefined);assert.equal(presenter.resolve(obstructed),undefined);
 sim.tick=tickAtLocalTime(86,21*3600,place.canonicalPosition.lon);assert.equal(sim.homeIndoorArrivalByCode(owner),undefined,"on duty away from house");
});
