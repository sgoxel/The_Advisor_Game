import test from "node:test";
import {readFileSync} from "node:fs";
import {proveHomeResidentDialogue,isHomeResidentDialogueProof} from "../src/resident-home-dialogue.ts";
import {createCampaignPlayerInvitationAuthority,type InvitationVerifiedFrame} from "../src/campaign-player-invitation.ts";
import {ResidentInvitations,type InvitationObservation} from "../src/resident-invitation.ts";
import {createCampaign} from "../src/campaign.ts";
import {initialEvidenceClock,type EvidenceClockState} from "../src/evidence-clock.ts";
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
import {nativeHomeIndoorPath,residentHomeIndoorPose} from "../src/resident-home-indoor.ts";
import {createHomeResidentPresentation,homeResidentEntryRoom} from "../src/resident-home-presentation.ts";
import {createResidenceDressingStream} from "../src/residence-dressing-stream.ts";
import {PROP_PHYSICS_PROFILES} from "../src/prop-physics-profile.ts";
import {GOOD_ROAD_WALK_SPEED_MPS} from "../src/travel.ts";
import {residenceActualPlane} from "../src/residence-room-light.ts";
import type {Geometry} from "../src/geometry-core.ts";
const fixtures={
 "ADVISOR-0126-ALDERWICK":{x:-48949.5081983319,z:11606.877119181345},
 "ADVISOR-0126-KERRAN":{x:-30818.430299504722,z:14953.6824095376}
};
test("native exact home entry arrival, room floor path and absent/blocked/closed wall negatives",()=>{
 assert(WORLD_SEED in fixtures);const f=fixtures[WORLD_SEED as keyof typeof fixtures],place=villages[0],index=1;
 const owner=place.code+"/RESIDENT/1",home=place.code+"/RESIDENCE/1",door=resolvedSettlementHomeDoorFor(place,index);assert(door);
 const tick=(second:number)=>tickAtLocalTime(2,second,place.canonicalPosition.lon);
 const late=residentAt(place,index,tick(83260));assert(late.grounded&&late.indoors&&late.route===late.homeEntrance);
 assert.equal(late.x,door.x);assert.equal(late.z,door.z);assert(late.homeIndoorTiming?.arrivedTick!==undefined);
 const arrived=late.homeIndoorTiming.arrivedTick;
 const sim=new LazySimulation();sim.tick=Math.floor(arrived);if(arrived%1!==0)assert.equal(sim.homeIndoorArrivalByCode(owner),undefined,"actual pre-arrival walking cannot be indoors");sim.tick=Math.ceil(arrived);
 const receipt=sim.homeIndoorArrivalByCode(owner);assert(receipt&&isHomeIndoorArrivalReceipt(receipt));
 assert.equal(receipt.resident.homeIndoorTiming!.arrivedTick,arrived);
 assert.equal(receipt.resident.homeBuilding,home);assert.equal(receipt.resident.x,door.x);assert.equal(receipt.resident.z,door.z);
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
 const path=nativeHomeIndoorPath(WORLD_SEED,receipt,source,packet,tile,inventory);assert(path,"actual current native reachable ground-floor entry anchor required");
 assert.deepEqual(nativeHomeIndoorPath(WORLD_SEED,receipt,source,packet,tile,inventory),path);
 assert.equal(nativeHomeIndoorPath(WORLD_SEED,{...receipt},source,packet,tile,inventory),undefined,"unowned synthetic arrival receipt");
 assert.equal(nativeHomeIndoorPath(WORLD_SEED,receipt,{...source,ownerId:place.code+"/RESIDENT/2"},packet,tile,inventory),undefined);
 assert.equal(nativeHomeIndoorPath(WORLD_SEED,receipt,source,packet,tile,{...inventory,tileKey:tile.key+"/wrong"}),undefined);
 assert.equal(nativeHomeIndoorPath(WORLD_SEED,receipt,source,packet,tile,{...inventory,fixtures:[...inventory.fixtures,{x0:-.45,x1:.45,z0:.5,z1:.95,y0:0,y1:1.8}]}),undefined,"explicit synthetic fixture obstruction negative");
 const entry=residentHomeIndoorPose(path,receipt,packet,inventory);assert(entry&&Math.hypot(entry.acrossM,entry.inwardM)<=GOOD_ROAD_WALK_SPEED_MPS*(receipt.tick-arrived)+1e-8,"first actual sample moves only elapsed Fantasy seconds, no teleport");
 sim.tick=Math.ceil(arrived)+8;
 const after=sim.homeIndoorArrivalByCode(owner);assert(after);
 const pose=residentHomeIndoorPose(path,after,packet,inventory);assert(pose?.phase==="arrived"&&pose.indoorFloorOwned&&pose.roomKey===path.roomKey);
 // Stage 2 uses the exact same actual generated native room stream receipts
 // (not an empty assumed inventory or the entire residence prebuilt).
 const room=homeResidentEntryRoom(packet);assert(room&&room.key===path.roomKey);
 const stream=createResidenceDressingStream(packet,source.interiorId,roomKeys=>packet.livedIn?
   residenceDressingRuntime(packet,stamp,stamp,roomKeys):planGenericHomeDressing({tile,packet,source,installed:stamp,opened:stamp,access,roomKeys,inventory:{stamp,complete:true,fixtures:[]}}),
   d=>({id:d.id,art:{family:"residence" as const,kind:d.recipe.key,variant:0 as const},...d.worldCenter,yaw:d.yawRad}));
 assert.equal(stream.groundFixtureRows(room.key),undefined);
 stream.update({acrossM:0,inwardM:.8,aboveFloorM:0},1000,true);
 const rows=stream.groundFixtureRows(room.key);assert(rows&&rows.every(r=>r.owner.serial===stamp.serial));
 const dynamic=(packet.physicsProps??[]).map(p=>{const [x,y,z]=p.centreM,[w,,d]=PROP_PHYSICS_PROFILES[p.profile].sizeM,r=Math.hypot(Math.hypot(w,d)*.5,.44);return {x0:x-r,x1:x+r,y0:y-r,y1:y+r,z0:z-r,z1:z+r};});
 const presentation=createHomeResidentPresentation(),input={stamp,opened:stamp,source,packet,tile,current:true,cameraOnly:true,actorCode:owner,tick:after.tick,
  camera:{acrossM:0,inwardM:2.1,aboveFloorM:0},receipt:after,rows,dynamic,streetCodes:[],actorLimit:8};
 const visual=presentation.resolve(input);assert(visual&&visual.resident.code===owner&&visual.pose.roomKey===room.key,"actual current entered home has supported same resident world feet");
 assert.deepEqual(visual.world,packet.placement.toWorld(pose.acrossM,pose.inwardM,0));
 assert.equal(presentation.resolve({...input,current:false}),undefined);
 assert.equal(presentation.resolve({...input,opened:{...stamp,serial:2}}),undefined);
 assert.equal(presentation.resolve({...input,bodyActor:owner}),undefined);
 assert.equal(presentation.resolve({...input,cameraOnly:false}),undefined);
 assert.equal(presentation.resolve({...input,streetCodes:[owner]}),undefined);
 assert.equal(presentation.resolve({...input,streetCodes:Array.from({length:8},(_,i)=>"other/"+i)}),undefined);
 assert.equal(presentation.resolve({...input,rows:undefined}),undefined);
 assert.equal(presentation.resolve({...input,dynamic:undefined}),undefined);
 assert.equal(presentation.resolve({...input,camera:{...input.camera,inwardM:-1}}),undefined);
 assert.equal(presentation.resolve({...input,camera:{...input.camera,acrossM:packet.shell.floors[0].panels[0][2]+.1}}),undefined);
 assert.equal(presentation.resolve({...input,receipt:undefined}),undefined);
 assert.equal(presentation.resolve({...input,tick:after.tick+1}),undefined);
 // #1412 only the existing current #360 awake rendered owner, same room,
 // true native contact path and exact current host frame can start a question.
 const qContact=buildResidenceWalkContact(packet.shell,0,{project(x,z,y){return{x,z,y};},local(x,z){return{acrossM:x,inwardM:z};}},()=>0,false,()=>[...rows.map(r=>r.bounds),...dynamic].map(b=>({minX:b.x0,maxX:b.x1,minZ:b.z0,maxZ:b.z1,minY:b.y0,maxY:b.y1})));assert(qContact);
 const qWorld=inspectionCollision({supports:(x,z)=>qContact.ground(x,z,.26,.01)?.hit,solids:qContact.solids});
 const camera={x:input.camera.acrossM,y:input.camera.aboveFloorM,z:input.camera.inwardM},anchor={x:visual.pose.acrossM,y:0,z:visual.pose.inwardM};
 const clear=()=>qWorld.clear({...camera,y:1.25},{...anchor,y:1.25},{radiusM:.035,heightM:.08})===true;
 const proofInput={visual,packet,stamp,tick:after.tick,cameraLocal:input.camera,camera,rendered:anchor,authority:anchor,grounded:true,drawable:true,clear};
 console.log("indoor awake candidate",WORLD_SEED,visual.resident.activity,camera,anchor,clear());
 const proof=proveHomeResidentDialogue(proofInput);
 assert(proof,"actual awake same-room native path and clear current fixture ray");
 assert(isHomeResidentDialogueProof(proof,owner,after.tick));
 assert(!isHomeResidentDialogueProof({...proof},owner,after.tick));
 for(const extra of [{visual:{...visual}},{tick:after.tick+1},{stamp:{...stamp,serial:2}},{clear:()=>false},{grounded:false},{drawable:false},{cameraLocal:{...input.camera,inwardM:-1}},{rendered:{...anchor,x:anchor.x+1}}])assert(!proveHomeResidentDialogue({...proofInput,...extra}));
 const campaign=createCampaign(1735689600000,WORLD_SEED);let activeProof:typeof proof|undefined=proof,dialogueFrame:InvitationVerifiedFrame|undefined,evidence:EvidenceClockState=initialEvidenceClock;
 const storage=new Map<string,string>(),authority=createCampaignPlayerInvitationAuthority({worldSeed:WORLD_SEED,activeCampaign:()=>campaign,persistedCampaign:()=>campaign,
  tick:()=>after.tick,nowMs:()=>1000,resident:code=>code===owner?visual.resident:undefined,indoor:()=>activeProof,
  storage:()=>({getItem:k=>storage.get(k)??null,setItem:(k,v)=>{storage.set(k,v);},removeItem:k=>{storage.delete(k);}}),frame:()=>dialogueFrame,evidence:()=>evidence,setEvidence:s=>{evidence=s;}});
 const pair=authority.pairFor(owner);assert(pair);
 const o:InvitationObservation={pair,tick:after.tick,snapshotTick:after.tick,nowMs:1000,sampleAtMs:1000,playable:true,foreground:true,paused:false,rendered:true,visible:true,reachable:true,groundedPlayer:true,distanceM:Math.hypot(anchor.x-camera.x,anchor.z-camera.z),levelGapM:0,indoor:proof};
 const quiz={id:"indoor-topic",question:"Would you like to share a thought?",answers:[
  {id:"warm",text:"Yes, gladly.",values:["sociability" as const],tone:"respectful" as const},{id:"wait",text:"Perhaps later.",values:["prudence" as const],tone:"neutral" as const},{id:"decline",text:"No, thank you.",values:["honesty" as const],tone:"neutral" as const}]};
 dialogueFrame={observation:o,terminalVerified:false};const model=new ResidentInvitations(authority.authority),pending=model.offer(o,[quiz]);assert(pending);
 const terminal={...o,presentedKey:pending.promptKey};dialogueFrame={observation:terminal,terminalVerified:true};const consequence=model.answer(terminal,pending.key,"warm");assert(consequence);
 activeProof=undefined;assert.equal(authority.commit(consequence),"refused");activeProof=proof;assert.equal(authority.commit(consequence),"saved");assert.equal(storage.size,1);assert.equal(authority.commit(consequence),"refused");
 const clone={...o,indoor:{...proof}};dialogueFrame={observation:clone,terminalVerified:true};assert(!new ResidentInvitations(authority.authority).offer(clone,[quiz]));
 console.log("native indoor conversation proof",JSON.stringify({seed:WORLD_SEED,owner,room:proof.roomKey,activity:visual.resident.activity,anchor,camera}));
 const changed={...input,dynamic:[...dynamic,{x0:-.55,x1:.55,y0:0,y1:2,z0:.5,z1:.95}]};
 assert.equal(presentation.resolve(changed),undefined,"changed physical roster hides until stable");
 assert.equal(presentation.resolve(changed),undefined,"stable changed obstruction also cannot admit native route");
 console.log("native stage2",JSON.stringify({seed:WORLD_SEED,room:room.key,fixtureRows:rows.length,dynamic:dynamic.length,feet:visual.world}));
 assert.deepEqual(residentHomeIndoorPose(path,after,packet,inventory),pose);assert.equal(residentHomeIndoorPose({...path},after,packet,inventory),undefined);assert.equal(residentHomeIndoorPose(path,after,packet,{...inventory}),undefined,"changed fixture snapshot needs reproof");
 const frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2);
 assert(residenceActualPlane(packet,frame,pose.acrossM,pose.inwardM,0,true));
 assert.equal(after.resident.x,door.x);assert.equal(after.resident.z,door.z);
 const contact=buildResidenceWalkContact(packet.shell,0,{project(x,z,y){return{x,z,y};},local(x,z){return{acrossM:x,inwardM:z};}},()=>0);assert(contact);
 const bounds=packet.shell.floors[0].panels[0],z=bounds[1]+(bounds[3]-bounds[1])*.25;
 const world=inspectionCollision({supports:(x,z)=>contact.ground(x,z,INSPECTION_BODY.radiusM,.01)?.hit,solids:contact.solids});
 assert.equal(world.clear({x:0,z,y:0},{x:bounds[2]+.5,z,y:0},INSPECTION_BODY),false,"actual solid side wall stops physical sweep");
 sim.tick=tick(43200);assert.equal(sim.homeIndoorArrivalByCode(owner),undefined,"actual away work");
 if(WORLD_SEED==="ADVISOR-0126-ALDERWICK"){assert.equal(sim.homeIndoorArrivalByCode(place.code+"/RESIDENT/2"),undefined,"actual missing native doorway");}
 sim.tick=tick(7200);
 const carry=sim.homeIndoorArrivalByCode(owner);assert(carry&&carry.resident.homeIndoorTiming!.arrivedTick!<carry.resident.homeIndoorTiming!.dayStartTick,"genuine prior-day completed same home entry carries across midnight");
 const carriedPath=nativeHomeIndoorPath(WORLD_SEED,carry,source,packet,tile,inventory);
 // Sleeping in a known room behind a locked/unsupported leaf remains pending.
 // If this actual native layout has no bedroom purpose, its existing common room
 // remains the same deterministic safe placement instead of resetting to the door.
 let carriedPose;
 if(carriedPath){carriedPose=residentHomeIndoorPose(carriedPath,carry,packet,inventory);assert(carriedPose?.phase==="arrived"&&carriedPose.indoorFloorOwned);}
 else assert(packet.shell.roomPlan?.rooms.some(r=>r.purpose==="sleeping"),"known separate bedroom, no made-up relocation");
 const departure=carry.resident.homeIndoorTiming!.departureTick;
 assert(departure!==undefined&&Number.isFinite(departure));
 sim.tick=departure-1;
 const beforeExit=sim.homeIndoorArrivalByCode(owner);assert(beforeExit,"actual owner still indoors before departure");
 const exitPath=nativeHomeIndoorPath(WORLD_SEED,beforeExit,source,packet,tile,inventory);assert(exitPath);
 const exiting=residentHomeIndoorPose(exitPath,beforeExit,packet,inventory);assert(exiting?.phase==="departing"&&exiting.inwardM<1.25);
 sim.tick=departure;assert.equal(sim.homeIndoorArrivalByCode(owner),undefined,"actual routine resumes lawful street departure");

 console.log(JSON.stringify({seed:WORLD_SEED,owner,home:source.interiorId,room:path.roomKey,arrived,entry,pose,carriedPose:carriedPose??null,carriedArrival:carry.resident.homeIndoorTiming!.arrivedTick,exiting,fixtures:dressing.length}));
});

test("indoor question uses the existing actual GPU picker and current home proof, without expanding outdoor actors or VR",()=>{
 const main=readFileSync(new URL("../src/main.ts",import.meta.url),"utf8");
 assert.match(main,/const actor = indoorActor\?\?actors\.find/);
 assert.match(main,/if\(indoorActor\)\{\s*if\(!exactPixel\.some/);
 assert.match(main,/homeResidentVisualCurrent\(visual,packet,stamp,simulation\.tick\)/);
 assert.match(main,/const nativeClear=v\.world\.clear/);
 assert.match(main,/verifyResidentAtTap\(before\.resident,before\.x,before\.y,before\.indoor\?before\.actor:undefined\)/);
 assert.match(main,/syncHomeResident\(\);\s*if\(!errorText\)syncDirectResidentPrompt/);
 assert.match(main,/if\(!resident\|\|!resident\.grounded\|\|resident\.indoors\|\|!actor\.enabled/);
});
