import {homeResidentEntryRoom,homeResidentVisualCurrent,type createHomeResidentPresentation} from "./resident-home-presentation.ts";
import type {ResidenceTileShellPacket} from "./residence-tile-shell.ts";
import type {InspectionPoint} from "./inspection-locomotion.ts";
type Visual=NonNullable<ReturnType<ReturnType<typeof createHomeResidentPresentation>["resolve"]>>;
type Stamp=Readonly<{tileKey:string;serial:number;seed:string;interiorId:string}>;
type Local=Readonly<{acrossM:number;inwardM:number;aboveFloorM:number}>;
export type HomeResidentDialogueProof=Readonly<{code:string;tick:number;stamp:Stamp;roomKey:string}>;
const proofs=new WeakSet<object>(),finite=(p:InspectionPoint)=>[p.x,p.y,p.z].every(Number.isFinite);
export function isHomeResidentDialogueProof(value:unknown,code:string,tick?:number):value is HomeResidentDialogueProof{
 if(!value||typeof value!=="object"||!proofs.has(value))return false;
 const p=value as HomeResidentDialogueProof;
 return p.code===code&&(tick===undefined||p.tick===tick);
}
/** Existing native room owns both feet. The caller still checks actual drawn
 * mesh, camera-facing pixel, opaque-world depth and current GPU ID on action.
 * Source coordinates of an indoor simulation resident remain at its doorway;
 * the authoritative indoor visual path is the only valid foot anchor. */
export function proveHomeResidentDialogue(q:{visual:Visual;packet:ResidenceTileShellPacket;stamp:Stamp;tick:number;
 cameraLocal:Local;camera:InspectionPoint;rendered:InspectionPoint;authority:InspectionPoint;grounded:boolean;drawable:boolean;
 clear:()=>boolean}):HomeResidentDialogueProof|undefined{
 const {visual,packet,stamp,tick,cameraLocal,camera,rendered,authority}=q,r=visual.resident,room=homeResidentEntryRoom(packet);
 if(!homeResidentVisualCurrent(visual,packet,stamp,tick)||!room||visual.pose.roomKey!==room.key||visual.pose.floor!==0||
   !visual.pose.indoorFloorOwned||!r.indoors||!r.grounded||r.activity==="sleep"||!q.grounded||!q.drawable||
   ![cameraLocal.acrossM,cameraLocal.inwardM,cameraLocal.aboveFloorM].every(Number.isFinite)||
   cameraLocal.acrossM-.26<room.left||cameraLocal.acrossM+.26>room.right||cameraLocal.inwardM<=.28||
   cameraLocal.inwardM+.26>room.far||Math.abs(cameraLocal.aboveFloorM)>.3||
   ![camera,rendered,authority].every(finite)||
   Math.hypot(rendered.x-authority.x,rendered.y-authority.y,rendered.z-authority.z)>.10||
   Math.abs(camera.y-authority.y)>1.25||Math.hypot(camera.x-authority.x,camera.y-authority.y,camera.z-authority.z)>5)return;
 try{if(q.clear()!==true)return;}catch{return;}
 const proof=Object.freeze({code:r.code,tick,stamp:Object.freeze({...stamp}),roomKey:room.key});proofs.add(proof);return proof;
}
