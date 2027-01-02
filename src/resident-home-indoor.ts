import {isHomeIndoorArrivalReceipt,isHomeIndoorCurrentOccupancyReceipt,type HomeIndoorArrivalReceipt,type HomeIndoorCurrentOccupancyReceipt,type Resident} from "./simulation.ts";
import {hasCurrentHomeSleepFact} from "./resident-home-current-policy.ts";
import type {ResidenceInteriorSource} from "./residence-interior-source.ts";
import type {ResidenceTileShellPacket} from "./residence-tile-shell.ts";
import type {DressingVolume} from "./residence-themed-dressing.ts";
import {buildResidenceWalkContact} from "./residence-walk-contact.ts";
import {inspectionCollision,type InspectionSolid} from "./inspection-contact.ts";
import {INSPECTION_BODY} from "./inspection-locomotion.ts";
import {residenceFootSupport} from "./residence-foot-support.ts";
import {PROP_PHYSICS_PROFILES} from "./prop-physics-profile.ts";
import {residenceActualPlane} from "./residence-room-light.ts";
import {LocalRenderFrame} from "./render-frame.ts";
import type {Tile} from "./world.ts";
import {wrapSourceX} from "./planet.ts";
import {GOOD_ROAD_WALK_SPEED_MPS} from "./travel.ts";
type Point=readonly [number,number];
type Room=Readonly<{id:string;rect:readonly [number,number,number,number];purpose?:string}>;
type Path=Readonly<{roomKey:string;points:readonly Point[];distanceM:number;residentCode:string;interiorId:string;arrivalTick:number;roomPurpose?:string;knownSleep:boolean}>;
const nativePaths=new WeakMap<object,{packet:ResidenceTileShellPacket;inventory:IndoorHomeInventory;rooms:readonly Room[]}>();
export type IndoorHomeInventory=Readonly<{complete:true;interiorId:string;tileKey:string;fixtures:readonly DressingVolume[]}>;
const same=(a:number,b:number)=>Math.abs(a-b)<=1e-6;
const finite=(...v:number[])=>v.every(Number.isFinite);
const length=(a:Point,b:Point)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
const radius=INSPECTION_BODY.radiusM;
const body=INSPECTION_BODY;
const boxes=(v:readonly DressingVolume[]):InspectionSolid[]=>v.map(q=>({minX:q.x0,maxX:q.x1,minY:q.y0,maxY:q.y1,minZ:q.z0,maxZ:q.z1}));
function validInventory(v:DressingVolume){return finite(v.x0,v.x1,v.y0,v.y1,v.z0,v.z1)&&v.x1>v.x0&&v.y1>v.y0&&v.z1>v.z0;}

/** Native ground-floor room/owner/entrance proof only: no stair or closed
 * interior-leaf bypass, no camera/guest access grant. The two callers maintain
 * independent timing/brand authority. Caller supplies current complete admitted
 * fixture inventory (including dynamic bodies). Never turn current sleep into arrival. */
function nativeHomePhysicalContext(seed:string,resident:Resident,source:ResidenceInteriorSource,packet:ResidenceTileShellPacket,tile:Pick<Tile,"key"|"minX"|"minZ"|"size">,inventory:IndoorHomeInventory){
 const timing=resident.homeIndoorTiming,shell=packet.shell,outer=shell.floors[0]?.panels[0];
 if(!timing||!finite(timing.dayStartTick)||!resident.grounded||!resident.indoors||
  resident.route!==resident.homeEntrance||resident.homeOwner!==resident.code||source.ownerId!==resident.code||
  !source.interiorId.startsWith(seed+"/")||!source.interiorId.endsWith("/"+resident.homeBuilding)||
  resident.homeEntrance!==resident.homeBuilding+"/ENTRANCE"||Math.abs(wrapSourceX(resident.x-source.entranceX))>1e-6||!same(resident.z,source.entranceZ)||
  tile.key!==packet.tileKey||tile.size!==2||!finite(tile.minX,tile.minZ)||
  packet.portalKey!==JSON.stringify([seed,source.interiorId,source.recipeVersion])||!packet.tileKey.startsWith(seed+"/PLANET/")||
  !source.closedLeafDetailRange||source.closedLeafDetailRange[1]-source.closedLeafDetailRange[0]!==30||
  inventory.complete!==true||inventory.interiorId!==source.interiorId||inventory.tileKey!==packet.tileKey||
  inventory.fixtures.length>48||inventory.fixtures.some(q=>!validInventory(q))||
  source.keepInteriorPilot||source.chateauInteriorPilot||source.watchhouseInteriorPilot||source.forgeInteriorPilot||source.farmsteadInteriorPilot||
  !outer||shell.floors[0].yM!==0||shell.opening.widthM<radius*2.85||shell.opening.heightM<body.heightM)return;
 const origin=packet.placement.toWorld(0,0,0);
 if(Math.abs(wrapSourceX(origin.x-source.entranceX))>1e-6||!same(origin.z,source.entranceZ)||!same(origin.y,packet.floor.floorY))return;
 const [l,n,r,f]=outer;
 if(!finite(...outer)||n!==0||r-l<2*radius||f<1.2||!shell.roomPlan||shell.roomPlan.rooms.length>12)return;
 const rooms:Room[]=shell.roomPlan.rooms.map(q=>({id:q.id,purpose:q.purpose,rect:[q.lateral?.[0]??l,q.near,q.lateral?.[1]??r,q.far]}));
 return {resident,timing,shell,rooms};
}
function nativeHomeContext(seed:string,receipt:HomeIndoorArrivalReceipt,source:ResidenceInteriorSource,packet:ResidenceTileShellPacket,tile:Pick<Tile,"key"|"minX"|"minZ"|"size">,inventory:IndoorHomeInventory){
 if(!isHomeIndoorArrivalReceipt(receipt))return;
 const timing=receipt.resident.homeIndoorTiming;
 if(!timing||timing.arrivedTick===undefined||!timing.entryActivity||!finite(timing.arrivedTick,timing.dayStartTick))return;
 const context=nativeHomePhysicalContext(seed,receipt.resident,source,packet,tile,inventory);
 return context?{...context,arrivalTick:timing.arrivedTick}:undefined;
}
function nativeHomeCollision(packet:ResidenceTileShellPacket,tile:Pick<Tile,"key"|"minX"|"minZ"|"size">,inventory:IndoorHomeInventory){
 const shell=packet.shell;
 // Include the exact retained native fixture boxes and stock physical props.
 // Duplicate conservative bounds are harmless; no object is moved or ignored.
 const extra:DressingVolume[]=[...inventory.fixtures,...(packet.retainedDressing??[]).map(q=>q.bounds),...(packet.millwellRetainedDressing??[]).map(q=>q.bounds)];
 for(const a of [packet.livedIn?.table,packet.livedIn?.stool])if(a)extra.push({x0:a[0],z0:a[1],x1:a[2],z1:a[3],y0:0,y1:a[4]});
 for(const prop of packet.physicsProps??[]){
  const [x,y,z]=prop.centreM,[w,h,d]=PROP_PHYSICS_PROFILES[prop.profile].sizeM,rad=Math.hypot(w,d)*.5;
  extra.push({x0:x-rad,x1:x+rad,z0:z-rad,z1:z+rad,y0:Math.max(0,y-h*.5),y1:y+h*.5});
 }
 if(extra.length>72||extra.some(q=>!validInventory(q)))return;
 const solids=boxes(extra),contact=buildResidenceWalkContact(shell,0,{project(x,z,y){return{x,z,y};},local(x,z){return{acrossM:x,inwardM:z};}},()=>0,false,()=>solids);
 if(!contact)return;
 const world=inspectionCollision({supports:(x,z)=>contact.ground(x,z,radius,.001)?.hit,solids:contact.solids});
 const point=(q:Point)=>({x:q[0],y:0,z:q[1]});
 const frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2);
 const support=(x:number,z:number)=>[-radius,0,radius].every(dx=>[-radius,0,radius].every(dz=>
  residenceFootSupport(shell,x+dx,z+dz,{minYM:0,maxYM:0})===0&&residenceActualPlane(packet,frame,x+dx,z+dz,0,true)));
 return {world,point,support};
}
export function nativeHomeIndoorPath(seed:string,receipt:HomeIndoorArrivalReceipt,source:ResidenceInteriorSource,packet:ResidenceTileShellPacket,tile:Pick<Tile,"key"|"minX"|"minZ"|"size">,inventory:IndoorHomeInventory):Path|undefined{
 const context=nativeHomeContext(seed,receipt,source,packet,tile,inventory);if(!context)return;
 const {resident,timing,shell,rooms,arrivalTick}=context;
 const knownSleep=[...rooms,...(shell.upperRoomPlan?.rooms??[])].some(q=>q.purpose==="sleeping");
 // A known bedroom behind a closed interior leaf or on an unsupported upper
 // floor must remain pending; do not place a sleeping person in a fictitious room.
 if(resident.activity==="sleep"&&knownSleep&&timing.entryActivity!=="sleep")return; // later bedroom transition is separate authority
 const choices=timing.entryActivity==="sleep"&&knownSleep?rooms.filter(q=>q.purpose==="sleeping"):
  rooms.filter(q=>q.purpose===undefined||q.purpose==="shared-living").sort((a,b)=>a.rect[1]-b.rect[1]||a.id.localeCompare(b.id));
 if(!choices.length)return;
 const collision=nativeHomeCollision(packet,tile,inventory);if(!collision)return;
 const {world,point,support}=collision;
 const valid=(a:Point,b:Point)=>{
  if(world.clear(point(a),point(b),body)!==true)return false;
  const count=Math.max(1,Math.ceil(length(a,b)/.1));
  if(count>120)return false;
  for(let i=0;i<=count;i++){const x=a[0]+(b[0]-a[0])*i/count,z=a[1]+(b[1]-a[1])*i/count;
   // Actual legal outside threshold plus exact door aperture; a foot
   // straddles both surfaces at entry. It isn't a drawable indoor room pose.
   if(z<radius+.02&&Math.abs(x)<.001&&z>=0)continue;
   if(!support(x,z))return false;
  }
  return true;
 };
 for(const room of choices){
  const [a,z,b,Z]=room.rect;if(!finite(a,z,b,Z)||!room.id.startsWith(source.interiorId+"/")||b-a<1||Z-z<1)continue;
  const margin=radius+.10,depth=Math.min(Z-margin,Math.max(z+margin,1.25));
  // Few deterministic candidate positions, prefer common central aisle.
  for(const x of [Math.min(b-margin,Math.max(a+margin,0)),(a+b)*.5]){
   if(x<a+margin||x>b-margin||depth<z+margin||depth>Z-margin)continue;
   const points:Point[]=[[0,0],[0,depth]];
   if(Math.abs(x)>.001)points.push([x,depth]);
   const distanceM=points.slice(1).reduce((sum,p,i)=>sum+length(points[i],p),0);
   if(distanceM<=.4||distanceM>12||!points.slice(1).every((p,i)=>valid(points[i],p)))continue;
   const path=Object.freeze({roomKey:room.id,points:Object.freeze(points.map(p=>Object.freeze(p))),distanceM,residentCode:resident.code,interiorId:source.interiorId,arrivalTick,roomPurpose:room.purpose,knownSleep});nativePaths.set(path,{packet,inventory,rooms});return path;
  }
 }
}

/** A settled sleeping-room anchor, not a reconstructed walk or historical
 * room-transition receipt. The completed exterior home arrival remains the
 * authority; the current authored sleeping room and full native fixture
 * inventory establish a deterministic supported stationary 2D position. */
export function nativeHomeSleepingPose(seed:string,receipt:HomeIndoorArrivalReceipt,source:ResidenceInteriorSource,packet:ResidenceTileShellPacket,tile:Pick<Tile,"key"|"minX"|"minZ"|"size">,inventory:IndoorHomeInventory,roomKey:string){
 const context=nativeHomeContext(seed,receipt,source,packet,tile,inventory);if(!context)return;
 const {resident,timing,rooms,shell}=context;
 if(shell.storeys!==1||resident.activity!=="sleep"||timing.arrivedTick===undefined||receipt.tick<timing.arrivedTick||
    timing.departureTick!==undefined&&receipt.tick>=timing.departureTick)return;
 return nativeSleepingRoomPoint(rooms,source,packet,tile,inventory,roomKey,"arrived");
}

/** New schedule-only receipt can prove a stationary 2D bedroom anchor, never
 * historical arrival, entering/departing motion or access into another room.
 * No runtime caller until actual native bedroom/absence acceptance. */
export function nativeHomeCurrentSleepingPose(seed:string,receipt:HomeIndoorCurrentOccupancyReceipt,source:ResidenceInteriorSource,packet:ResidenceTileShellPacket,tile:Pick<Tile,"key"|"minX"|"minZ"|"size">,inventory:IndoorHomeInventory,roomKey:string){
 if(!isHomeIndoorCurrentOccupancyReceipt(receipt)||!hasCurrentHomeSleepFact(receipt.resident,receipt.tick))return;
 const context=nativeHomePhysicalContext(seed,receipt.resident,source,packet,tile,inventory);
 if(!context||context.shell.storeys!==1)return;
 return nativeSleepingRoomPoint(context.rooms,source,packet,tile,inventory,roomKey,"scheduled");
}

function nativeSleepingRoomPoint<Phase extends "arrived"|"scheduled">(rooms:readonly Room[],source:ResidenceInteriorSource,packet:ResidenceTileShellPacket,tile:Pick<Tile,"key"|"minX"|"minZ"|"size">,inventory:IndoorHomeInventory,roomKey:string,phase:Phase){
 const room=rooms.filter(r=>r.purpose==="sleeping").sort((a,b)=>a.id.localeCompare(b.id))[0];
 if(!room||room.id!==roomKey||!room.id.startsWith(source.interiorId+"/"))return;
 const [l,n,r,f]=room.rect,margin=radius+.12;
 if(!finite(...room.rect)||r-l<2*margin||f-n<2*margin)return;
 const collision=nativeHomeCollision(packet,tile,inventory);if(!collision)return;
 const {world,point,support}=collision;
 // Bounded deterministic candidates independent of the camera. Never select
 // a spot intersecting a bed/prop/wall, unsupported floor, or another room.
 const fractions=[.5,.25,.75,.125,.875];
 for(const v of fractions)for(const u of fractions){
   const x=l+margin+(r-l-2*margin)*u,z=n+margin+(f-n-2*margin)*v,q:Point=[x,z];
   if(!support(x,z)||world.clear(point(q),point(q),body)!==true)continue;
   return Object.freeze({acrossM:x,inwardM:z,aboveFloorM:0,floor:0 as const,phase,roomKey:room.id,indoorFloorOwned:true});
 }
}

/** Evaluate one existing home receipt from Fantasy tick alone. Direction
 * reverses before the next normal departure; no change to street timings.
 * Until the whole body owns native indoor floor, no renderable room pose. */
export function residentHomeIndoorPose(path:Path,receipt:HomeIndoorArrivalReceipt,packet:ResidenceTileShellPacket,inventory:IndoorHomeInventory){
 const proof=nativePaths.get(path);
 // Any replaced native packet or current fixture snapshot requires a new
 // path proof; a receipt prepared for an older owner/collision roster is stale.
 if(!proof||proof.packet!==packet||proof.inventory!==inventory||!isHomeIndoorArrivalReceipt(receipt))return;
 const {resident,tick}=receipt;
 const timing=resident.homeIndoorTiming,arrived=timing?.arrivedTick,departure=timing?.departureTick;
 if(arrived===undefined||arrived!==path.arrivalTick||resident.code!==path.residentCode||!path.interiorId.endsWith("/"+resident.homeBuilding)||!finite(arrived,tick,path.distanceM)||tick<arrived||path.distanceM<=0||
    !resident.indoors||!resident.grounded||resident.route!==resident.homeEntrance||resident.activity==="sleep"&&path.knownSleep&&path.roomPurpose!=="sleeping"||
    departure!==undefined&&(!Number.isFinite(departure)||departure<=tick))return;
 const travel=path.distanceM/GOOD_ROAD_WALK_SPEED_MPS;
 const elapsed=tick-arrived,remaining=departure===undefined?Infinity:departure-tick;
 let d=Math.min(path.distanceM,elapsed*GOOD_ROAD_WALK_SPEED_MPS,remaining*GOOD_ROAD_WALK_SPEED_MPS);
 let phase:"entering"|"arrived"|"departing"=elapsed<travel?"entering":remaining<travel?"departing":"arrived";
 if(remaining<elapsed&&remaining<travel)phase="departing";
 let p=path.points[0];
 for(let i=1;i<path.points.length;i++){
  const a=path.points[i-1],b=path.points[i],len=length(a,b);
  if(d<=len){const f=len>0?d/len:0;p=[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f];break;}
  d-=len;p=b;
 }
 const indoorFloorOwned=p[1]>=radius+.02;
 const currentRoom=indoorFloorOwned?proof.rooms.find(q=>p[0]-radius>=q.rect[0]&&p[0]+radius<=q.rect[2]&&p[1]-radius>=q.rect[1]&&p[1]+radius<=q.rect[3]):undefined;
 return {acrossM:p[0],inwardM:p[1],aboveFloorM:0,floor:0,phase,roomKey:currentRoom?.id,indoorFloorOwned};
}
