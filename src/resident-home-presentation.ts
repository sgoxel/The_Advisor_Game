import {nativeHomeIndoorPath,nativeHomeSleepingPose,residentHomeIndoorPose,type IndoorHomeInventory} from "./resident-home-indoor.ts";
import {isHomeIndoorArrivalReceipt,type HomeIndoorArrivalReceipt} from "./simulation.ts";
import type {ResidenceInteriorSource} from "./residence-interior-source.ts";
import type {ResidenceTileShellPacket} from "./residence-tile-shell.ts";
import type {DressingVolume} from "./residence-themed-dressing.ts";
import type {Tile} from "./world.ts";

type Stamp=Readonly<{tileKey:string;serial:number;seed:string;interiorId:string}>;
type Local=Readonly<{acrossM:number;inwardM:number;aboveFloorM:number}>;
type FixtureRow=Readonly<{id:string;owner:Stamp;storey:number;bounds:DressingVolume}>;
/** Only the entry-adjacent native room is part of this bounded visual slice.
 * Every possible body footprint after threshold is contained by this room. */
const entryRoomCache=new WeakMap<ResidenceTileShellPacket,{key:string;left:number;right:number;far:number}|null>();
export function homeResidentEntryRoom(packet:ResidenceTileShellPacket){
 if(entryRoomCache.has(packet))return entryRoomCache.get(packet)??undefined;
 entryRoomCache.set(packet,null);
 const outer=packet.shell.floors[0]?.panels[0],room=packet.shell.roomPlan?.rooms.filter(r=>r.near===0&&
   (r.purpose===undefined||r.purpose==="shared-living")).sort((a,b)=>a.id.localeCompare(b.id))[0];
 if(!outer||!room||packet.shell.storeys!==1)return;
 const l=room.lateral?.[0]??outer[0],r=room.lateral?.[1]??outer[2];
 if(l>-.36||r<.36||room.far<1.61)return;
 const result={key:room.id,left:l,right:r,far:room.far};entryRoomCache.set(packet,result);return result;
}
const sleepingRoomCache=new WeakMap<ResidenceTileShellPacket,{key:string;left:number;right:number;near:number;far:number}|null>();
function homeResidentSleepingRoom(packet:ResidenceTileShellPacket){
 if(sleepingRoomCache.has(packet))return sleepingRoomCache.get(packet)??undefined;
 sleepingRoomCache.set(packet,null);
 const outer=packet.shell.floors[0]?.panels[0],room=packet.shell.roomPlan?.rooms.filter(r=>r.purpose==="sleeping").sort((a,b)=>a.id.localeCompare(b.id))[0];
 if(!outer||!room||packet.shell.storeys!==1)return;
 const result={key:room.id,left:room.lateral?.[0]??outer[0],right:room.lateral?.[1]??outer[2],near:room.near,far:room.far};sleepingRoomCache.set(packet,result);return result;
}
/** Only the physically occupied native room is eligible for this display.
 * Camera location never establishes the resident's canonical room or anchor. */
export function homeResidentCameraRoom(packet:ResidenceTileShellPacket,camera:Local){
 const bedroom=homeResidentSleepingRoom(packet);
 if(bedroom&&camera.acrossM>bedroom.left&&camera.acrossM<bedroom.right&&camera.inwardM>bedroom.near&&camera.inwardM<bedroom.far)return bedroom;
 const entry=homeResidentEntryRoom(packet);
 if(entry&&camera.acrossM>entry.left&&camera.acrossM<entry.right&&camera.inwardM>0&&camera.inwardM<entry.far)return {...entry,near:0};
}
const matching=(a:Stamp,b:Stamp)=>a.tileKey===b.tileKey&&a.serial===b.serial&&a.seed===b.seed&&a.interiorId===b.interiorId;
const valid=(b:DressingVolume)=>[b.x0,b.x1,b.y0,b.y1,b.z0,b.z1].every(Number.isFinite)&&b.x1>b.x0&&b.y1>b.y0&&b.z1>b.z0;
/** Single current ground-floor owner, conservative source fixture reservations
 * plus current dynamic bounds. Never reconstruct another house or admit a
 * partial/stale collision roster. No camera access, clock or body mutation. */
export function createHomeResidentPresentation(){
 let inventory:IndoorHomeInventory|undefined,previousStamp:Stamp|undefined,
     previousRows:readonly FixtureRow[]|undefined,dynamicKey="",path:ReturnType<typeof nativeHomeIndoorPath>,arrival:number|undefined,
     previousPacket:ResidenceTileShellPacket|undefined,sleeping:boolean|undefined,pendingDynamicKey:string|undefined,previousRoomKey:string|undefined,
     sleepingPose:ReturnType<typeof nativeHomeSleepingPose>;
 return {resolve(input:{stamp:Stamp;opened:Stamp;source:ResidenceInteriorSource;packet:ResidenceTileShellPacket;
    tile:Pick<Tile,"key"|"minX"|"minZ"|"size">;current:boolean;cameraOnly:boolean;bodyActor?:string;
    actorCode:string;tick:number;camera:Local;roomKey?:string;receipt:HomeIndoorArrivalReceipt|undefined;rows:readonly FixtureRow[]|undefined;
    dynamic:readonly DressingVolume[]|undefined;streetCodes:readonly string[];actorLimit:number}){
   const {stamp,opened,source,packet,tile,current,cameraOnly,bodyActor,actorCode,tick,camera,receipt,rows,dynamic,streetCodes,actorLimit}=input;
   const outer=packet.shell.floors[0]?.panels[0],entryRoom=homeResidentEntryRoom(packet),bedroom=homeResidentSleepingRoom(packet),
     room=input.roomKey===undefined?(entryRoom?{...entryRoom,near:0}:undefined):homeResidentCameraRoom(packet,camera),
     inBedroom=room?.key===bedroom?.key&&bedroom!==undefined;
   if(!current||!cameraOnly||!receipt||!isHomeIndoorArrivalReceipt(receipt)||!Number.isFinite(tick)||receipt.tick!==tick||!rows||!dynamic||actorCode===bodyActor||actorCode!==source.ownerId||actorCode!==receipt.resident.code||
      streetCodes.includes(actorCode)||streetCodes.length>=actorLimit||!matching(stamp,opened)||stamp.interiorId!==source.interiorId||
      stamp.tileKey!==tile.key||stamp.tileKey!==packet.tileKey||!Number.isSafeInteger(stamp.serial)||stamp.serial<=0||
      packet.shell.storeys!==1||!outer||!room||input.roomKey!==undefined&&input.roomKey!==room.key||inBedroom&&receipt.resident.activity!=="sleep"||![camera.acrossM,camera.inwardM,camera.aboveFloorM].every(Number.isFinite)||
      camera.inwardM<=.28||camera.inwardM>=outer[3]||camera.acrossM<=outer[0]||camera.acrossM>=outer[2]||Math.abs(camera.aboveFloorM)>.3||
      rows.length+dynamic.length>48||rows.some(r=>!matching(r.owner,stamp)||r.storey!==0||!valid(r.bounds))||
      new Set(rows.map(r=>r.id)).size!==rows.length||dynamic.some(q=>!valid(q)))return;
   const key=dynamic.map(q=>[q.x0,q.x1,q.y0,q.y1,q.z0,q.z1].join(",")).join("/");
   if(previousPacket===packet&&dynamicKey!==key&&pendingDynamicKey!==key){pendingDynamicKey=key;inventory=undefined;path=undefined;sleepingPose=undefined;return;}
   pendingDynamicKey=undefined;
   if(!inventory||!previousStamp||!matching(stamp,previousStamp)||previousPacket!==packet||previousRows!==rows||dynamicKey!==key||previousRoomKey!==room.key){
     previousStamp=stamp;previousPacket=packet;previousRows=rows;dynamicKey=key;previousRoomKey=room.key;
     inventory=Object.freeze({complete:true,interiorId:source.interiorId,tileKey:tile.key,
       fixtures:Object.freeze([...rows.map(r=>Object.freeze({...r.bounds})),...dynamic.map(q=>Object.freeze({...q}))])});
     path=undefined;sleepingPose=undefined;arrival=undefined;
   }
   const currentArrival=receipt.resident.homeIndoorTiming?.arrivedTick;
   if(currentArrival!==arrival||sleeping!==(receipt.resident.activity==="sleep")){
     arrival=currentArrival;sleeping=receipt.resident.activity==="sleep";
     if(inBedroom) sleepingPose=nativeHomeSleepingPose(stamp.seed,receipt,source,packet,tile,inventory,room.key);
     else {path=nativeHomeIndoorPath(stamp.seed,receipt,source,packet,tile,inventory);
       if(path&&(path.roomKey!==room.key||path.points.some(([x,z])=>x-.26<room.left||x+.26>room.right||z+.26>room.far)))path=undefined;}
   }
   // The stationary bedroom anchor remains valid only during authoritative
   // sleep and before departure. No historical walking is inferred from it.
   const pose=inBedroom?(receipt.resident.activity==="sleep"&&receipt.resident.indoors&&receipt.resident.grounded&&receipt.resident.route===receipt.resident.homeEntrance&&currentArrival!==undefined&&currentArrival<=tick&&
      (receipt.resident.homeIndoorTiming?.departureTick===undefined||tick<receipt.resident.homeIndoorTiming.departureTick)?sleepingPose:undefined):
      path?residentHomeIndoorPose(path,receipt,packet,inventory):undefined;
   if(!pose?.indoorFloorOwned||!pose.roomKey||pose.floor!==0)return;
   const distance=Math.hypot(pose.acrossM-camera.acrossM,pose.inwardM-camera.inwardM);
   if(distance<.58||distance>12)return; // no overlapping camera body or distant actor admission
   return {pose,resident:receipt.resident,world:packet.placement.toWorld(pose.acrossM,pose.inwardM,pose.aboveFloorM)};
 }};
}
