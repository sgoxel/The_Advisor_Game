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
import {roomDoorCoordinates,roomDoorPoint,roomDoorApproach} from "../src/residence-door-frame.ts";
import {buildResidenceWalkContact} from "../src/residence-walk-contact.ts";
import {LazySimulation} from "../src/simulation.ts";
import {buildInspectionNativeIndex} from "../src/inspection-native-index.ts";
import {captureInspectionTileSource} from "../src/inspection-detail-cache.ts";
import {createInspectionNativeWorld} from "../src/inspection-native-world.ts";
import {INSPECTION_BODY,stepInspection,type InspectionPose} from "../src/inspection-locomotion.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M,sourceToLonLat} from "../src/planet.ts";
import {climateSampleAt} from "../src/climate.ts";
import {planGenericHomeDressing} from "../src/residence-dressing-generic.ts";
import {chooseSeededResidenceLayout,seededResidenceLayoutPilot} from "../src/residence-seeded-layout.ts";
import type {TileGeometry,Geometry} from "../src/geometry-core.ts";
import {WORLD_SURFACE} from "../src/world-metal.ts";
import {buildResidenceShellMesh} from "../src/residence-shell-mesh.ts";
import {retainResidenceLeaf} from "../src/residence-detail-leaf.ts";
import {litSurfaceKind,SURFACE_KIND} from "../src/surface-detail.ts";
const seed="ADVISOR-0126-ALDERWICK";
const witnesses=[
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
 const floorTag=entry.floor.material==="plank"?WORLD_SURFACE.wood:WORLD_SURFACE.stone;
 const wallTag=entry.wallFinish==="timber"?WORLD_SURFACE.wood:WORLD_SURFACE.plaster;
 const wallRGB=entry.wallFinish==="timber"?[159,132,100]:[178,172,149];
 const ceilingRGB=entry.wallFinish==="timber"?[135,113,88]:[153,148,130];
 const flags=new Set(alpha(g)),tagAt=(i:number)=>g.colors[g.indices[i]*4+3];
 const materialFaces=(rgb:number[],tag:number)=>{let count=0;for(let i=0;i<g.indices.length;i+=3){const j=g.indices[i]*4;if(rgb.every((v,n)=>g.colors[j+n]===v)){
   for(let n=0;n<3;n++)assert.equal(tagAt(i+n),tag);count++;}}return count;};
 const walls=materialFaces(wallRGB,wallTag),ceilings=materialFaces(ceilingRGB,wallTag);assert(walls>0&&ceilings>0);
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
 const point=(x:number,z:number,y=0)=>project(p.placement.toWorld(x,z,y));
 const solid=props.map(({bounds:b})=>{const q=[point(b.x0,b.z0,b.y0),point(b.x0,b.z1,b.y1),point(b.x1,b.z0,b.y0),point(b.x1,b.z1,b.y1)];return {minX:Math.min(...q.map(p=>p.x)),maxX:Math.max(...q.map(p=>p.x)),minY:q[0].y,maxY:q[1].y,minZ:Math.min(...q.map(p=>p.z)),maxZ:Math.max(...q.map(p=>p.z))};});
 const walk=(start:InspectionPose,target:{x:number;z:number})=>{let pose=start;const gap=()=>Math.hypot(pose.feet.x-target.x,pose.feet.z-target.z);for(let i=0;i<290&&gap()>.09;i++){const {x,z}=pose.feet;pose=stepInspection({...pose,yaw:Math.atan2(target.x-x,z-target.z)},{forward:true,back:false,left:false,right:false},1/30,world);assert(pose.grounded);}return {pose,gap:gap()};};
 const at=(pose:InspectionPose,x:number,z:number)=>{const r=walk(pose,point(x,z));assert(r.gap<.09,JSON.stringify({style:rp.style,x,z,gap:r.gap}));return r.pose;};
 assert(walk(start,point(0,1.2)).gap>.7,"closed native exterior");
 opened=true;active=buildResidenceWalkContact(p.shell,p.floor.floorY,{project:point,local:(x,z)=>p.placement.fromWorld({...frame.renderToSource(x/M,z/M),y:p.floor.floorY})},key=>angles.get(key)??0,true,()=>solid);assert(active);
 let lobby=at(start,0,1.2);const hall=rp.style==="L"?rp.circulation!.at(-1)!:null,centre=hall?(hall[0]+hall[2])/2:0,lobbyEnd=rp.rooms[0].far;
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
