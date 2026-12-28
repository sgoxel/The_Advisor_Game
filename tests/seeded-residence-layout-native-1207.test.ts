import {residenceFootSupport} from "../src/residence-foot-support.ts";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";
import {featuresFor,WORLD_SEED,finalSurfaceAt,type Tile} from "../src/world.ts";
import {inspectionTile,inspectionHalo} from "../src/inspection-view.ts";
import {inspectionEntryPlanAt,beginDoorInspection} from "../src/inspection-entry-target.ts";
import {buildResidenceEntryPlan} from "../src/residence-entry-plan.ts";
import {buildResidenceTileShell} from "../src/residence-tile-shell.ts";
import {planResidenceShell} from "../src/residence-shell.ts";
import {startRoomHinge} from "../src/residence-door-hinge.ts";
import {roomDoorCoordinates,roomDoorPoint,roomDoorApproach,selectReachableRoomDoor} from "../src/residence-door-frame.ts";
import {buildResidenceWalkContact} from "../src/residence-walk-contact.ts";
import {LazySimulation} from "../src/simulation.ts";
import {buildInspectionNativeIndex} from "../src/inspection-native-index.ts";
import {captureInspectionTileSource} from "../src/inspection-detail-cache.ts";
import {createInspectionNativeWorld} from "../src/inspection-native-world.ts";
import {INSPECTION_BODY,stepInspection,type InspectionPose} from "../src/inspection-locomotion.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M,sourceToLonLat} from "../src/planet.ts";
import {climateSampleAt} from "../src/climate.ts";
import {roomBounce,roomBounceContains,residenceBounceEmission} from "../src/residence-room-bounce.ts";
import {residenceRoomPendant,selectResidenceLight} from "../src/residence-room-light.ts";
import {themedArtGeometry} from "../src/themed-art-geometry.ts";
import {createResidenceDressingStream,residenceDressingRooms} from "../src/residence-dressing-stream.ts";
import {planGenericHomeDressing} from "../src/residence-dressing-generic.ts";
import {chooseSeededResidenceLayout,seededResidenceLayoutPilot} from "../src/residence-seeded-layout.ts";
import type {TileGeometry,Geometry} from "../src/geometry-core.ts";
import {WORLD_SURFACE} from "../src/world-metal.ts";
import {buildResidenceShellMesh} from "../src/residence-shell-mesh.ts";
import {retainResidenceLeaf} from "../src/residence-detail-leaf.ts";
import {litSurfaceKind,SURFACE_KIND} from "../src/surface-detail.ts";
import {residenceInteriorSource} from "../src/residence-interior-source.ts";
const seed="ADVISOR-0126-ALDERWICK";
const witnesses=[
 {name:"Hearthbrook House",x:-48948.06200933019,z:11616.464628623502,style:"I",role:"artisan",urban:false},
 {name:"Moss House",x:-48949.5081983319,z:11606.877119181345,style:"compact",role:"merchant",urban:false},
 {name:"Mossford House",x:-49784.16513783728,z:11590.702673670985,style:"I",role:"merchant",urban:true},
 {name:"Crowwright House",x:-48943.03651614334,z:11613.260951657412,style:"L",role:"farmer",urban:false},
] as const;
assert.equal(WORLD_SEED,seed);
for(const site of witnesses)test("actual seeded "+site.style+" layout "+site.name,async t=>{
 const {x,z}=site,tile=inspectionTile(x,z)!,f=featuresFor(tile).find(f=>f.kind==="residence"&&f.name===site.name&&Math.hypot(f.x-x,f.z-z)<.00001);assert(f);
 const plan=inspectionEntryPlanAt({x,z});assert(plan.kind==="door"&&plan.code===f.code);
 const observations=new Map<string,Tile>();for(const point of [...plan.candidates,{x,z}])for(const q of inspectionHalo(inspectionTile(point.x,point.z)!)!)observations.set(q.key,q);
 type Packet={data?:TileGeometry;natural?:{surfaceVertices:number};error?:string};
 type Index=NonNullable<ReturnType<typeof buildInspectionNativeIndex>>;
 let packet:Packet|undefined,ownerGeometry:TileGeometry|undefined,source:NonNullable<TileGeometry["residenceInteriorSources"]>[number]|undefined;
 const before=globalThis.fetch,self=Object.getOwnPropertyDescriptor(globalThis,"self"),indices=new Map<string,Index>();
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(q:Packet){packet=q;}}});
 globalThis.fetch=async input=>{const url=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);if(url.protocol!=="file:")throw new Error("CPU test offline");return new Response(await readFile(url));};
 try{
  const {renderTileJob}=await import("../src/tile-render-worker.ts");
  for(const [key,q] of observations){packet=undefined;await renderTileJob({tile:q,kind:"detail",includeResidenceInteriorSources:true},performance.now());
   const p=packet as Packet|undefined;assert(p?.data&&p.natural,p?.error);const c=captureInspectionTileSource(p.natural.surfaceVertices,p.data)!;assert(c);const idx=buildInspectionNativeIndex(...c.layerArgs);assert(idx);indices.set(key,idx);
   if(key===tile.key){ownerGeometry=p.data;source=p.data.residenceInteriorSources?.find(r=>r.interiorId===f.code);}
  }
  // A larger home can cross the same fine detail seam even when its exterior
  // threshold and centre have complete halos. Load the real native owner ring
  // for every authored footprint corner and the intermediate wall points.
  if(source&&site.name==="Hearthbrook House"){
   const q=source,near=0,far=2*q.halfDepthM;
   const extra=new Map<string,Tile>();
   for(const a of [-q.halfWidthM,0,q.halfWidthM])for(const b of [near,far/2,far]){
    const x=q.entranceX+(a*q.cosYaw-b*q.sinYaw)*q.unitsPerMetreX,z=q.entranceZ+(-a*q.sinYaw-b*q.cosYaw)*q.unitsPerMetreZ;
    for(const t of inspectionHalo(inspectionTile(x,z)!)!)if(!indices.has(t.key))extra.set(t.key,t);
   }
   for(const [key,q] of extra){packet=undefined;await renderTileJob({tile:q,kind:"detail",includeResidenceInteriorSources:true},performance.now());
    const p=packet as Packet|undefined;assert(p?.data&&p.natural,p?.error);const c=captureInspectionTileSource(p.natural.surfaceVertices,p.data)!;assert(c);const idx=buildInspectionNativeIndex(...c.layerArgs);assert(idx);indices.set(key,idx);
   }
  }
 }finally{globalThis.fetch=before;if(self)Object.defineProperty(globalThis,"self",self);else Reflect.deleteProperty(globalThis,"self");}
 assert(source?.ownerId&&source.hasWindowOpenings&&seededResidenceLayoutPilot(seed,source,tile.key),JSON.stringify({tile:tile.key,feature:f.code,source}));
 const home=source,sim=new LazySimulation(),identity=sim.residentIdentityByCode(home.ownerId!)!,access=sim.residenceCameraAccess(home.ownerId,home);
 assert(identity&&access.ok&&identity.role===site.role);assert.equal(home.layoutHints?.urban,site.urban);
 const layoutFacts={identity,zone:climateSampleAt(sourceToLonLat(home.centreX,home.centreZ),home.centreY).zone};
 const frame=new LocalRenderFrame(plan.door.x,plan.door.z);
 const project=(p:{x:number;z:number;y:number})=>{const q=frame.sourceToRender(p.x,p.z,p.y);return {x:q.x*M,y:p.y,z:q.z*M};};
 let opened=false,active:ReturnType<typeof buildResidenceWalkContact>;const angles=new Map<string,number>();
 const world=createInspectionNativeWorld({frame,index:q=>indices.get(q.key),tileAtSource:p=>inspectionTile(p.x,p.z),neighbourhood:inspectionHalo,
  isDryWalkable(p){const q=finalSurfaceAt(p.x,p.z);return q.walkable&&q.water.kind==="none"&&q.deckHeight===null;},openResidenceLeaf:(q,id)=>opened&&q.key===tile.key&&id===home.interiorId,activeResidence:()=>active});
 const start=beginDoorInspection(plan,frame,world);assert(start?.grounded);
 const facade=(a:number)=>project({x:home.entranceX-a*home.sinYaw*home.unitsPerMetreX,z:home.entranceZ-a*home.cosYaw*home.unitsPerMetreZ,y:start.feet.y});
 const a=facade(-.2),b=facade(.2),outsideY=world.portalSurfacePoint(a.x,a.z)?.heightM,insideY=world.portalSurfacePoint(b.x,b.z)?.heightM;assert(outsideY!==undefined&&insideY!==undefined);
 const seam={outsideY,insideY},options={groundFloorRenderLiftM:.035,layoutFacts},p=buildResidenceTileShell(tile,seed,home,seam,options)!;assert(p);
 const rp=p.shell.roomPlan;assert.equal(rp?.layout,"circulation-rects");assert.equal(rp?.style,site.style);assert(rp);
 const other=buildResidenceTileShell(tile,seed,home,seam,options)!;assert.deepEqual(other.shell.roomPlan,rp);
 const entry=buildResidenceEntryPlan(seed,home)!;
 // Material-slice verification on the exact normal native admission above.
 // Do not change the geometry, contact or three existing layout selections.
 const g=p.mesh.geometry,alpha=(mesh:Geometry)=>mesh.colors.filter((_,i)=>i%4===3);
 const floorTag=entry.floor.material==="plank"?WORLD_SURFACE.floorPlank:WORLD_SURFACE.flagstone;
 const wallTag=entry.wallFinish==="timber"?WORLD_SURFACE.wood:WORLD_SURFACE.plaster;
 const wallRGB=entry.wallFinish==="timber"?[159,132,100]:[178,172,149];
 const ceilingRGB=entry.wallFinish==="timber"?[135,113,88]:[153,148,130];
 const flags=new Set(alpha(g)),tagAt=(i:number)=>g.colors[g.indices[i]*4+3];
 const materialFaces=(rgb:number[],tag:number)=>{let count=0;for(let i=0;i<g.indices.length;i+=3){const j=g.indices[i]*4;if(rgb.every((v,n)=>g.colors[j+n]===v)){
   for(let n=0;n<3;n++)assert.equal(tagAt(i+n),tag);count++;}}return count;};
 const ceilingTag=entry.wallFinish==="timber"?WORLD_SURFACE.ceilingWood:WORLD_SURFACE.ceilingPlaster;
 const walls=materialFaces(wallRGB,wallTag),ceilings=materialFaces(ceilingRGB,ceilingTag);assert(walls>0&&ceilings>0);
 assert.equal(flags.has(255),false,"all opaque shell faces have authored material identity");
 for(const [a,b] of p.mesh.supports)for(let i=a;i<b;i++)assert.equal(tagAt(i),floorTag);
 for(const r of p.mesh.roomLeaves)for(let i=r.start;i<r.end;i++)assert.equal(tagAt(i),WORLD_SURFACE.doorWood);
 assert.equal(litSurfaceKind([55,43,34],0,WORLD_SURFACE.doorWood),SURFACE_KIND.wood);
 assert(ownerGeometry&&home.closedLeafDetailRange);
 const leaf=retainResidenceLeaf(ownerGeometry.detail,home.closedLeafDetailRange);assert(leaf&&leaf.indices.length===30);
 assert(alpha(leaf).every(tag=>tag===WORLD_SURFACE.doorWood));
 assert(alpha(ownerGeometry.structures).includes(WORLD_SURFACE.plaster));
 for(const layer of [ownerGeometry.residenceGlass,ownerGeometry.nightGlow,ownerGeometry.lampPools])
  if(layer)assert(!alpha(layer).some(a=>[WORLD_SURFACE.doorWood,WORLD_SURFACE.plaster,WORLD_SURFACE.stone].includes(a as 228|232|236)));
 const projectLocal=(x:number,z:number,y:number)=>({x,y,z:-z});
 const wood=buildResidenceShellMesh(p.shell,projectLocal,.035,true,undefined,{floor:"plank",wall:"timber"})!;
 const stone=buildResidenceShellMesh(p.shell,projectLocal,.035,true,undefined,{floor:"flagstone",wall:"limewash"})!;
 for(const k of ["positions","normals","indices"] as const)assert.deepEqual(wood.geometry[k],stone.geometry[k]);
 assert.deepEqual(wood.supports,stone.supports);assert.deepEqual(wood.roomLeaves,stone.roomLeaves);
 assert.equal(wood.geometry.colors.byteLength,stone.geometry.colors.byteLength);
 const materialReceipt={floor:entry.floor.material,wall:entry.wallFinish,walls,ceilings,flags:[...flags],vertices:g.positions.length/3,triangles:g.indices.length/3,colorBytes:g.colors.byteLength};

 const legacy=planResidenceShell(entry,1,home.authoredWallHeightM!,{homeId:home.interiorId,roomCount:3})!;
 for(const k of ["floors","ceiling","walls","opening","stairs"] as const)assert.deepEqual(p.shell[k],legacy[k],"unchanged exterior, windows/floor/stair authority");
 const w=entry.floor.halfWidthM,d=entry.floor.depthM,h=p.shell.clearHeightM;
 assert.deepEqual(chooseSeededResidenceLayout(seed,home,w,d,h,layoutFacts),rp);
 const invalidIdentity={...identity,code:"foreign"},noOwner={zone:layoutFacts.zone};assert.deepEqual(chooseSeededResidenceLayout(seed,home,w,d,h,{identity:invalidIdentity,zone:layoutFacts.zone}),chooseSeededResidenceLayout(seed,home,w,d,h,noOwner),"wrong owner facts ignored");
 const stamp={tileKey:tile.key,serial:7,seed,interiorId:home.interiorId};
 const props=planGenericHomeDressing({tile,source:home,packet:p,installed:stamp,opened:stamp,access,inventory:{stamp,complete:true,fixtures:[]}});
 assert(props.length>=2,JSON.stringify({site,props,rp}));
 if(site.name==="Hearthbrook House"){
  const old=buildResidenceTileShell(tile,seed,home,seam,{groundFloorRenderLiftM:.035})!;
  assert.notEqual(old.shell.roomPlan?.layout,"circulation-rects","unverified context keeps stock");
  const oldRows=planGenericHomeDressing({tile,source:home,packet:old,installed:stamp,opened:stamp,access,inventory:{stamp,complete:true,fixtures:[]}});
  assert.equal(oldRows.length,4);assert.deepEqual(props.slice(0,4).map(r=>[r.id,r.recipe]),oldRows.map(r=>[r.id,r.recipe]));
  for(let k=0;k<2;k++)assert(props[k].centerM.every((n,i)=>Math.abs(n-oldRows[k].centerM[i])<.00001),"retained exact floor prop position");
  assert(Math.abs(props[2].centerM[2]-7.42)<.00001,"hutch relocated 0.4524m beyond sweep, stable ID");
  assert(props.length>=5);assert.equal(props[4].roomKey,rp.rooms[2].id);assert.equal(props[4].recipe.key,"travel-trunk");
  assert.equal(props[3].supportKey,"native-work-front-wall/rear-face");
  assert.deepEqual(planGenericHomeDressing({tile,source:home,packet:p,installed:stamp,opened:stamp,access,inventory:{stamp,complete:true,fixtures:[props[3].bounds]}}),[],"occupied mount cannot silently drop an object while granting migrated roster");
  const g=p.mesh.geometry,idx=g.indices.slice();
  // The actual front-left wall's +z quad follows the ground, roof and three other box faces.
  const host=2*36+4*6; idx.set(idx.slice(host,host+3),host+3);
  assert.deepEqual(planGenericHomeDressing({tile,source:home,packet:{...p,mesh:{...p.mesh,geometry:{...g,indices:idx}}},installed:stamp,opened:stamp,access,inventory:{stamp,complete:true,fixtures:[]}}),[],"damaged native rack wall loses certification");
  assert(Math.abs(props[3].bounds.z0-3.105)<.00001);
  assert.deepEqual(props.map(r=>r.id),planGenericHomeDressing({tile,source:home,packet:other,installed:stamp,opened:stamp,access,inventory:{stamp,complete:true,fixtures:[]}}).map(r=>r.id));
  assert.deepEqual(chooseSeededResidenceLayout(seed,home,w,d,h,layoutFacts),chooseSeededResidenceLayout(seed,home,w,d,h,{identity:{...identity},zone:layoutFacts.zone}));
 }
 // Exact source-side original primary IDs and room set quotas. Existing
 // receipts must remain first and unchanged; scoped room generation must not
 // reroll them or synthesize a neighboring room's furniture.
 const expectedProps={"Hearthbrook House":9,"Moss House":6,"Mossford House":7,"Crowwright House":7}[site.name];
 assert.equal(props.length,expectedProps);
 const baseSlots=site.name==="Moss House"?["rect-wall/-1/2","rect-wall/-1/0","rect-wall/-1/0"]:
   site.name==="Mossford House"?["rect-wall/-1/0","rect-wall/-1/0","rect-wall/1/0"]:
   ["rect-wall/1/0","rect-wall/1/0","rect-wall/1/2"];
 if(site.name!=="Hearthbrook House")assert.deepEqual(props.slice(0,3).map(r=>r.id),
   baseSlots.map((slot,i)=>JSON.stringify(["home-dressing-v1",seed,home.interiorId,rp.rooms[i].id,0,slot])));
 for(const type of ["trestle-table","carved-chair","sleeping-pallet"] as const)assert(props.some(r=>r.recipe.key===type),site.name+" "+type);
 const supplements=props.filter(r=>r.slotKey.startsWith("room-set/"));
 assert(supplements.length===props.length-(site.name==="Hearthbrook House"?5:3));
 for(const extra of supplements){
   assert(extra.storey===0&&extra.bounds.y0===0);
   assert.equal(residenceFootSupport(p.shell,extra.centerM[0],extra.centerM[2],{minYM:-.001,maxYM:.001}),0);
   const geometry=themedArtGeometry({family:"residence",kind:extra.recipe.key,variant:extra.recipe.condition==="maintained"?0:1});
   assert(geometry&&geometry.triangles<=extra.recipe.maxTriangles);
   assert.deepEqual(geometry.sizeM,extra.recipe.sizeM);
   const room=rp.rooms.find(r=>r.id===extra.roomKey)!;
   assert(extra.bounds.x0>room.lateral![0]&&extra.bounds.x1<room.lateral![1]&&extra.bounds.z0>room.near&&extra.bounds.z1<room.far);
   for(const other of props.filter(r=>r.id!==extra.id))assert(extra.bounds.x1<=other.bounds.x0||extra.bounds.x0>=other.bounds.x1||extra.bounds.z1<=other.bounds.z0||extra.bounds.z0>=other.bounds.z1||extra.bounds.y1<=other.bounds.y0||extra.bounds.y0>=other.bounds.y1,"no intersecting fixture");
 }
 for(const room of rp.rooms){
   assert.deepEqual(planGenericHomeDressing({tile,source:home,packet:other,installed:stamp,opened:stamp,access,roomKeys:new Set([room.id]),inventory:{stamp,complete:true,fixtures:[]}}),
    props.filter(r=>r.roomKey===room.id),"same room receipts after reload, never regenerate neighboring rooms");
 }
 const calls:string[][]=[];
 const streamed=createResidenceDressingStream(p,home.interiorId,roomKeys=>{
   assert(roomKeys?.size===1,"one independent actual room plan per update");calls.push([...roomKeys]);
   return planGenericHomeDressing({tile,source:home,packet:p,installed:stamp,opened:stamp,access,roomKeys,inventory:{stamp,complete:true,fixtures:[]}});
 },r=>({id:r.id,art:{family:"residence",kind:r.recipe.key,variant:0},x:r.worldCenter.x,y:r.worldCenter.y,z:r.worldCenter.z,yaw:r.yawRad}));
 assert.equal(calls.length,0,"shell build and door preparation never generate furnishing mesh receipts");
 assert.equal(streamed.update({acrossM:0,inwardM:-1,aboveFloorM:0},0,true).length,0);assert.equal(calls.length,0);
 assert.equal(streamed.update({acrossM:0,inwardM:.13,aboveFloorM:0},100,false).length,0);assert.equal(calls.length,0);
 const warm=streamed.update({acrossM:0,inwardM:.13,aboveFloorM:0},200,true);assert.equal(calls.length,1);assert.equal(calls[0][0],rp.rooms[0].id);
 assert.equal(streamed.update({acrossM:0,inwardM:.13,aboveFloorM:0},201,true),warm);assert.equal(calls.length,1);
 let time=400;
 for(const r of rp.rooms){const [left,right]=r.lateral!;const at={acrossM:(left+right)/2,inwardM:(r.near+r.far)/2,aboveFloorM:0};
   streamed.update(at,time,true);time+=200;
 }
 assert.equal(streamed.evidence().generated.length,rp.rooms.length);assert.equal(calls.length,rp.rooms.length);
 assert.deepEqual([...streamed.props.map(r=>r.id)].sort(),props.map(r=>r.id).sort(),"progressive room union preserves previous canonical furnishing IDs");
 const retained=streamed.props;streamed.update({acrossM:0,inwardM:.13,aboveFloorM:0},time,true);assert.equal(streamed.props,retained,"same-owner return retains original placements");
 for(const row of retained){const a=props.find(p=>p.id===row.id)!;assert.deepEqual([row.x,row.y,row.z],[a.worldCenter.x,a.worldCenter.y,a.worldCenter.z]);}
 t.diagnostic(JSON.stringify({stream:streamed.evidence(),oneRoomCalls:calls.length,initialProps:warm.length}));
 const fixtureCalls:string[]=[],lampStream=createResidenceDressingStream(p,home.interiorId,()=>[],r=>{throw Error("no furnishings in light-only test")},room=>{
   fixtureCalls.push(room.key);return residenceRoomPendant(p,tile,room,home.interiorId);
 });
 assert.equal(fixtureCalls.length,0);lampStream.update({acrossM:0,inwardM:-1,aboveFloorM:0},0,true);assert.equal(fixtureCalls.length,0);
 const firstLight=lampStream.update({acrossM:0,inwardM:.13,aboveFloorM:0},200,true);assert.equal(firstLight.length,1);assert.equal(fixtureCalls.length,1);
 const firstRoom=lampStream.activeRoom({acrossM:0,inwardM:.13,aboveFloorM:0});assert.equal(firstRoom,rp.rooms[0].id);
 const states=lampStream.lightSwitches();assert.equal(states.length,rp.rooms.length);assert(states.every(s=>s.enabled));
 assert.equal(lampStream.setRoomLight("foreign",false),false);assert.equal(fixtureCalls.length,1);
 const rear=rp.rooms.at(-1)!.id;assert(lampStream.setRoomLight(rear,false));assert.equal(fixtureCalls.length,1,"switch does not generate an unvisited room");
 assert(lampStream.setRoomLight(firstRoom!,false));assert.equal(selectResidenceLight(lampStream.props,firstRoom,new Set([firstLight[0].id])),undefined,"switch off stops the real visible dynamic light");
 assert.equal(lampStream.props[0].residenceLight?.enabled,false);assert(lampStream.setRoomLight(firstRoom!,true));
 assert.equal(selectResidenceLight(lampStream.props,firstRoom,new Set([firstLight[0].id]))?.id,firstLight[0].id);
 assert.equal(fixtureCalls.length,1,"existing mounted lantern is not regenerated by switches");
 assert.equal(selectResidenceLight(firstLight,firstRoom,new Set()),undefined);assert.equal(selectResidenceLight(firstLight,firstRoom,new Set([firstLight[0].id]))?.id,firstLight[0].id);
 let lt=500;for(const r of residenceDressingRooms(p,home.interiorId)){
   const [l,n,R,f]=r.rect;lampStream.update({acrossM:(l+R)/2,inwardM:(n+f)/2,aboveFloorM:r.floorYM},lt,true);lt+=200;
 }
 assert.equal(lampStream.props.length,rp.rooms.length);assert.equal(fixtureCalls.length,rp.rooms.length);
 const later=lampStream.props.find(p=>p.residenceLight?.roomKey===rear)!;assert.equal(later.residenceLight?.enabled,false,"pre-generation switch state applies when the actual room loads");
 assert.equal(selectResidenceLight(lampStream.props,rear,new Set(lampStream.props.map(p=>p.id))),undefined);
 for(const row of lampStream.props){const light=row.residenceLight!,g=themedArtGeometry(row.art);assert(g&&g.triangles<=108);assert(light.rangeM<=5.2&&light.intensity<=2.6&&light.intensity>=1.9);assert.equal(row.art.family,"residence-light");
   const loc=p.placement.fromWorld(row);assert(Math.abs(loc.aboveFloorM-(p.shell.ceiling.yM-.16))<.0001);assert(loc.aboveFloorM-.16>=1.88);
   const room=residenceDressingRooms(p,home.interiorId).find(r=>r.key===light.roomKey)!;
   const [l,n,R,f]=room.rect,a=loc.acrossM,z=loc.inwardM,radius=light.rangeM*Math.tan(light.outerConeDeg*Math.PI/180);
   // Entry transfers and clears the full themed packet. Only the retained native shell/placement survive in the draw.
   const openedPlacement:{plan:typeof p.shell;placement:typeof p.placement;themedPacket?:typeof p}={plan:p.shell,placement:p.placement,themedPacket:p};
   openedPlacement.themedPacket=undefined;assert.equal(openedPlacement.themedPacket,undefined);
   const bounce=roomBounce(openedPlacement,home.interiorId,{...row,residenceLight:{...light,enabled:true}},frame);assert(bounce);
   const sample=(x:number,z:number,y:number)=>{const q=p.placement.toWorld(x,z,y),v=frame.sourceToRender(q.x,q.z,q.y);return [v.x,v.y,v.z] as const;};
   for(const X of [l+.08,(l+R)/2,R-.08])for(const Z of [n+.08,(n+f)/2,f-.08])assert(roomBounceContains(bounce,sample(X,Z,room.floorYM)),"all nine actual room floor samples inside fill");
   for(const [X,Z,Y] of [[l-.12,z,room.floorYM],[R+.12,z,room.floorYM],[a,n-.12,room.floorYM],[a,f+.12,room.floorYM],[a,z,room.floorYM-.12],[a,z,p.shell.ceiling.yM+.12]])assert(!roomBounceContains(bounce,sample(X,Z,Y)),"no bounce beyond room or slab");
   assert.equal(roomBounce(openedPlacement,home.interiorId,{...row,residenceLight:{...light,enabled:false}},frame),undefined);
   for(const other of residenceDressingRooms(p,home.interiorId).filter(q=>q.key!==room.key)){
    const [L,N,U,F]=other.rect;assert(!roomBounceContains(bounce,sample((L+U)/2,(N+F)/2,other.floorYM)),"other actual room stays unlit");
   }
   const rebased=new LocalRenderFrame(tile.minX+tile.size*.55,tile.minZ+tile.size*.45), rb=roomBounce(openedPlacement,home.interiorId,{...row,residenceLight:{...light,enabled:true}},rebased);assert(rb);
   const c=p.placement.toWorld(a,z,room.floorYM),rv=rebased.sourceToRender(c.x,c.z,c.y);assert(roomBounceContains(rb,[rv.x,rv.y,rv.z]),"same native room after render origin changes");
   assert(residenceBounceEmission(false).includes("dVertexNormalW")&&residenceBounceEmission(true).includes("dVertexNormalW"));
   assert(radius<=Math.min(a-l,R-a,z-n,f-z)-.12+1e-5,"light cone stays inside actual room walls");
   assert(loc.aboveFloorM-.12-light.rangeM>=room.floorYM-.061,"cone ends above lower slab");
 }
 const original=p.mesh.geometry,invalid={...p,mesh:{...p.mesh,geometry:{...original,normals:Float32Array.from(original.normals.map((v,i)=>i%3===1&&v<-.9?0:v))}}};
 assert.equal(residenceRoomPendant(invalid,tile,residenceDressingRooms(p,home.interiorId)[0],home.interiorId),undefined,"missing actual downward ceiling rejects fixture");
 t.diagnostic(JSON.stringify({nativePendantCount:lampStream.props.length,firstFixture:fixtureCalls[0],groups:new Set(lampStream.props.map(p=>p.art.family)).size}));
 const point=(x:number,z:number,y=0)=>project(p.placement.toWorld(x,z,y));
 const solid=props.map(({bounds:b})=>{const q=[point(b.x0,b.z0,b.y0),point(b.x0,b.z1,b.y1),point(b.x1,b.z0,b.y0),point(b.x1,b.z1,b.y1)];return {minX:Math.min(...q.map(p=>p.x)),maxX:Math.max(...q.map(p=>p.x)),minY:q[0].y,maxY:q[1].y,minZ:Math.min(...q.map(p=>p.z)),maxZ:Math.max(...q.map(p=>p.z))};});
 const walk=(start:InspectionPose,target:{x:number;z:number})=>{let pose=start;const gap=()=>Math.hypot(pose.feet.x-target.x,pose.feet.z-target.z);for(let i=0;i<290&&gap()>.09;i++){const {x,z}=pose.feet;pose=stepInspection({...pose,yaw:Math.atan2(target.x-x,z-target.z)},{forward:true,back:false,left:false,right:false},1/30,world);assert(pose.grounded);}return {pose,gap:gap()};};
 const at=(pose:InspectionPose,x:number,z:number)=>{const r=walk(pose,point(x,z));assert(r.gap<.09,JSON.stringify({style:rp.style,x,z,gap:r.gap,actual:p.placement.fromWorld({...frame.renderToSource(r.pose.feet.x/M,r.pose.feet.z/M),y:r.pose.feet.y}),angles:[...angles]}));return r.pose;};
 assert(walk(start,point(0,1.2)).gap>.7,"closed native exterior");
 opened=true;active=buildResidenceWalkContact(p.shell,p.floor.floorY,{project:point,local:(x,z)=>p.placement.fromWorld({...frame.renderToSource(x/M,z/M),y:p.floor.floorY})},key=>angles.get(key)??0,true,()=>solid);assert(active);
 let lobby=at(start,0,1.2);
 if(site.name==="Mossford House"){
  // Reproduce the ordinary mobile witness stance. Both native closed leaves
  // are in reach, but facing left must not activate the physically nearer
  // right leaf behind the camera. No test collision stub or fake doorway.
  const centre={acrossM:.075,inwardM:5.346},aheadLeft={acrossM:centre.acrossM-1,inwardM:centre.inwardM},
    aheadRight={acrossM:centre.acrossM+1,inwardM:centre.inwardM};
  const actual=point(centre.acrossM,centre.inwardM);
  const reach=(q:{x:number;z:number})=>world.clear(actual,point(q.x,q.z),INSPECTION_BODY)===true;
  const doors=rp.partitions,none=()=>false,left=doors.find(d=>d.z<0)!,right=doors.find(d=>d.z>0)!;
  assert.equal(selectReachableRoomDoor(doors,centre,undefined,0,none,reach)?.doorKey,right.doorKey,"old nearest chooses the opposite sibling");
  assert.equal(selectReachableRoomDoor(doors,centre,aheadLeft,0,none,reach)?.doorKey,left.doorKey,"mobile camera aims toward left");
  assert.equal(selectReachableRoomDoor(doors,centre,aheadRight,0,none,reach)?.doorKey,right.doorKey,"same stance, camera aims toward right");
  assert.equal(selectReachableRoomDoor(doors,centre,aheadLeft,0,k=>k===left.doorKey,reach),undefined,"already open aimed leaf never opens sibling behind camera");
  assert.equal(selectReachableRoomDoor(doors,centre,aheadLeft,0,none,()=>false),undefined,"contact gate remains authoritative");
 }const hall=rp.style==="L"?rp.circulation!.at(-1)!:null,centre=hall?(hall[0]+hall[2])/2:0,lobbyEnd=rp.rooms[0].far;
 for(const door of rp.partitions){
  const mid=(door.opening.left+door.opening.right)/2;
  const privateRoom=rp.rooms.find(r=>r.id===door.rooms[1])!,inside=(q:{x:number;z:number})=>q.x>=privateRoom.lateral![0]&&q.x<=privateRoom.lateral![1]&&q.z>=privateRoom.near&&q.z<=privateRoom.far;
  const m=roomDoorPoint(door,mid,-.65),n=roomDoorPoint(door,mid,.65),sign=inside(m)?1:-1;
  const common=roomDoorPoint(door,mid,sign*.65),target=roomDoorPoint(door,mid,-sign*1.35);
  let before=lobby;
  if(hall){before=at(before,0,lobbyEnd-.65);before=at(before,centre,lobbyEnd-.65);}
  if(door.axis==="x")before=at(before,centre,mid);
  before=at(before,common.x,common.z);
  const player={acrossM:common.x,inwardM:common.z},coords=roomDoorCoordinates(door,player);
  assert(roomDoorApproach(door,player,{acrossM:target.x,inwardM:target.z}));
  assert(walk(before,point(target.x,target.z)).gap>.8,"closed private door blocks");
  angles.set(door.doorKey,startRoomHinge(coords.normal,coords.plane).target);
  const entered=at(before,target.x,target.z),back=at(entered,common.x,common.z);angles.clear();
  let retreat=back;
  if(door.axis==="x")retreat=at(retreat,centre,mid);
  if(hall){retreat=at(retreat,centre,lobbyEnd-.65);retreat=at(retreat,0,lobbyEnd-.65);}
  retreat=at(retreat,0,1.2);assert(walk(retreat,start.feet).gap<.09);
 }
 t.diagnostic(JSON.stringify({site,source:home.interiorId,owner:home.ownerId,door:plan.door,ownerTile:tile.key,stance:plan.candidates[0],footY:insideY,rooms:rp.rooms,partitions:rp.partitions,materials:materialReceipt,fixtures:props.map(r=>({room:r.roomKey,kind:r.recipe.key,center:r.centerM}))}));
});

// Two independently authenticated native 6x8 cottages, same seed, footprint,
// authored occupancy and region. Variation follows actual home/owner facts;
// a foreign identity can never supply another house's occupation.
test("same footprint canonical owners pick stable distinct home layouts",()=>{
 const sim=new LazySimulation();
 const choose=(x:number,z:number,name:string)=>{
  const t=inspectionTile(x,z)!,f=featuresFor(t).find(q=>q.kind==="residence"&&q.name===name)!;assert(f);
  const source=residenceInteriorSource(f,t.size)!;assert(source);
  const identity=sim.residentIdentityByCode(source.ownerId!)!,access=sim.residenceCameraAccess(source.ownerId,source);
  assert(access.ok&&identity);
  const zone=climateSampleAt(sourceToLonLat(source.centreX,source.centreZ),source.centreY).zone;
  const entry=buildResidenceEntryPlan(seed,source)!;
  const footprint=[entry.floor.halfWidthM,entry.floor.depthM,2.63] as const;
  const plan=chooseSeededResidenceLayout(seed,source,...footprint,{identity,zone})!;
  assert.deepEqual(plan,chooseSeededResidenceLayout(seed,{...source},...footprint,{identity:{...identity},zone}));
  return {source,identity,zone,footprint,plan};
 };
 const moss=choose(-48949.5081983319,11606.877119181345,"Moss House"),
  oak=choose(-48958.6611101429,11606.306284732935,"Oakfield House");
 assert.deepEqual(moss.footprint,oak.footprint);assert.deepEqual(moss.source.layoutHints,oak.source.layoutHints);assert.equal(moss.zone,oak.zone);
 assert.equal(moss.identity.role,"merchant");assert.equal(oak.identity.role,"innkeeper");
 assert.equal(moss.plan.style,"compact");assert.equal(oak.plan.style,"I");
 assert.notDeepEqual(moss.plan.rooms.map(r=>r.purpose),oak.plan.rooms.map(r=>r.purpose));
 assert.deepEqual(chooseSeededResidenceLayout(seed,moss.source,...moss.footprint,{identity:oak.identity,zone:moss.zone}),
  chooseSeededResidenceLayout(seed,moss.source,...moss.footprint,{zone:moss.zone}));
});
