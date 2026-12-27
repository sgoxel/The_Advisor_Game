import assert from "node:assert/strict";
import test from "node:test";
import {readFile} from "node:fs/promises";
import {featuresFor,finalSurfaceAt,WORLD_SEED,type Tile} from "../src/world.ts";
import {inspectionTile,inspectionHalo} from "../src/inspection-view.ts";
import {inspectionEntryPlanAt,beginDoorInspection} from "../src/inspection-entry-target.ts";
import {buildResidenceTileShell,stockUpperPrivatePilot,residenceRuntimeLayoutFactsNeeded} from "../src/residence-tile-shell.ts";
import {buildResidenceWalkContact} from "../src/residence-walk-contact.ts";
import {captureInspectionTileSource} from "../src/inspection-detail-cache.ts";
import {buildInspectionNativeIndex} from "../src/inspection-native-index.ts";
import {createInspectionNativeWorld} from "../src/inspection-native-world.ts";
import {LazySimulation} from "../src/simulation.ts";
import {INSPECTION_BODY,stepInspection,type InspectionPose} from "../src/inspection-locomotion.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M,sourceToLonLat} from "../src/planet.ts";
import {climateSampleAt} from "../src/climate.ts";
import {retainResidenceLeaf,prepareExteriorLeaf} from "../src/residence-detail-leaf.ts";
import {roomDoorCoordinates,selectReachableRoomDoor} from "../src/residence-door-frame.ts";
import {startRoomHinge} from "../src/residence-door-hinge.ts";
import {residenceDoorPartitions,residenceDoorsOnFloor} from "../src/residence-shell.ts";
import {planGenericHomeDressing} from "../src/residence-dressing-generic.ts";
import {residenceDressingRooms,createResidenceDressingStream} from "../src/residence-dressing-stream.ts";
import {residenceRoomPendant} from "../src/residence-room-light.ts";
import {verifyTwoFloorIndependentRoutes,retainedFixtureClearOfDoorSweep} from "../src/residence-layout-admission.ts";
import {residenceWindowPlan,stockUpperLeftResidenceWindowPlan} from "../src/residence-window-plan.ts";
import type {TileGeometry} from "../src/geometry-core.ts";
import {residenceDressingRuntime,residenceDressingRuntimeCurrent} from "../src/residence-dressing-runtime.ts";
import {millwellCirculation,millwellRayHits} from "../src/residence-millwell-circulation.ts";
import {readPilotFractures,writePilotFractures,type PilotSaveScope} from "../src/residence-prop-save.ts";
import {verifyRetainedResidenceRoutes} from "../src/residence-layout-admission.ts";
import {roomDoorPoint} from "../src/residence-door-frame.ts";
import {PROP_PHYSICS_PROFILES} from "../src/prop-physics-profile.ts";
const site={name:"Millwell House",x:-30818.430299504722,z:14953.6824095376,role:"merchant"};
test("Millwell actual worker: independent private rooms, old physics and save sector, eight windows, retained props and lazy lights",async()=>{
 const tile=inspectionTile(site.x,site.z)!,f=featuresFor(tile).find(f=>f.kind==="residence"&&f.name===site.name&&Math.hypot(f.x-site.x,f.z-site.z)<.00001)!;assert(f);
 const plan=inspectionEntryPlanAt(site);assert(plan.kind==="door"&&plan.code===f.code);
 const tiles=new Map<string,Tile>();for(const pt of [...plan.candidates,site])for(const q of inspectionHalo(inspectionTile(pt.x,pt.z)!)!)tiles.set(q.key,q);
 // Native viewport can span more fine cells than the entrance's halo. Load
 // exact footprint and window-side neighbouring tiles before pane ray tests.
 const metric=sourceUnitsPerMetreAt(f.z),c=Math.cos(f.yawRad!),s0=Math.sin(f.yawRad!);
 for(const a of [-3.5,0,3.5])for(const b of [0,4.5,9.5]){const x=f.entranceX!+(a*c-b*s0)*metric.x,z=f.entranceZ!+(-a*s0-b*c)*metric.z;for(const q of inspectionHalo(inspectionTile(x,z)!)!)tiles.set(q.key,q);}
 type P={data?:TileGeometry;natural?:{surfaceVertices:number};error?:string};type Native=NonNullable<ReturnType<typeof buildInspectionNativeIndex>>;
 let packet:P|undefined,owner:TileGeometry|undefined;const indices=new Map<string,Native>(),before=globalThis.fetch,self=Object.getOwnPropertyDescriptor(globalThis,"self");
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(p:P){packet=p;}}});globalThis.fetch=async input=>{const url=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);if(url.protocol!=="file:")throw Error("offline native");return new Response(await readFile(url));};
 try{const {renderTileJob}=await import("../src/tile-render-worker.ts");for(const [id,q] of tiles){packet=undefined;await renderTileJob({tile:q,kind:"detail",includeResidenceInteriorSources:true},performance.now());const p=packet as P|undefined;assert(p?.data&&p.natural,p?.error);const c=captureInspectionTileSource(p.natural.surfaceVertices,p.data);assert(c);const idx=buildInspectionNativeIndex(...c.layerArgs);assert(idx);indices.set(id,idx);if(id===tile.key)owner=p.data;}}finally{globalThis.fetch=before;if(self)Object.defineProperty(globalThis,"self",self);else Reflect.deleteProperty(globalThis,"self");}
 assert(owner);const source=owner.residenceInteriorSources?.find(s=>s.interiorId===f.code);assert(source?.ownerId&&source.closedLeafDetailRange&&source.authoredStoreys===1);
 const frame=new LocalRenderFrame(site.x,site.z),project=(p:{x:number;z:number;y:number})=>{const q=frame.sourceToRender(p.x,p.z,p.y);return {x:q.x*M,y:p.y,z:q.z*M};};
 let exterior:ReturnType<typeof prepareExteriorLeaf>|undefined,opened=false,active:ReturnType<typeof buildResidenceWalkContact>;const angles=new Map<string,number>();
 const world=createInspectionNativeWorld({frame,index:q=>indices.get(q.key),tileAtSource:p=>inspectionTile(p.x,p.z),neighbourhood:inspectionHalo,isDryWalkable(p){const q=finalSurfaceAt(p.x,p.z);return q.walkable&&q.water.kind==="none"&&q.deckHeight===null;},openResidenceLeaf:(q,id)=>opened&&q.key===tile.key&&id===source.interiorId,activeResidenceLeaf:b=>opened&&exterior?exterior.solidsAt(86,b):[],activeResidence:()=>active});
 const start=beginDoorInspection(plan,frame,world);assert(start?.grounded);let pose:InspectionPose=start;
 const seam=(a:number)=>{const q=project({x:source.entranceX-a*source.sinYaw*source.unitsPerMetreX,z:source.entranceZ-a*source.cosYaw*source.unitsPerMetreZ,y:start.feet.y});return world.portalSurfacePoint(q.x,q.z)?.heightM;};const outsideY=seam(-.2),insideY=seam(.2);assert(outsideY!==undefined&&insideY!==undefined);
 const leaf=retainResidenceLeaf(owner.detail,source.closedLeafDetailRange)!;assert(leaf);const proof={tile,sourceId:source.interiorId,serial:7,geometry:leaf};const options={groundFloorRenderLiftM:.035,preparePhysicsProps:true};
 const old=buildResidenceTileShell(tile,WORLD_SEED,source,{outsideY,insideY},options)!,p=buildResidenceTileShell(tile,WORLD_SEED,source,{outsideY,insideY},{...options,nativeExterior:proof,requireNativeExterior:true})!;
 assert(old&&p&&p.millwellRetainedDressing&&p.shell.roomPlan?.layout==="circulation-rects");assert.deepEqual(p.livedIn,old.livedIn);assert.deepEqual(p.physicsProps,old.physicsProps);assert.equal(p.physicsProps?.length,4);
 assert.deepEqual(p.shell.roomPlan.rooms.map(r=>r.id),old.shell.roomPlan!.rooms.map(r=>r.id));assert.deepEqual(p.mesh.roomLeaves.map(r=>r.doorKey),old.mesh.roomLeaves.map(r=>r.doorKey));
 for(const k of ["floors","ceiling","walls","opening","stairs"] as const)assert.deepEqual(p.shell[k],old.shell[k]);assert.deepEqual(p.mesh.supports,old.mesh.supports);
 const repeat=buildResidenceTileShell(tile,WORLD_SEED,source,{outsideY,insideY},{...options,nativeExterior:proof,requireNativeExterior:true})!;assert.deepEqual(repeat.shell,p.shell);assert.deepEqual(repeat.mesh,p.mesh);assert.deepEqual(repeat.millwellRetainedDressing,p.millwellRetainedDressing);assert.equal(millwellCirculation(old,proof,()=>({...p.mesh,geometry:{...p.mesh.geometry,positions:new Float32Array(p.mesh.geometry.positions.length)}})),undefined,"missing real support must keep stock");
 assert.equal(buildResidenceTileShell(tile,WORLD_SEED,source,{outsideY,insideY},{...options,nativeExterior:{...proof,serial:0}}),undefined);
 const stamp={tileKey:tile.key,seed:WORLD_SEED,interiorId:f.code,serial:7},beforeRows=residenceDressingRuntime(old,stamp,stamp),after=residenceDressingRuntime(p,stamp,stamp);assert.equal(after.length,2);
 assert.deepEqual(after.map((q,i)=>({...q,roomKey:beforeRows[i].roomKey})),beforeRows);assert(after[0].roomKey.endsWith("/ROOM/2"));assert(after[1].roomKey.endsWith("/ROOM/1"));assert(!residenceDressingRuntime(p,stamp,{...stamp,serial:8}).length);assert(!residenceDressingRuntimeCurrent(after[0],{...stamp,serial:8},{...stamp,serial:8}));assert(!residenceDressingRuntime(p,{...stamp,serial:8},{...stamp,serial:8}).length);
 const lamps=residenceDressingRooms(p,f.code).map(r=>residenceRoomPendant(p,tile,r,f.code)),oldLamps=residenceDressingRooms(old,f.code).map(r=>residenceRoomPendant(old,tile,r,f.code));assert(lamps.every(Boolean));assert.deepEqual(lamps.map(r=>r?.id),oldLamps.map(r=>r?.id));assert.deepEqual(lamps[0],oldLamps[0]);
 const storage=new Map<string,string>(),store={getItem:(k:string)=>storage.get(k)??null,setItem:(k:string,v:string)=>{storage.set(k,v);}};
 const scope=(q:typeof p):PilotSaveScope=>({campaign:"native-test-only",seed:WORLD_SEED,interior:f.code,specs:q.physicsProps!,halfWidthM:q.livedIn!.halfWidthM,nearM:q.livedIn!.nearM,farM:q.livedIn!.farM});assert.deepEqual(scope(p),scope(old));const vase=p.physicsProps!.find(r=>r.slot==="table-vase")!;const broken=new Map([[vase.id,{centreM:vase.centreM,pieces:3}]]);assert(writePilotFractures(store,scope(old),broken));const raw=[...storage];assert.deepEqual(readPilotFractures(store,scope(p)),broken);assert(writePilotFractures(store,scope(p),broken));assert.deepEqual([...storage],raw);
 const {proveUprightMove,proveUprightCylinderMove}=await import("./fixtures/prop-upright-move-proof-1396.ts");
 const width=p.placement.closedLeaf.widthM;
 const moveScope={...scope(p),room:p.livedIn!,shell:p.shell,exterior:{left:-width*.5,depth:.34,width}};
 const moved=await proveUprightMove(moveScope),cylinder=await proveUprightCylinderMove(moveScope);
 for(const centreM of [cylinder.centreM,cylinder.reverseCentreM]){
 const movedFixtures=[...after,...p.physicsProps!.map(q=>{const [x,y,z]=q.id===moved.id?moved.centreM:q.id===cylinder.id?centreM:q.centreM,[w,,d]=PROP_PHYSICS_PROFILES[q.profile].sizeM,r=Math.hypot(w,d)/2,h=q.profile==="vase"?.19:.44;
  return {...after[0],bounds:{x0:x-r,x1:x+r,z0:z-r,z1:z+r,y0:y-h,y1:y+h}};})];
 assert(verifyRetainedResidenceRoutes(p,movedFixtures,proof),"actual restored box and cylinder transforms preserve native independent room route and exact door sweeps");
 }
 const renderFrame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2),view=(x:number,z:number,y:number):readonly[number,number,number]=>{const w=p.placement.toWorld(x,z,y),q=renderFrame.sourceToRender(w.x,w.z,w.y);return [q.x,q.y,q.z];};
 const windows=residenceWindowPlan(6,9,2.8,1,1.35,2.2)!;assert.equal(windows.windows.length,8);assert(owner.residenceGlass);
 for(const w of windows.windows){const along=(w.left+w.right)/2,y=(w.bottom+w.top)/2;let a:readonly[number,number,number],b:readonly[number,number,number];if(w.side===1){a=view(2.55,4.5-along,y);b=view(3.2,4.5-along,y);}else if(w.side===3){a=view(-2.55,4.5+along,y);b=view(-3.2,4.5+along,y);}else if(w.side===2){a=view(-along,8.55,y);b=view(-along,9.2,y);}else{a=view(along,.15,y);b=view(along,-.2,y);}assert.equal(millwellRayHits(p.mesh.geometry,a,b),0,JSON.stringify(w));assert(millwellRayHits(owner.residenceGlass,a,b)>0,JSON.stringify(w));}
 const calls:string[][]=[],stream=createResidenceDressingStream(p,f.code,keys=>{assert(keys?.size===1);calls.push([...keys]);return residenceDressingRuntime(p,stamp,stamp,keys);},r=>({id:r.id,art:{family:"residence",kind:r.recipe.key,variant:0},x:r.worldCenter.x,y:r.worldCenter.y,z:r.worldCenter.z,yaw:r.yawRad}),r=>residenceRoomPendant(p,tile,r,f.code));
 assert.equal(stream.update({acrossM:0,inwardM:-1,aboveFloorM:0},0,true).length,0);stream.update({acrossM:0,inwardM:.13,aboveFloorM:0},200,true);assert.equal(calls.length,1);assert(stream.props.every(r=>r.residenceLight));for(const [i,r] of residenceDressingRooms(p,f.code).entries())for(let j=0;j<3;j++)stream.update({acrossM:(r.rect[0]+r.rect[2])/2,inwardM:(r.rect[1]+r.rect[3])/2,aboveFloorM:r.floorYM},500+i*500+j*140,true);assert.equal(calls.length,3);assert.equal(stream.props.length,5);
 const blocked=[...after,{...after[0],bounds:{x0:-.30,x1:.30,z0:3.0,z1:3.5,y0:0,y1:1.4}}];assert(!verifyRetainedResidenceRoutes(p,blocked,proof));
 const point=(x:number,z:number,y=0)=>project(p.placement.toWorld(x,z,y));const physical=[...after,...p.physicsProps!.map(({centreM:[x,y,z],profile})=>{const [w,,d]=PROP_PHYSICS_PROFILES[profile].sizeM,r=Math.hypot(w,d)/2,h=profile==="vase"?.19:.44;return {...after[0],bounds:{x0:x-r,x1:x+r,z0:z-r,z1:z+r,y0:y-h,y1:y+h}};})];const boxes=physical.map(({bounds:b})=>{const q=[point(b.x0,b.z0,b.y0),point(b.x0,b.z1,b.y1),point(b.x1,b.z0,b.y0),point(b.x1,b.z1,b.y1)];return {minX:Math.min(...q.map(v=>v.x)),maxX:Math.max(...q.map(v=>v.x)),minY:q[0].y,maxY:q[1].y,minZ:Math.min(...q.map(v=>v.z)),maxZ:Math.max(...q.map(v=>v.z))};});
 const local=()=>p.placement.fromWorld({...frame.renderToSource(pose.feet.x/M,pose.feet.z/M),y:pose.feet.y});const move=(x:number,z:number,max=900)=>{const end=point(x,z),dist=()=>Math.hypot(pose.feet.x-end.x,pose.feet.z-end.z);for(let i=0;i<max&&dist()>.045;i++){const {x,z}=pose.feet;pose=stepInspection({...pose,yaw:Math.atan2(end.x-x,z-end.z)},{forward:true,back:false,left:false,right:false},1/60,world);}return dist();};const at=(x:number,z:number)=>assert(move(x,z)<.08,JSON.stringify({x,z,actual:local()}));
 assert(move(0,1.2,150)>.7);opened=true;const pivot=p.placement.toWorld(-p.placement.closedLeaf.widthM/2,.34,0);exterior=prepareExteriorLeaf(leaf,renderFrame.sourceToRender(pivot.x,pivot.z,pivot.y),frame.patchTransform(tile));assert(exterior);
 active=buildResidenceWalkContact(p.shell,p.floor.floorY,{project:point,local:(x,z)=>p.placement.fromWorld({...frame.renderToSource(x/M,z/M),y:p.floor.floorY})},key=>angles.get(key)??0,true,()=>boxes);assert(active);at(0,.85);
 for(const d of p.shell.roomPlan.partitions){const mid=(d.opening.left+d.opening.right)/2,sign=d.z<0?-1:1;at(0,mid);const centre=roomDoorPoint(d,mid,sign*.65),target=roomDoorPoint(d,mid,-sign*1.35);at(centre.x,centre.z);assert(!world.clear(point(centre.x,centre.z),point(target.x,target.z),INSPECTION_BODY));const c=roomDoorCoordinates(d,{acrossM:centre.x,inwardM:centre.z});angles.set(d.doorKey,startRoomHinge(c.normal,c.plane).target);at(target.x,target.z);at(0,mid);angles.clear();}
 at(0,8.1);at(2,8.1);at(0,8.1);at(-2,8.1);at(0,8.1);at(0,.85);at(0,-.9);assert(pose.grounded);
 console.log(JSON.stringify({native:tile.key,rooms:p.shell.roomPlan.rooms,doors:p.shell.roomPlan.partitions,physics:p.physicsProps,static:after.map(r=>({id:r.id,room:r.roomKey,centre:r.centerM})),lamps:lamps.map(r=>r?.id),windows:windows.windows.length}));
});
