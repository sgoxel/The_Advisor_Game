import type {OrchardBuilder} from "./orchard-art-metadata.ts";
import type {ThemedWorldProp,ThemedWorldSource} from "./themed-world-scene.ts";
export const HARBOR_ART={family:"harbor",kind:"fish-sorting-table",variant:0} as const;
export const HARBOR_NET_ART={family:"harbor",kind:"net-mending-stand",variant:0} as const;
export const HARBOR_NET_SIZE=[.94,1.12,.40] as const;
export const HARBOR_NET_TRIANGLES=144;
export const HARBOR_NET_GROUP="harbor/net-mending-stand/0";
export type HarborArtKey=typeof HARBOR_ART|typeof HARBOR_NET_ART;
export type HarborArtEmitter=(b:OrchardBuilder)=>void;
export const HARBOR_ART_SIZE=[1.35,.86,.53] as const;
export const HARBOR_ART_TRIANGLES=168;
export const HARBOR_ART_GROUP="harbor/fish-sorting-table/0";
export type HarborSlotKind="workbench"|"fish-drying-rack";
export type NativeHarborReceipt=Readonly<{id:string;owner:string;sourceId:string;serial:number;kind:HarborSlotKind;x:number;y:number;z:number;yaw:number}>;
export function harborReceiptId(owner:string,kind:HarborSlotKind){return JSON.stringify([owner,"harbor-foreshore-dressing-v1","shore-side/"+kind]);}
function nativeHarborSlot(source:Pick<ThemedWorldSource,"id"|"serial">,row:ThemedWorldProp,kind:HarborSlotKind){
 const r=row.harborReceipt;
 if(r&&r.kind===kind&&r.id===row.id&&r.id===harborReceiptId(r.owner,kind)&&
  /^[A-Za-z0-9-]+\/v5\/TRANSPORT\/HARBOR\/\d+$/.test(r.owner)&&source.id===r.sourceId&&source.id.startsWith("exterior/"+r.owner.split("/")[0]+"/PLANET/")&&
  Number.isSafeInteger(source.serial)&&source.serial>0&&source.serial===r.serial&&row.x===r.x&&row.y===r.y&&row.z===r.z&&row.yaw===r.yaw&&
  [row.x,row.y,row.z,row.yaw].every(Number.isFinite)&&!row.scale&&!row.heightScale&&!row.residenceLight&&row.art.family==="market"&&
  (kind==="workbench"?row.art.kind==="street-bench"&&row.art.variant===1:row.art.kind==="fish-drying-rack"&&row.art.variant===0))return source.serial;
}
export function harborArtSlot(source:Pick<ThemedWorldSource,"id"|"serial">,row:ThemedWorldProp){return nativeHarborSlot(source,row,"workbench");}
export function harborNetSlot(source:Pick<ThemedWorldSource,"id"|"serial">,row:ThemedWorldProp){return nativeHarborSlot(source,row,"fish-drying-rack");}
