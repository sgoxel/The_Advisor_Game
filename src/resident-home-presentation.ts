import {nativeHomeIndoorPath,residentHomeIndoorPose,type IndoorHomeInventory} from "./resident-home-indoor.ts";
import type {HomeIndoorArrivalReceipt} from "./simulation.ts";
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
const nativeVisuals=new WeakMap<object,{packet:ResidenceTileShellPacket;stamp:Stamp;tick:number}>();
export function homeResidentVisualCurrent(value:object,packet:ResidenceTileShellPacket,stamp:Stamp,tick:number){
 const proof=nativeVisuals.get(value);return !!proof&&proof.packet===packet&&matching(proof.stamp,stamp)&&proof.tick===tick;
}
const matching=(a:Stamp,b:Stamp)=>a.tileKey===b.tileKey&&a.serial===b.serial&&a.seed===b.seed&&a.interiorId===b.interiorId;
const valid=(b:DressingVolume)=>[b.x0,b.x1,b.y0,b.y1,b.z0,b.z1].every(Number.isFinite)&&b.x1>b.x0&&b.y1>b.y0&&b.z1>b.z0;
/** Single current ground-floor owner, conservative source fixture reservations
 * plus current dynamic bounds. Never reconstruct another house or admit a
 * partial/stale collision roster. No camera access, clock or body mutation. */
export function createHomeResidentPresentation(){
 let inventory:IndoorHomeInventory|undefined,previousStamp:Stamp|undefined,
     previousRows:readonly FixtureRow[]|undefined,dynamicKey="",path:ReturnType<typeof nativeHomeIndoorPath>,arrival:number|undefined,
     previousPacket:ResidenceTileShellPacket|undefined,sleeping:boolean|undefined,pendingDynamicKey:string|undefined;
 return {resolve(input:{stamp:Stamp;opened:Stamp;source:ResidenceInteriorSource;packet:ResidenceTileShellPacket;
    tile:Pick<Tile,"key"|"minX"|"minZ"|"size">;current:boolean;cameraOnly:boolean;bodyActor?:string;
    actorCode:string;tick:number;camera:Local;receipt:HomeIndoorArrivalReceipt|undefined;rows:readonly FixtureRow[]|undefined;
    dynamic:readonly DressingVolume[]|undefined;streetCodes:readonly string[];actorLimit:number}){
   const {stamp,opened,source,packet,tile,current,cameraOnly,bodyActor,actorCode,tick,camera,receipt,rows,dynamic,streetCodes,actorLimit}=input;
   const outer=packet.shell.floors[0]?.panels[0],entryRoom=homeResidentEntryRoom(packet);
   if(!current||!cameraOnly||!receipt||!Number.isFinite(tick)||receipt.tick!==tick||!rows||!dynamic||actorCode===bodyActor||actorCode!==source.ownerId||actorCode!==receipt.resident.code||
      streetCodes.includes(actorCode)||streetCodes.length>=actorLimit||!matching(stamp,opened)||stamp.interiorId!==source.interiorId||
      stamp.tileKey!==tile.key||stamp.tileKey!==packet.tileKey||!Number.isSafeInteger(stamp.serial)||stamp.serial<=0||
      packet.shell.storeys!==1||!outer||!entryRoom||![camera.acrossM,camera.inwardM,camera.aboveFloorM].every(Number.isFinite)||
      camera.inwardM<=.28||camera.inwardM>=outer[3]||camera.acrossM<=outer[0]||camera.acrossM>=outer[2]||Math.abs(camera.aboveFloorM)>.3||
      rows.length+dynamic.length>48||rows.some(r=>!matching(r.owner,stamp)||r.storey!==0||!valid(r.bounds))||
      new Set(rows.map(r=>r.id)).size!==rows.length||dynamic.some(q=>!valid(q)))return;
   const key=dynamic.map(q=>[q.x0,q.x1,q.y0,q.y1,q.z0,q.z1].join(",")).join("/");
   if(previousPacket===packet&&dynamicKey!==key&&pendingDynamicKey!==key){pendingDynamicKey=key;inventory=undefined;path=undefined;return;}
   pendingDynamicKey=undefined;
   if(!inventory||!previousStamp||!matching(stamp,previousStamp)||previousPacket!==packet||previousRows!==rows||dynamicKey!==key){
     previousStamp=stamp;previousPacket=packet;previousRows=rows;dynamicKey=key;
     inventory=Object.freeze({complete:true,interiorId:source.interiorId,tileKey:tile.key,
       fixtures:Object.freeze([...rows.map(r=>Object.freeze({...r.bounds})),...dynamic.map(q=>Object.freeze({...q}))])});
     path=undefined;arrival=undefined;
   }
   const currentArrival=receipt.resident.homeIndoorTiming?.arrivedTick;
   if(currentArrival!==arrival||sleeping!==(receipt.resident.activity==="sleep")){arrival=currentArrival;sleeping=receipt.resident.activity==="sleep";path=nativeHomeIndoorPath(stamp.seed,receipt,source,packet,tile,inventory);if(path&&(path.roomKey!==entryRoom.key||path.points.some(([x,z])=>x-.26<entryRoom.left||x+.26>entryRoom.right||z+.26>entryRoom.far)))path=undefined;}
   if(!path)return;
   const pose=residentHomeIndoorPose(path,receipt,packet,inventory);
   if(!pose?.indoorFloorOwned||!pose.roomKey||pose.floor!==0)return;
   const distance=Math.hypot(pose.acrossM-camera.acrossM,pose.inwardM-camera.inwardM);
   if(distance<.58||distance>12)return; // no overlapping camera body or distant actor admission
   const visual=Object.freeze({pose:Object.freeze(pose),resident:receipt.resident,world:Object.freeze(packet.placement.toWorld(pose.acrossM,pose.inwardM,pose.aboveFloorM))});
   nativeVisuals.set(visual,{packet,stamp:Object.freeze({...stamp}),tick});return visual;
 }};
}
