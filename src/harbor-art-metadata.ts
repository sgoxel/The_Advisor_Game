import type {OrchardBuilder} from "./orchard-art-metadata.ts";
import type {ThemedWorldProp,ThemedWorldSource} from "./themed-world-scene.ts";
export const HARBOR_SHORE_SEED="ADVISOR-0126-ALDERWICK";
export const HARBOR_SHORE_OWNER=HARBOR_SHORE_SEED+"/v5/TRANSPORT/HARBOR/0";
export const HARBOR_SHORE_TILE=HARBOR_SHORE_SEED+"/PLANET/v5/F3/L21/1521/981048/PATCH";
export const HARBOR_SHORE_ID=JSON.stringify([HARBOR_SHORE_OWNER,"harbor-foreshore-dressing-v1","shore-side/workbench"]);
export const HARBOR_SHORE_SLOT={x:-68223.83551704999,z:32754.534395442053,yaw:-2.8420321899603405} as const;
export const HARBOR_ART={family:"harbor",kind:"fish-sorting-table",variant:0} as const;
export type HarborArtKey=typeof HARBOR_ART;
export type HarborArtEmitter=(b:OrchardBuilder)=>void;
export const HARBOR_ART_SIZE=[1.35,.86,.53] as const;
export const HARBOR_ART_TRIANGLES=168;
export const HARBOR_ART_GROUP="harbor/fish-sorting-table/0";
export function harborArtSlot(source:Pick<ThemedWorldSource,"id"|"serial">,row:ThemedWorldProp){
 return source.id==="exterior/"+HARBOR_SHORE_TILE&&Number.isSafeInteger(source.serial)&&source.serial>0&&row.harborOriginal===true&&row.id===HARBOR_SHORE_ID&&
 row.art.family==="market"&&row.art.kind==="street-bench"&&row.art.variant===1&&row.x===HARBOR_SHORE_SLOT.x&&row.z===HARBOR_SHORE_SLOT.z&&row.yaw===HARBOR_SHORE_SLOT.yaw&&Number.isFinite(row.y)?source.serial:undefined;
}
