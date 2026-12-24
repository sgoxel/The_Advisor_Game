import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";
import {featuresFor,WORLD_SEED,finalSurfaceAt,type Tile} from "../src/world.ts";
import {inspectionTile,inspectionHalo} from "../src/inspection-view.ts";
import {inspectionEntryPlanAt,beginDoorInspection} from "../src/inspection-entry-target.ts";
import {buildResidenceEntryPlan} from "../src/residence-entry-plan.ts";
import {buildResidenceTileShell} from "../src/residence-tile-shell.ts";
import {buildResidenceShellMesh} from "../src/residence-shell-mesh.ts";
import {planResidenceShell} from "../src/residence-shell.ts";
import {ROOM_HINGE_LIMIT_DEG,rotateRoomLeaf,startRoomHinge} from "../src/residence-door-hinge.ts";
import {buildResidenceWalkContact} from "../src/residence-walk-contact.ts";
import {LazySimulation} from "../src/simulation.ts";
import {buildInspectionNativeIndex} from "../src/inspection-native-index.ts";
import {captureInspectionTileSource} from "../src/inspection-detail-cache.ts";
import {createInspectionNativeWorld} from "../src/inspection-native-world.ts";
import {INSPECTION_BODY,stepInspection,type InspectionPose} from "../src/inspection-locomotion.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M} from "../src/planet.ts";
import {planGenericHomeDressing,verifyIronleyCompactHost} from "../src/residence-dressing-generic.ts";
import {IRONLEY_COMPACT_ACTOR,IRONLEY_COMPACT_HOME,IRONLEY_COMPACT_TILE} from "../src/residence-room-plan.ts";
import {roomDoorApproach,roomDoorCoordinates,roomDoorPlayer,roomDoorPoint} from "../src/residence-door-frame.ts";
import {rectangularCirculationBounds} from "../src/residence-circulation-bounds.ts";
import type {ResidenceRoomPlan} from "../src/residence-room-plan.ts";
import type {TileGeometry} from "../src/geometry-core.ts";

const x=-48946.87182514745,z=11613.9552240047;
test("native Ironley owner reaches each private room independently, retaining its supported stock furnishings",async t=>{
 const tile=inspectionTile(x,z)!;
 assert.equal(tile.key,IRONLEY_COMPACT_TILE);
 const feature=featuresFor(tile).find(f=>f.code===IRONLEY_COMPACT_HOME);
 assert.equal(feature?.name,"Ironley House");
 const plan=inspectionEntryPlanAt({x,z});
 assert(plan.kind==="door"&&plan.code===IRONLEY_COMPACT_HOME);
 const observations=new Map<string,Tile>();
 for(const point of [...plan.candidates,{x,z}]){
  const ring=inspectionHalo(inspectionTile(point.x,point.z)!);assert(ring);
  for(const q of ring)observations.set(q.key,q);
 }
 type Index=NonNullable<ReturnType<typeof buildInspectionNativeIndex>>;
 type WorkerReply={data?:TileGeometry;natural?:{surfaceVertices:number};error?:string};
 let packet:WorkerReply|undefined,source:NonNullable<TileGeometry["residenceInteriorSources"]>[number]|undefined;
 const self=Object.getOwnPropertyDescriptor(globalThis,"self"), before=globalThis.fetch,indices=new Map<string,Index>();
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(q:WorkerReply){packet=q;}}});
 globalThis.fetch=async input=>{
  const url=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);
  if(url.protocol!=="file:")throw new Error("CPU test is offline");
  return new Response(await readFile(url));
 };
 try{
  const {renderTileJob}=await import("../src/tile-render-worker.ts");
  for(const [key,q] of observations){
   packet=undefined;
   await renderTileJob({tile:q,kind:"detail",includeResidenceInteriorSources:true},performance.now());
   const p=packet as WorkerReply|undefined;
   assert(p?.data&&p.natural,p?.error);
   const captured=captureInspectionTileSource(p.natural.surfaceVertices,p.data);assert(captured);
   const idx=buildInspectionNativeIndex(...captured.layerArgs);assert(idx);
   indices.set(key,idx);
   if(key===tile.key)source=p.data.residenceInteriorSources?.find(r=>r.interiorId===IRONLEY_COMPACT_HOME);
  }
 }finally{
  globalThis.fetch=before;
  if(self)Object.defineProperty(globalThis,"self",self);else Reflect.deleteProperty(globalThis,"self");
 }
 assert(source?.hasWindowOpenings);
 assert.deepEqual(source.closedLeafDetailRange,[150,180]);
 assert.equal(source.ownerId,IRONLEY_COMPACT_ACTOR);
 const home=source;
 const frame=new LocalRenderFrame(plan.door.x,plan.door.z),ownerFrame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2);
 const project=(p:{x:number;z:number;y:number})=>{const r=frame.sourceToRender(p.x,p.z,p.y);return {x:r.x*M,y:p.y,z:r.z*M};};
 let open=false,active:ReturnType<typeof buildResidenceWalkContact>;
 const angles=new Map<string,number>();
 const world=createInspectionNativeWorld({frame,index:q=>indices.get(q.key),
  tileAtSource:p=>inspectionTile(p.x,p.z),neighbourhood:inspectionHalo,
  isDryWalkable(p){const q=finalSurfaceAt(p.x,p.z);return q.walkable&&q.water.kind==="none"&&q.deckHeight===null;},
  openResidenceLeaf:(q,id)=>open&&q.key===tile.key&&id===home.interiorId,activeResidence:()=>active});
 const start=beginDoorInspection(plan,frame,world);assert(start?.grounded);
 const facade=(z:number)=>project({x:home.entranceX-z*home.sinYaw*home.unitsPerMetreX,
  z:home.entranceZ-z*home.cosYaw*home.unitsPerMetreZ,y:start.feet.y});
 assert.equal(world.clear(start.feet,facade(-.52),INSPECTION_BODY),true);
 const outside=facade(-.2),inside=facade(.2),outsideY=world.portalSurfacePoint(outside.x,outside.z)?.heightM,insideY=world.portalSurfacePoint(inside.x,inside.z)?.heightM;
 assert.equal(outsideY,insideY);
 assert(insideY!==undefined&&outsideY!==undefined);
 const seam={outsideY,insideY},p=buildResidenceTileShell(tile,WORLD_SEED,home,seam,{groundFloorRenderLiftM:.035});assert(p);
 const compact=p.shell.roomPlan;assert(compact?.layout==="ironley-compact");
 assert.deepEqual(buildResidenceTileShell(tile,WORLD_SEED,home,seam,{groundFloorRenderLiftM:.035})?.shell.roomPlan,compact);
 const stockPlan=buildResidenceEntryPlan(WORLD_SEED,home);assert(stockPlan);
 const stock=planResidenceShell(stockPlan,1,2.8,{homeId:home.interiorId,roomCount:3});assert(stock);
 const stockMesh=buildResidenceShellMesh(stock,(x,z,y)=>{
  const w=p.placement.toWorld(x,z,y);return ownerFrame.sourceToRender(w.x,w.z,w.y);
 },.035,true);assert(stockMesh);
 assert.deepEqual(p.shell.floors,stock.floors);
 assert.deepEqual(p.shell.ceiling,stock.ceiling);
 assert.deepEqual(p.shell.walls,stock.walls);assert.deepEqual(p.shell.opening,stock.opening);
 assert.deepEqual(p.mesh.supports,stockMesh.supports);
 assert.equal(p.mesh.geometry.indices.length/3,stockMesh.geometry.indices.length/3+12);
 assert.deepEqual(stock.roomPlan?.partitions.map(q=>q.z),[2.9,5.8]);
 const sim=new LazySimulation(),access=sim.residenceCameraAccess(IRONLEY_COMPACT_ACTOR,home);
 assert(access.ok&&access.scope==="camera-only");
 assert.deepEqual(sim.residenceCameraAccess(IRONLEY_COMPACT_ACTOR.replace(/7$/,"37"),home),{ok:false,reason:"not-owner"});
 const stamp={tileKey:tile.key,serial:7,seed:WORLD_SEED,interiorId:home.interiorId};
 const input={tile,source:home,packet:p,installed:stamp,opened:stamp,access,inventory:{stamp,complete:true as const,fixtures:[]}};
 const old=planGenericHomeDressing({...input,packet:{...p,shell:stock,mesh:stockMesh}});
 const rows=planGenericHomeDressing(input);
 assert.deepEqual(rows.map(r=>r.recipe.key),["travel-trunk","washstand","food-hutch","kitchen-rack"]);
 assert.deepEqual(rows.map(({id})=>id),old.map(({id})=>id));
 for(const [i,row] of rows.entries()){
  assert.equal(row.yawRad,old[i].yawRad);
  assert.ok(row.centerM.every((v,k)=>Math.abs(v-old[i].centerM[k])<1e-6),"stock furnishing pose remains unchanged");
  assert.deepEqual(row.recipe,old[i].recipe);
  assert.ok(row.sceneCenterM.every((v,k)=>Math.abs(v-old[i].sceneCenterM[k])<1e-6),"verified floor lift and wall support keep their original visual poses");
 }
 assert.deepEqual(rows.map(r=>r.roomKey),[compact.rooms[0].id,compact.rooms[0].id,compact.rooms[1].id,compact.rooms[2].id]);
 assert.equal(rows[3].supportKey,"native-right-partition/rear-face");
 assert(verifyIronleyCompactHost(p,ownerFrame));
 const idx=p.mesh.geometry.indices.slice(),base=p.mesh.roomLeaves[1].start-48;
 idx.set(idx.slice(base,base+3),base+3);
 assert(!verifyIronleyCompactHost({...p,mesh:{...p.mesh,geometry:{...p.mesh.geometry,indices:idx}}},ownerFrame));
 assert.deepEqual(planGenericHomeDressing({...input,access:{...access,actor:"foreign"}}),[]);
 assert.deepEqual(planGenericHomeDressing({...input,opened:{...stamp,serial:8}}),[]);
 assert(!planGenericHomeDressing({...input,inventory:{...input.inventory,fixtures:[rows[3].bounds]}}).some(r=>r.recipe.key==="kitchen-rack"));
 for(const s of [{...home,ownerId:"foreign"},{...home,hasWindowOpenings:undefined},{...home,closedLeafDetailRange:undefined}]){
  assert.notEqual(buildResidenceTileShell(tile,WORLD_SEED,s,seam)?.shell.roomPlan?.layout,"ironley-compact");
 }
 const point=(x:number,z:number,y=0)=>project(p.placement.toWorld(x,z,y));
 const walk=(start:InspectionPose,target:{x:number;z:number})=>{
  let pose=start;
  const gap=()=>Math.hypot(pose.feet.x-target.x,pose.feet.z-target.z);
  for(let i=0;i<150&&gap()>.085;i++){
   const {x,z}=pose.feet;
   pose=stepInspection({...pose,yaw:Math.atan2(target.x-x,z-target.z)},
      {forward:true,back:false,left:false,right:false},1/30,world);
   assert(pose.grounded);
  }
  return {pose,gap:gap()};
 };
 assert(walk(start,point(0,1.7)).gap>1,"real exterior leaf blocks before authorized entry");
 // Include conservative full fixture volumes in the test clearance even
 // though currently the stock visual dressing doesn't spawn rigid bodies.
 const solids=rows.map(({bounds:b})=>{
  const q=[point(b.x0,b.z0,b.y0),point(b.x0,b.z1,b.y1),point(b.x1,b.z0,b.y0),point(b.x1,b.z1,b.y1)];
  return {minX:Math.min(...q.map(p=>p.x)),maxX:Math.max(...q.map(p=>p.x)),minY:q[0].y,maxY:q[1].y,
    minZ:Math.min(...q.map(p=>p.z)),maxZ:Math.max(...q.map(p=>p.z))};
 });
 open=true;active=buildResidenceWalkContact(p.shell,p.floor.floorY,{project:point,
  local:(x,z)=>p.placement.fromWorld({...frame.renderToSource(x/M,z/M),y:p.floor.floorY})},key=>angles.get(key)??0,true,()=>solids);
 assert(active);
 const living=walk(start,point(0,3.0));assert(living.gap<.085);
 const witnesses=[];
 const wall=compact.divider!;
 for(const [i,door] of compact.partitions.entries()){
  const sibling=compact.partitions[1-i],mid=(door.opening.left+door.opening.right)/2;
  const hinge={x:door.opening.left,z:door.z};
  const corners=[door.opening.left,door.opening.right].flatMap(x=>[door.z-.04,door.z+.04].map(z=>({x,z})));
  // Include both ordinary 86-degree opens and pushed limits, from both
  // sides. Separate 2 cm even after 1-degree continuous-sweep tolerance.
  for(let angle=-ROOM_HINGE_LIMIT_DEG;angle<=ROOM_HINGE_LIMIT_DEG;angle++){
   const at=corners.map(p=>rotateRoomLeaf(p,hinge,angle));
   const l=Math.min(...at.map(p=>p.x)),r=Math.max(...at.map(p=>p.x)),
     n=Math.min(...at.map(p=>p.z)),f=Math.max(...at.map(p=>p.z));
   for(const b of [{x0:wall[0],x1:wall[2],z0:wall[1],z1:wall[3]},...rows.map(q=>q.bounds)])
    assert(r+.02<b.x0||l-.02>b.x1||f+.02<b.z0||n-.02>b.z1,
       JSON.stringify({i,angle,b,leaf:[l,n,r,f]}));
  }
  const approach=walk(living.pose,point(mid,door.z-.91));assert(approach.gap<.085);
  assert.equal(world.clear(approach.pose.feet,point(mid,door.z-.52),INSPECTION_BODY),true);
  const target=point(mid,7.30),shut=walk(approach.pose,target);assert(shut.gap>1.3);
  angles.set(door.doorKey,86);
  const room=walk(approach.pose,target);assert(room.gap<.085,JSON.stringify({i,room}));
  const siblingX=(sibling.opening.left+sibling.opening.right)/2;
  assert.equal(world.clear(point(mid,7.3),point(siblingX,7.3),INSPECTION_BODY),false,"actual divider is solid");
  assert.equal(world.clear(point(siblingX,sibling.z-.76),point(siblingX,sibling.z+.76),INSPECTION_BODY),false,"other door stays closed");
  const latchSide=door.opening.right+.3;
  assert.equal(world.clear(point(latchSide,door.z-.76),point(latchSide,door.z+.76),INSPECTION_BODY),false,"solid wall/jamb beside the opening");
  const back=walk(room.pose,point(mid,door.z-.91));assert(back.gap<.085);
  angles.clear();
  const common=walk(back.pose,point(0,3));assert(common.gap<.085);
  const exit=walk(common.pose,start.feet);assert(exit.gap<.085);
  witnesses.push({door:door.doorKey,closedGap:shut.gap,roomGap:room.gap,exitGap:exit.gap});
 }
 // Non-activated alternative on the very same actual native house packet.
 // Both new X-facing doors use the real mesh/pivot and native collision,
 // not a second stock doorway or a hypothetical unrelated rectangle.
 const common=compact.rooms[0].id,privateA=compact.rooms[1].id,privateB=compact.rooms[2].id;
 const alternative:ResidenceRoomPlan={layout:"circulation-rects",rooms:[
  {id:common,near:0,far:2.9,lateral:[-3.2,3.2]},
  {id:privateA,near:2.9,far:8.7,lateral:[-3.2,-.7]},
  {id:privateB,near:2.9,far:8.7,lateral:[.7,3.2]},
 ],circulation:[[-.7,0,.7,8.7]],solidWalls:[[-3.2,2.84,-.7,2.96],[.7,2.84,3.2,2.96]],partitions:[
  {doorKey:common+"/x-left",floor:0,axis:"x",z:-.7,rooms:[common,privateA],span:[2.9,8.7],opening:{left:4.7,right:5.7,height:2.1}},
  {doorKey:common+"/x-right",floor:0,axis:"x",z:.7,rooms:[common,privateB],span:[2.9,8.7],opening:{left:4.7,right:5.7,height:2.1}},
 ]};
 const shell={...p.shell,roomPlan:alternative},mesh=buildResidenceShellMesh(shell,(x,z,y)=>{const w=p.placement.toWorld(x,z,y);return ownerFrame.sourceToRender(w.x,w.z,w.y);},.035,true);
 assert(mesh);assert.equal(mesh.roomLeaves.length,2);assert(mesh.roomLeaves.every(r=>r.end-r.start===36));assert.deepEqual(mesh.supports,p.mesh.supports);
 const rects=rectangularCirculationBounds(alternative,[-3.2,0,3.2,8.7],shell.clearHeightM);assert(rects);
 const rectRows=planGenericHomeDressing({...input,packet:{...p,shell,mesh}});assert(rectRows.length>0,"native measured rectangular rooms admit safe furniture");
 for(const row of rectRows){const r=rects.rooms.find(v=>v.id===row.roomKey)!;assert(r&&row.bounds.x0>=r.rect[0]-.001&&row.bounds.x1<=r.rect[2]+.001&&row.bounds.z0>=r.rect[1]-.001&&row.bounds.z1<=r.rect[3]+.001);
  assert(row.bounds.x1<-.7||row.bounds.x0>.7,"no furnishing in clear central route");}
 assert.equal(rectangularCirculationBounds({...alternative,circulation:[[-2,3,0,8.7]]},[-3.2,0,3.2,8.7],shell.clearHeightM),undefined);
 assert.equal(rectangularCirculationBounds({...alternative,partitions:[...alternative.partitions.slice(0,1),{...alternative.partitions[1],rooms:[privateA,privateB]}]},[-3.2,0,3.2,8.7],shell.clearHeightM),undefined);
 const xFixtures=rectRows.map(({bounds:b})=>{const q=[point(b.x0,b.z0,b.y0),point(b.x0,b.z1,b.y1),point(b.x1,b.z0,b.y0),point(b.x1,b.z1,b.y1)];
  return {minX:Math.min(...q.map(p=>p.x)),maxX:Math.max(...q.map(p=>p.x)),minY:q[0].y,maxY:q[1].y,minZ:Math.min(...q.map(p=>p.z)),maxZ:Math.max(...q.map(p=>p.z))};});
 active=buildResidenceWalkContact(shell,p.floor.floorY,{project:point,local:(x,z)=>p.placement.fromWorld({...frame.renderToSource(x/M,z/M),y:p.floor.floorY})},key=>angles.get(key)??0,true,()=>xFixtures);assert(active);
 const corridor=walk(start,point(0,5.35));assert(corridor.gap<.085,"native corridor accessible with both X leaves closed");
 for(const [i,door] of alternative.partitions.entries()){
  const player={acrossM:0,inwardM:5.35},c=roomDoorCoordinates(door,player),aim=roomDoorApproach(door,player,{acrossM:door.z*2,inwardM:5.35});
  assert(aim&&Math.abs(aim.target.z-5.2)<1e-10,"normal aimed X-door offer");
  assert(!roomDoorApproach(door,player,{acrossM:-door.z*2,inwardM:5.35}),"aim away does not offer");
  assert.deepEqual(roomDoorPoint(door,door.opening.left,0),{x:door.z,z:door.opening.left});
  const motion=roomDoorPlayer(door,player,{acrossM:door.z*.1,inwardM:5.4},.22);assert(motion.across>0&&Math.abs(motion.dx-.5)<1e-9);
  const x=i===0?-1.45:1.45,goal=point(x,5.35);
  assert(walk(corridor.pose,goal).gap>.70,"native X leaf blocks when closed");
  const angle=startRoomHinge(c.normal,c.plane).target;angles.set(door.doorKey,angle);
  const entered=walk(corridor.pose,goal);assert(entered.gap<.085,JSON.stringify({door,angle,entered}));
  assert.equal(world.clear(point(0,5.35),point(-x,5.35),INSPECTION_BODY),false,"other X leaf stays closed");
  const back=walk(entered.pose,point(0,5.35));assert(back.gap<.085);angles.clear();
  assert(walk(back.pose,start.feet).gap<.085,"actual same native exterior return");
 }
 t.diagnostic(JSON.stringify({packets:indices.size,footY:insideY,originalStance:plan.candidates[0],ownedFixtureCount:rows.length,witnesses,axisXRectangularFixtureCount:rectRows.length}));
});
