import assert from "node:assert/strict";
import test from "node:test";
import {buildTile,type Geometry} from "../src/geometry-core.ts";
import {rebuildNaturalSurface} from "../src/natural-surface-mesh.ts";
import {refineTileSurfacePresentation} from "../src/surface-refinement.ts";
import {appendWildernessGeometry} from "../src/wilderness-geometry.ts";
import {convertTileGeometryToEnu,LocalRenderFrame} from "../src/render-frame.ts";
import {inspectionTile} from "../src/inspection-view.ts";
import {caveMouthFootprint,prepareCaveMouthPacket} from "../src/cave-runtime-packet.ts";
import {caveFloorAtDepth,nearbyCaveSections} from "../src/cave-room-plan.ts";
import {planMineInterior,streamedMineSections,mineStreamFootprintReady} from "../src/mine-route-plan.ts";
import {buildMineShell,readStockMineTimber} from "../src/mine-shell-geometry.ts";
import {buildCaveContact} from "../src/cave-shell-contact.ts";
import {inspectionCollision} from "../src/inspection-contact.ts";
import {INSPECTION_BODY} from "../src/inspection-locomotion.ts";
const seed="ADVISOR-0126-ALDERWICK";
const mines=[
 {code:seed+"/COUNTRYSIDE/-194/30/0/ENTRANCE",x:-49486.180145587496,z:7858.221464643144},
 {code:seed+"/COUNTRYSIDE/-190/45/0/ENTRANCE",x:-48508.49072508867,z:11652.718504769502},
 {code:seed+"/COUNTRYSIDE/-189/43/0/ENTRANCE",x:-48291.178690933724,z:11101.165368902432},
];
const empty:Geometry={positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()};
for(const sample of mines)test("native mine three-link lookahead eliminates the near transition cap; atomic contact and out-and-back "+sample.code,()=>{
 const tile=inspectionTile(sample.x,sample.z);assert(tile);
 const frame=new LocalRenderFrame(sample.x,sample.z);
 const natural=rebuildNaturalSurface(tile,empty);
 let data=buildTile(tile,{skipBaseTerrain:natural.replaced});
 if(natural.replaced)data.terrain=natural.geometry;
 data=refineTileSurfacePresentation(tile,data,natural.replaced,natural.waterBoundary4);appendWildernessGeometry(tile,data);convertTileGeometryToEnu(tile,data);
 const mouth=data.mineMouthReceipts?.find(m=>m.interiorId===sample.code);assert(mouth);
 const mine=planMineInterior(seed,caveMouthFootprint(mouth));assert(mine);
 const plan=mine.shell,threshold=plan.entranceId;
 const ids=plan.rooms.map(r=>r.id),haul=ids.slice(0,6),end=plan.rooms[5].point[1];
 const packet=prepareCaveMouthPacket(tile,data,natural.replaced?natural.surfaceVertices:0,mouth,plan,frame,"mine",(_p,roster)=>buildMineShell(mine,roster));assert(packet);
 assert.deepEqual(packet.initial,haul.slice(0,4));
 const gate=streamedMineSections(plan,threshold);assert.deepEqual(gate,packet.initial);
 assert.deepEqual(streamedMineSections(plan,"nonexistent"),[]);
 assert.deepEqual(streamedMineSections({...plan,links:plan.links.slice(0,1)},threshold),[]);
 assert.deepEqual(streamedMineSections({...plan,links:[...plan.links,plan.links[0]]},threshold),[]);
 for(const id of ids){
  const distance=new Map([[id,0]]),queue=[id];
  for(let i=0;i<queue.length;i++)for(const link of plan.links){
   const other=link.from===queue[i]?link.to:link.to===queue[i]?link.from:undefined;
   if(other&&!distance.has(other)){distance.set(other,distance.get(queue[i])!+1);queue.push(other);}
  }
  const actual=streamedMineSections(plan,id);
  assert.deepEqual(actual,ids.filter(r=>r===threshold||distance.get(r)!<=3));
  assert.deepEqual(actual,streamedMineSections({...plan,links:[...plan.links].reverse()},id));
 }
 const original=buildMineShell(mine,nearbyCaveSections(plan,threshold)),preloaded=buildMineShell(mine,gate),complete=buildMineShell(mine,ids);assert(original&&preloaded&&complete);
 assert(original.frontierFaces>0);assert(complete.frontierFaces===0);
 const firstAbsent=(shell:typeof preloaded)=>{for(let z=.25;z<end;z+=.25)if(!shell.ground(0,z,sample.code))return z;return end;};
 const oldCap=firstAbsent(original),newCap=firstAbsent(preloaded);
 assert(oldCap>0&&newCap-oldCap>8,JSON.stringify({oldCap,newCap}));
 assert(newCap-plan.rooms[1].point[1]>8);
 assert.equal(packet.first.localGround(0,oldCap+.5,sample.code)?.owner,preloaded.ground(0,oldCap+.5,sample.code)?.owner);
 assert.equal(packet.first.localGround(0,newCap+.5,sample.code),undefined);
 const gridFrame={project:(x:number,z:number,y:number)=>({x,y,z}),local:(x:number,z:number)=>({acrossM:x,inwardM:z})};
 const oldContact=buildCaveContact(original,gridFrame),newContact=buildCaveContact(preloaded,gridFrame);assert(oldContact&&newContact);
 const body=INSPECTION_BODY;
 const castGrid=(contact:typeof oldContact)=>inspectionCollision({supports:(x,z)=>contact.ground(x,z,sample.code,1),solids:b=>contact.solids(b,sample.code)});
 const q=(z:number)=>({x:0,y:caveFloorAtDepth(z),z});
 assert.equal(castGrid(oldContact).clear(q(oldCap-.4),q(oldCap+.4),body),false,"old displayed cap had matching physical contact");
 assert.equal(castGrid(newContact).clear(q(oldCap-.4),q(oldCap+.4),body),true,"the real connector is visible/open and physically clear far before arrival");
 assert.equal(castGrid(newContact).clear(q(newCap-.4),q(newCap+.4),body),false,"not-prepared far frontier remains a matching physical blocker");

 let section=packet.first,current=threshold,swaps=0,maxVertices=0,maxTris=0,maxRooms=0,minAhead=Infinity,steps=0;
 const at=(z:number,x=0)=>packet.movement.project(x,z,caveFloorAtDepth(z));
 const makeCast=()=>inspectionCollision({
  supports:(x,z)=>section.contact.ground(x,z,sample.code,mouth.thresholdHeightM+1),
  solids:b=>section.contact.solids(b,sample.code),
 });
 const key=(r:readonly string[])=>[...r].sort().join("|");
 function account(){
  maxVertices=Math.max(maxVertices,section.geometry.positions.length/3);
  maxTris=Math.max(maxTris,section.geometry.indices.length/3);
  maxRooms=Math.max(maxRooms,section.loadedSectionIds.length);
  assert(section.loadedSectionIds.includes(threshold),"entry/exit pinned");
 }
 account();
 const release=(z:number,x=0)=>{
  const actual=section.localGround(x,z,sample.code);assert(actual,"native currently committed center floor");
  if(actual.owner===current)return;
  const roster=streamedMineSections(plan,actual.owner);assert(roster.includes(actual.owner));
  if(key(roster)!==section.loadedSectionKey){
   // Equivalent readiness gate: both original local owner and the newly
   // prepared packet certify the current actual feet before replacement.
   const old=section,feet=at(z,x);
   const next=packet.section(roster);assert(next&&next.loadedSectionKey===key(roster));
   assert(next.contact.ground(feet.x,feet.z,sample.code,feet.y+.03));
   const read=(x:number,z:number,reach:number)=>next.contact.ground(x,z,sample.code,reach);
   assert(mineStreamFootprintReady(feet,body.radiusM,read));
   assert(!mineStreamFootprintReady(feet,body.radiusM,(x,z,reach)=>
     Math.abs(x-feet.x-body.radiusM)<1e-6&&Math.abs(z-feet.z-body.radiusM)<1e-6?undefined:read(x,z,reach)),
    "a missing corner prevents committing otherwise valid center support");
   assert.equal(next.localGround(x,z,sample.code)?.owner,actual.owner);
   assert(old.contact.ground(feet.x,feet.z,sample.code,feet.y+.03));
   section=next;swaps++;account();
  }
  current=actual.owner;
 };
 const advance=(a:number,b:number)=>{
  release(a);
  const cast=makeCast(),from=at(a),to=at(b);
  assert(cast.ground(from.x,from.z,body.radiusM),"whole footprint on current native floor");
  assert(cast.ground(to.x,to.z,body.radiusM),"whole footprint on destination native floor");
  assert.equal(cast.clear(from,to,body),true,JSON.stringify({a,b,current,roster:section.loadedSectionIds}));
  steps++;
  // The first cap must always lie far ahead of an ordinary current room
  // on the forward haul. Complete loaded suffix may end at work, of course.
  for(let test=b+.25;test<end-.3;test+=.25)if(!section.localGround(0,test,sample.code)){minAhead=Math.min(minAhead,test-b);break;}
 };
 const start=.45,finish=end-.4;
 for(let a=start;a<finish-1e-8;){const b=Math.min(finish,a+.12);advance(a,b);a=b;}
 release(finish);
 assert(section.loadedSectionIds.includes(haul[5]));
 const workSection=section,workStamp={interiorId:sample.code,outsideSurfaceKey:tile.key,ownerSerial:1,displaySerial:1,collisionSerial:1,nativeSerial:1,sectionId:haul[5],loadedSectionKey:section.loadedSectionKey,open:true,side:"underground" as const,fixtures:{complete:true,nativeSerial:1,rects:[]}};
 const stockWork=packet.section(nearbyCaveSections(plan,haul[5]));assert(stockWork);
 assert.deepEqual(packet.dressing(seed,section,workStamp),packet.dressing(seed,stockWork,{...workStamp,loadedSectionKey:stockWork.loadedSectionKey}),"existing native work props unchanged by distant preloads");
 const reloaded=packet.section([...section.loadedSectionIds].reverse());assert(reloaded);
 assert.deepEqual(reloaded.geometry,section.geometry,"regeneration same SEED/owner/roster yields identical geometry");
 const branch=plan.rooms.find(r=>r.id.endsWith("/SIDE-A"));
 // The real stock side drift is linked laterally from timber B. Walk to
 // its native pocket and back, not to a fabricated adjacent section.
 const branchZ=branch?.point[1],turn=branchZ??start;
 for(let a=finish;a>turn+1e-8;){const b=Math.max(turn,a-.12);advance(a,b);a=b;}
 let branchSteps=0;
 if(branch&&branchZ!==undefined){
  const bx=branch.point[0],sign=Math.sign(bx),len=Math.abs(bx);
  const visit=(a:number,b:number)=>{
   release(branchZ,a*sign);
   const cast=makeCast(),from=at(branchZ,a*sign),to=at(branchZ,b*sign);
   assert(cast.ground(from.x,from.z,body.radiusM)&&cast.ground(to.x,to.z,body.radiusM),"side drift retained authentic ground");
   assert.equal(cast.clear(from,to,body),true);
   branchSteps++;
  };
  for(let a=0;a<len-1e-8;){const b=Math.min(len,a+.12);visit(a,b);a=b;}
  release(branchZ,bx);assert.equal(current,branch.id);
  for(let a=len;a>1e-8;){const b=Math.max(0,a-.12);visit(a,b);a=b;}
  for(let a=branchZ;a>start+1e-8;){const b=Math.max(start,a-.12);advance(a,b);a=b;}
 }
 release(start);assert.equal(current,threshold);
 const currentCast=makeCast(),p=at(plan.rooms[1].point[1]),wall=packet.movement.project(3.2,plan.rooms[1].point[1],caveFloorAtDepth(plan.rooms[1].point[1]));
 assert.equal(currentCast.clear(p,wall,body),false,"true outer chamber wall remains physical");
 assert(swaps>0&&maxRooms<=8&&maxVertices<=6500&&maxTris<=6000);
 assert(minAhead>5,JSON.stringify({minAhead,swaps,oldCap,newCap}));
 assert.equal(workSection.localGround(0,end,sample.code+"-other"),undefined);
 const maxBytes=maxVertices*(3*4+3*4+4)+maxTris*3*4;
 assert(maxBytes<=256*1024,"bounded stock geometry, ≤256KiB");
 console.log(JSON.stringify({mine:sample.code,variant:mine.variant,oldCap,newCap,minAhead,maxRooms,maxVertices,maxTris,maxBytes,swaps,steps,branchSteps,workModels:packet.dressing(seed,workSection,workStamp).map(r=>r.model)}));
});
