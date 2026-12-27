import type {ResidenceDressingRuntimeReceipt as Row,ResidenceDressingRuntimeOwner as Stamp} from "./residence-dressing-runtime.ts";
import type {GenericHomeAccess} from "./residence-dressing-generic.ts";
import type {ResidenceInteriorSource} from "./residence-interior-source.ts";
import type {ResidentFoundation} from "./simulation.ts";
import type {buildResidenceTileShell} from "./residence-tile-shell.ts";
import {residenceFootSupport} from "./residence-foot-support.ts";
import {retainedFixtureClearOfDoorSweep} from "./residence-layout-admission.ts";
import type {ThemedWorldProp,ThemedWorldSource} from "./themed-world-scene.ts";
export const WORKSHOP_SIZE=[.377,.145,.290] as const;
export const WORKSHOP_ART={family:"leatherworker-workshop",kind:"last-tray",variant:0} as const;
export type WorkshopArtKey=typeof WORKSHOP_ART;
export const WORKSHOP_GROUP="leatherworker-workshop/last-tray/0",WORKSHOP_TRIANGLES=168;
export const WORKSHOP_TEXTURE_BYTES=174760,WORKSHOP_MESH_BYTES=WORKSHOP_TRIANGLES*3*52;
export type WorkshopReceipt=Readonly<{id:string;owner:Stamp;roomKey:string;centerY:number;bounds:Row["bounds"]}>;
const same=(a:Stamp,b:Stamp)=>a.tileKey===b.tileKey&&a.serial===b.serial&&a.seed===b.seed&&a.interiorId===b.interiorId;
const eq=(a:number,b:number)=>Number.isFinite(a)&&Math.abs(a-b)<.0001;
/** Presentation-only subset of the retained real stock fixture. No layout,
 * physics, authorization, or inventory changes; existing reserve stays intact. */
export function workshopReplacement(packet:NonNullable<ReturnType<typeof buildResidenceTileShell>>,source:ResidenceInteriorSource,row:Row,installed:Stamp,opened:Stamp,access:GenericHomeAccess|undefined,identity:ResidentFoundation|undefined):WorkshopReceipt|undefined{
 if(!identity||identity.role!=="artisan"||identity.character!=="leatherworker_male"||
  identity.code!==source.ownerId||identity.homeOwner!==identity.code||!identity.homeBuilding||
  identity.workplace!==identity.homeBuilding+"/WORKSHOP"||
  !source.interiorId.endsWith("/"+identity.homeBuilding)||!access||access.actor!==identity.code||access.home!==identity.homeBuilding||access.portal!==identity.homeBuilding+"/ENTRANCE"||
  !same(row.owner,installed)||!same(installed,opened)||installed.interiorId!==source.interiorId||
  !Number.isSafeInteger(installed.serial)||installed.serial<=0||packet.tileKey!==installed.tileKey||
  packet.portalKey!==JSON.stringify([installed.seed,installed.interiorId,"residence-entry-1"])||
  row.storey!==0||row.recipe.key!=="hearth-tool-basket"||row.recipe.anchor!=="ground-center"||
  !row.recipe.sizeM.every((v,i)=>eq(v,[.62,.67,.36][i]))||!row.slotKey.startsWith("room-set/hearth-tool-basket/")||row.supportKey!=="floor/0/panel/0"||
  row.id!==JSON.stringify(["home-dressing-v1",installed.seed,source.interiorId,row.roomKey,0,row.slotKey])||
  !packet.shell.roomPlan?.rooms.some(r=>r.id===row.roomKey&&r.purpose==="tool-storage"))return;
 const [x,y,z]=row.centerM,old=row.bounds,angle=row.yawRad,quarter=Math.round(angle/(Math.PI/2));
 if(!eq(angle,quarter*Math.PI/2)||!eq(y,.335)||!eq(old.y0,0)||!eq(old.y1,.67))return;
 const [w,h,d]=WORKSHOP_SIZE,dx=(quarter%2?d:w)/2,dz=(quarter%2?w:d)/2;
 const bounds={x0:x-dx,x1:x+dx,z0:z-dz,z1:z+dz,y0:0,y1:h};
 if(![x,y,z,row.worldCenter.y,row.sceneCenterM[1]].every(Number.isFinite)||
  bounds.x0<old.x0||bounds.x1>old.x1||bounds.z0<old.z0||bounds.z1>old.z1)return;
 const lift=row.sceneCenterM[1]-y;
 if(lift<-.0001||lift>.0401)return;
 const panel=packet.shell.floors.find(f=>f.level===0)?.panels[0];
 if(!panel||bounds.x0<panel[0]||bounds.z0<panel[1]||bounds.x1>panel[2]||bounds.z1>panel[3])return;
 for(const px of [bounds.x0,bounds.x1])for(const pz of [bounds.z0,bounds.z1]){
  if(residenceFootSupport(packet.shell,px,pz,{minYM:-.001,maxYM:.001})!==0)return;
 }
 if(!packet.shell.roomPlan.partitions.every(p=>retainedFixtureClearOfDoorSweep(p,bounds,0)))return;
 return {id:row.id,owner:installed,roomKey:row.roomKey,centerY:row.worldCenter.y+(h-.67)/2,bounds};
}
export type WorkshopSlot=Readonly<{receipt:WorkshopReceipt;nearRoom:boolean}>;
export function workshopSlot(source:Pick<ThemedWorldSource,"id"|"serial"|"residenceLightRoom">,row:ThemedWorldProp):WorkshopSlot|undefined{
 const r=row.workshopReplacement;
 if(!r||r.id!==row.id||source.id!=="residence/"+r.owner.interiorId||source.serial!==r.owner.serial||
  row.art.family!=="residence"||row.art.kind!=="hearth-tool-basket"||!eq(row.y+(.145-.67)/2,r.centerY))return;
 return {receipt:r,nearRoom:source.residenceLightRoom===r.roomKey};
}
