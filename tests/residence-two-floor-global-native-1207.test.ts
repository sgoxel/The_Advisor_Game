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
import {stockUpperLeftResidenceWindowPlan} from "../src/residence-window-plan.ts";
import type {TileGeometry} from "../src/geometry-core.ts";
const fordhand=process.env.ADVISOR_TEST_FORDHAND==="1",general=process.env.ADVISOR_TEST_COUPLED_2F;
const daleworth={name:"Daleworth House",x:-49750.53723195638,z:11576.390609099095,role:"farmer"},hearthworth={name:"Hearthworth House",x:-49780.575785385474,z:11603.52954857445,role:"trader"};
const standard=WORLD_SEED==="ADVISOR-0126-KERRAN"?{name:"Wheatbrook House",x:-34005.264845538644,z:23541.753692331662,role:"artisan"}:{name:"Wheatfield House",x:-48958.65432995122,z:11609.167869826972,role:"noble"};
const sites=general==="all"?[daleworth,hearthworth,standard]:[general==="daleworth"?daleworth:general==="hearthworth"?hearthworth:fordhand?{name:"Fordhand House",x:-44894.77740784842,z:15107.964483363063,role:"artisan"}:standard];
for(const site of sites)test("actual native six-room two-floor independent "+site.name,async t=>{
 const tile=inspectionTile(site.x,site.z)!,f=featuresFor(tile).find(f=>f.kind==="residence"&&f.name===site.name&&Math.hypot(f.x-site.x,f.z-site.z)<.00001)!;assert(f);
 const plan=inspectionEntryPlanAt(site);assert(plan.kind==="door"&&plan.code===f.code);
 const tiles=new Map<string,Tile>();for(const pt of [...plan.candidates,site])for(const q of inspectionHalo(inspectionTile(pt.x,pt.z)!)!)tiles.set(q.key,q);
 // Native viewport can span more fine cells than the entrance's halo. Load
 // exact footprint and window-side neighbouring tiles before pane ray tests.
 const metric=sourceUnitsPerMetreAt(f.z),c=Math.cos(f.yawRad!),s0=Math.sin(f.yawRad!);
 for(const a of [-4.5,0,4.5])for(const b of [0,5,10.5]){const x=f.entranceX!+(a*c-b*s0)*metric.x,z=f.entranceZ!+(-a*s0-b*c)*metric.z;for(const q of inspectionHalo(inspectionTile(x,z)!)!)tiles.set(q.key,q);}
 type P={data?:TileGeometry;natural?:{surfaceVertices:number};error?:string};type Native=NonNullable<ReturnType<typeof buildInspectionNativeIndex>>;
 let packet:P|undefined,owner:TileGeometry|undefined;const indices=new Map<string,Native>(),before=globalThis.fetch,self=Object.getOwnPropertyDescriptor(globalThis,"self");
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(p:P){packet=p;}}});globalThis.fetch=async input=>{const url=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);if(url.protocol!=="file:")throw Error("offline native");return new Response(await readFile(url));};
 try{const {renderTileJob}=await import("../src/tile-render-worker.ts");for(const [id,q] of tiles){packet=undefined;await renderTileJob({tile:q,kind:"detail",includeResidenceInteriorSources:true},performance.now());const p=packet as P|undefined;assert(p?.data&&p.natural,p?.error);const c=captureInspectionTileSource(p.natural.surfaceVertices,p.data);assert(c);const idx=buildInspectionNativeIndex(...c.layerArgs);assert(idx);indices.set(id,idx);if(id===tile.key)owner=p.data;}}finally{globalThis.fetch=before;if(self)Object.defineProperty(globalThis,"self",self);else Reflect.deleteProperty(globalThis,"self");}
 assert(owner);const source=owner.residenceInteriorSources?.find(s=>s.interiorId===f.code);assert(source?.ownerId&&source.hasUpperLeftWindowOpenings&&source.closedLeafDetailRange&&source.authoredStoreys===2);assert.equal(Boolean(stockUpperPrivatePilot(WORLD_SEED,source,tile)),fordhand);
 const sim=new LazySimulation(),identity=sim.residentIdentityByCode(source.ownerId),access=sim.residenceCameraAccess(source.ownerId,source);assert(identity?.role===site.role&&access.ok);
 assert(residenceRuntimeLayoutFactsNeeded(WORLD_SEED,source,tile),"the real runtime preflight must supply facts for this native nonpilot");assert(!residenceRuntimeLayoutFactsNeeded("foreign-seed",source,tile));assert(!residenceRuntimeLayoutFactsNeeded(WORLD_SEED,source,{...tile,key:"foreign-tile"}));const facts=residenceRuntimeLayoutFactsNeeded(WORLD_SEED,source,tile)?{identity:sim.residenceCameraAccess(source.ownerId,source).ok?identity:undefined,zone:climateSampleAt(sourceToLonLat(source.centreX,source.centreZ),source.centreY).zone}:undefined;assert(facts?.identity);
 const frame=new LocalRenderFrame(general||fordhand?site.x:plan.door.x,general||fordhand?site.z:plan.door.z),project=(p:{x:number;z:number;y:number})=>{const q=frame.sourceToRender(p.x,p.z,p.y);return {x:q.x*M,y:p.y,z:q.z*M};};
 let exterior:ReturnType<typeof prepareExteriorLeaf>|undefined, exteriorAngle=86;let opened=false,active:ReturnType<typeof buildResidenceWalkContact>;const angles=new Map<string,number>();
 const world=createInspectionNativeWorld({frame,index:q=>indices.get(q.key),tileAtSource:p=>inspectionTile(p.x,p.z),neighbourhood:inspectionHalo,isDryWalkable(p){const q=finalSurfaceAt(p.x,p.z);return q.walkable&&q.water.kind==="none"&&q.deckHeight===null;},openResidenceLeaf:(q,id)=>opened&&q.key===tile.key&&id===source.interiorId,activeResidenceLeaf:b=>opened&&exterior?exterior.solidsAt(exteriorAngle,b):[],activeResidence:()=>active});
 const start=beginDoorInspection(plan,frame,world);assert(start?.grounded);let pose:InspectionPose=start;
 const seam=(a:number)=>{const q=project({x:source.entranceX-a*source.sinYaw*source.unitsPerMetreX,z:source.entranceZ-a*source.cosYaw*source.unitsPerMetreZ,y:start.feet.y});return world.portalSurfacePoint(q.x,q.z)?.heightM;};const outsideY=seam(-.2),insideY=seam(.2);assert(outsideY!==undefined&&insideY!==undefined);
 const leaf=retainResidenceLeaf(owner.detail,source.closedLeafDetailRange)!;assert(leaf);
 const proof={tile,sourceId:source.interiorId,serial:7,geometry:leaf};
 const coupled=Boolean(general||fordhand),options={groundFloorRenderLiftM:.035,layoutFacts:facts,...(coupled?{nativeExterior:proof,requireNativeExterior:true}:{})};
 const stock=buildResidenceTileShell(tile,WORLD_SEED,source,{outsideY,insideY},{groundFloorRenderLiftM:.035})!,p=buildResidenceTileShell(tile,WORLD_SEED,source,{outsideY,insideY},options)!;
 if(coupled){assert.equal(buildResidenceTileShell(tile,WORLD_SEED,source,{outsideY,insideY},{...options,nativeExterior:undefined}),undefined);assert.equal(buildResidenceTileShell(tile,WORLD_SEED,source,{outsideY,insideY},{...options,nativeExterior:{...proof,sourceId:"different-owner"}}),undefined);assert.equal(buildResidenceTileShell(tile,WORLD_SEED,source,{outsideY,insideY},{...options,nativeExterior:{...proof,serial:0}}),undefined);
 const repeat=buildResidenceTileShell(tile,WORLD_SEED,source,{outsideY,insideY},options)!;assert.deepEqual(repeat.shell,p.shell);assert.deepEqual(repeat.replannedDressing,p.replannedDressing);}
 assert(stock&&!stock.shell.roomPlan&&!stock.shell.upperRoomPlan);assert(p?.replannedDressing&&p.shell.roomPlan?.rooms.length===3&&p.shell.upperRoomPlan?.rooms.length===3);
 for(const k of ["floors","ceiling","walls","opening","stairs"] as const)assert.deepEqual(p.shell[k],stock.shell[k]);assert.deepEqual(p.mesh.supports,stock.mesh.supports);
 if(fordhand){
   const room=p.shell.upperRoomPlan!,oldKey=f.code+"/FLOOR/1/CONNECTION/0-1",oldRoom=f.code+"/FLOOR/1/PRIVATE-SLEEPING";
   const door=room.partitions.find(d=>d.doorKey===oldKey);assert(door);
   assert.equal(door.z,-.9);assert.equal(door.axis,"x");assert.equal(door.floor,1);
   assert.deepEqual(door.opening,{left:6.15,right:7.15,height:2.1});
   assert.equal(door.rooms[1],oldRoom);assert.deepEqual(door.span,[5,9]);
   assert.equal(room.rooms.find(r=>r.id===oldRoom)?.purpose,"sleeping");
   assert.deepEqual(p.shell.roomPlan!.circulation![1],[-.15,.16,3.7,1.16]);
 }
 const doors=residenceDoorPartitions(p.shell);assert.equal(doors.length,4);assert.equal(p.mesh.roomLeaves.length,4);assert.equal(residenceDoorsOnFloor(p.shell,0).length,2);assert.equal(residenceDoorsOnFloor(p.shell,2.8).length,2);assert.equal(residenceDoorsOnFloor(p.shell,1.4).length,0);
 const stamp={tileKey:tile.key,seed:WORLD_SEED,interiorId:f.code,serial:7},input={tile,source,installed:stamp,opened:stamp,access,layoutFacts:facts,inventory:{stamp,complete:true as const,fixtures:[]}};
 const old=planGenericHomeDressing({...input,packet:stock}),rows=planGenericHomeDressing({...input,packet:p}),rooms=residenceDressingRooms(p,f.code);assert.equal(rooms.length,6);
 if(fordhand){assert.equal(old.length,6);assert.equal(rows.length,8);assert(rows.some(r=>r.recipe.key==="sleeping-pallet"&&r.roomKey===f.code+"/FLOOR/1/PRIVATE-SLEEPING"));
   const lampIds=rooms.map(r=>residenceRoomPendant(p,tile,r,f.code)?.id);
   for(const k of ["FLOOR/0/OPEN-HALL","FLOOR/1/OPEN-HALL","FLOOR/1/PRIVATE-SLEEPING"])assert(lampIds.includes(f.code+"/"+k+"/ceiling-lantern-v1"));
 }
 assert(old.every(o=>rows.some(q=>q.id===o.id&&q.recipe.variantId===o.recipe.variantId&&q.storey===o.storey)));assert.equal(new Set(rows.map(r=>r.id)).size,rows.length);
 for(const level of [0,1]){const own=rows.filter(r=>r.storey===level);assert(verifyTwoFloorIndependentRoutes(p,level,own,coupled?proof:undefined));if(coupled&&level===0){const row=own[0];assert(row);const obstructed={...row,bounds:{x0:-.30,x1:.30,z0:1.1,z1:1.6,y0:0,y1:1.4}};assert(!verifyTwoFloorIndependentRoutes(p,level,[...own.slice(1),obstructed],proof),"occluded common path must not be admitted");}if(fordhand)assert(own.every(r=>doors.filter(d=>d.floor===level).every(d=>retainedFixtureClearOfDoorSweep(d,r.bounds,p.shell.floors[level].yM))));}
 const window=stockUpperLeftResidenceWindowPlan(8,10,5.6,1.35,2.2)!;for(const pane of window.windows){const z0=5-pane.right,z1=5-pane.left;assert(!p.shell.upperRoomPlan!.solidWalls!.some(w=>w[1]<z1&&w[3]>z0));}
 // Actual owner facade panes and candidate shell must leave all four outward
 // sight lines open to glass, not merely satisfy the partition rectangle.
 const renderFrame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2);
 type Vec=readonly [number,number,number];
 const view=(x:number,z:number,y:number):Vec=>{const w=p.placement.toWorld(x,z,y),q=renderFrame.sourceToRender(w.x,w.z,w.y);return [q.x,q.y,q.z];};
 const sub=(a:Vec,b:Vec):Vec=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],dot=(a:Vec,b:Vec)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a:Vec,b:Vec):Vec=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
 const hits=(layer:{positions:ArrayLike<number>;indices:ArrayLike<number>},start:Vec,end:Vec)=>{const scale=(q:Vec):Vec=>[q[0]*M,q[1]*M,q[2]*M],d=scale(sub(end,start));let n=0;
   const v=(i:number):Vec=>scale(sub([layer.positions[i*3],layer.positions[i*3+1],layer.positions[i*3+2]],start));
   for(let i=0;i+2<layer.indices.length;i+=3){const a=v(layer.indices[i]),b=v(layer.indices[i+1]),c=v(layer.indices[i+2]),e=sub(b,a),f=sub(c,a),h=cross(d,f),det=dot(e,h);if(Math.abs(det)<1e-9)continue;const t:Vec=[-a[0],-a[1],-a[2]],u=dot(t,h)/det,q=cross(t,e),w=dot(d,q)/det,k=dot(f,q)/det;if(u>=-1e-6&&w>=-1e-6&&u+w<=1.000001&&k>1e-6&&k<.999999)n++;}return n;};
 assert(owner.residenceGlass&&owner.closeDetail);for(const pane of window.windows){const z=5-(pane.left+pane.right)/2,y=(pane.bottom+pane.top)/2,a=view(-3.3,z,y),b=view(-4.25,z,y);assert([owner.structures,owner.closeDetail,owner.detail,p.mesh.geometry].every(g=>hits(g,a,b)===0),"true unobstructed upper pane");assert(hits(owner.residenceGlass,a,b)>0);}
 const calls:string[][]=[],stream=createResidenceDressingStream(p,f.code,keys=>{assert(keys?.size===1);calls.push([...keys]);const r=planGenericHomeDressing({...input,packet:p,roomKeys:keys});assert.deepEqual(r,rows.filter(q=>keys.has(q.roomKey)));return r;},r=>({id:r.id,art:{family:"residence",kind:r.recipe.key,variant:0},x:r.worldCenter.x,y:r.worldCenter.y,z:r.worldCenter.z,yaw:r.yawRad}),r=>residenceRoomPendant(p,tile,r,f.code));
 assert.equal(stream.update({acrossM:0,inwardM:-1,aboveFloorM:0},0,true).length,0);stream.update({acrossM:0,inwardM:1,aboveFloorM:0},200,true);assert.equal(calls.length,1);assert.equal(calls[0][0],rooms[0].key);assert(stream.props.every(q=>!q.id.includes("/FLOOR/1/")));
 for(const [i,r] of rooms.entries())for(let j=0;j<3;j++)stream.update({acrossM:(r.rect[0]+r.rect[2])/2,inwardM:(r.rect[1]+r.rect[3])/2,aboveFloorM:r.floorYM},500+i*500+j*140,true);
 assert.equal(calls.length,6);assert.equal(stream.props.filter(q=>q.residenceLight).length,6);assert.equal(stream.props.filter(q=>!q.residenceLight).length,rows.length);
 const point=(x:number,z:number,y=0)=>project(p.placement.toWorld(x,z,y));
 const boxes=rows.map(({bounds:b})=>{const q=[point(b.x0,b.z0,b.y0),point(b.x0,b.z1,b.y1),point(b.x1,b.z0,b.y0),point(b.x1,b.z1,b.y1)];return {minX:Math.min(...q.map(v=>v.x)),maxX:Math.max(...q.map(v=>v.x)),minY:q[0].y,maxY:q[1].y,minZ:Math.min(...q.map(v=>v.z)),maxZ:Math.max(...q.map(v=>v.z))};});
 const local=()=>p.placement.fromWorld({...frame.renderToSource(pose.feet.x/M,pose.feet.z/M),y:pose.feet.y});
 const move=(x:number,z:number,max=900)=>{const end=point(x,z),distance=()=>Math.hypot(pose.feet.x-end.x,pose.feet.z-end.z);for(let i=0;i<max&&distance()>.075;i++){const {x,z}=pose.feet;pose=stepInspection({...pose,yaw:Math.atan2(end.x-x,z-end.z)},{forward:true,back:false,left:false,right:false},1/60,world);assert(pose.feet.y>=p.floor.floorY-.05);}for(let i=0;i<60&&!pose.grounded;i++)pose=stepInspection(pose,{forward:false,back:false,left:false,right:false},1/60,world);return distance();};
 const at=(x:number,z:number,y:number)=>{const gap=move(x,z);assert(gap<.095,JSON.stringify({x,z,y,gap,actual:local()}));assert(pose.grounded&&Math.abs(local().aboveFloorM-y)<.08,JSON.stringify({x,z,y,actual:local()}));};
 assert(move(0,1.2,150)>.7,"closed native exterior");opened=true;
 active=buildResidenceWalkContact(p.shell,p.floor.floorY,{project:point,local:(x,z)=>p.placement.fromWorld({...frame.renderToSource(x/M,z/M),y:p.floor.floorY})},key=>angles.get(key)??0,"left",()=>boxes);assert(active);
 if(coupled){
  const at=p.placement.toWorld(-p.placement.closedLeaf.widthM/2,.34,0),pivot=renderFrame.sourceToRender(at.x,at.z,at.y);exterior=prepareExteriorLeaf(leaf,pivot,frame.patchTransform(tile));
  const d=doors[0],mid=(d.opening.left+d.opening.right)/2;
  if(fordhand)assert.deepEqual(d.opening,{left:1.5,right:2.5,height:2.1});
  // Exact failed real EVPC stance and approach target before the new opening
  // was moved. The open exterior leaf, not an invisible/no-floor owner, vetoes it.
  if(fordhand||site.name==="Daleworth House"){
   const observed=point(fordhand?-.000001765:0,fordhand?1.558405861757398:1.5),oldTarget=point(d.z+.52,1.5);
   assert.equal(world.clear(observed,oldTarget,INSPECTION_BODY),false);
   const retained=exterior;exterior=undefined;
   assert.equal(world.clear(observed,oldTarget,INSPECTION_BODY),true);exterior=retained;
  }
  for(const z of [mid,mid+.058405861757398,mid-.058405861757398]){
   const at={acrossM:0,inwardM:z},ahead={acrossM:-1,inwardM:z};
   for(const angle of [86,95,105]){exteriorAngle=angle;
    const selected=selectReachableRoomDoor(residenceDoorsOnFloor(p.shell,0),at,ahead,-.02,()=>false,q=>world.clear(point(0,z),point(q.x,q.z),INSPECTION_BODY)===true);
    assert.equal(selected?.doorKey,d.doorKey,JSON.stringify({z,angle}));
   }
  }
  exteriorAngle=86;
 }
 const strip=p.shell.roomPlan!.circulation![1],lowerTransfer=(strip[1]+strip[3])*.5;
 at(0,lowerTransfer,0);
 const enterBoth=(level:number)=>{const y=p.shell.floors[level].yM;for(const d of doors.filter(q=>q.floor===level)){
   const mid=(d.opening.left+d.opening.right)/2;at(0,mid,y);
   if(coupled){const l=local(),selected=selectReachableRoomDoor(residenceDoorsOnFloor(p.shell,y),l,{acrossM:l.acrossM-1,inwardM:l.inwardM},0,k=>angles.has(k),q=>world.clear(pose.feet,point(q.x,q.z,y),INSPECTION_BODY)===true);assert.equal(selected?.doorKey,d.doorKey,"actual ordinary mobile action selects same closed leaf");}
   at(d.z+.65,mid,y);assert(move(d.z-1.35,mid,150)>.8,"closed sibling blocks independent route");
   at(d.z+.65,mid,y);const c=roomDoorCoordinates(d,{acrossM:d.z+.65,inwardM:mid});angles.set(d.doorKey,startRoomHinge(c.normal,c.plane).target);
   at(d.z-1.35,mid,y);at(d.z+.65,mid,y);at(0,mid,y);
 }};
 enterBoth(0);const s=p.shell.stairs[0],sx=(s.opening[0]+s.opening[2])/2;
 at(0,lowerTransfer,0);at(sx,lowerTransfer,s.riseM);if(coupled&&lowerTransfer<.70)at(sx,.90,s.riseM);at(sx,s.endZM+.55,2.8);at(0,s.endZM+.55,2.8);
 enterBoth(1);
 for(const pane of window.windows){const z=5-(pane.left+pane.right)/2,y=(pane.bottom+pane.top)/2;assert.equal(world.clear(point(-3.3,z,y),point(-4.25,z,y),{...INSPECTION_BODY,radiusM:.06,heightM:.1}),false);}
 at(0,s.endZM+.55,2.8);at(sx,s.endZM+.55,2.8);at(sx,lowerTransfer,s.riseM);at(0,lowerTransfer,0);at(0,-1.2,0);opened=false;active=undefined;assert(move(0,1.2,150)>.7);
 t.diagnostic(JSON.stringify({site,seed:WORLD_SEED,source:f.code,actor:source.ownerId,tile:tile.key,door:plan.door,stance:plan.candidates[0],footY:insideY,stairs:s,rooms,partitions:doors,old:old.map(r=>({id:r.id,kind:r.recipe.key,level:r.storey})),fixtures:rows.map(r=>({id:r.id,kind:r.recipe.key,room:r.roomKey,center:r.centerM})),lanterns:stream.props.filter(q=>q.residenceLight).length}));
});
