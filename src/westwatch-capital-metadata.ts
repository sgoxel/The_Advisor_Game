import type {ThemedWorldSource,ThemedWorldProp} from "./themed-world-scene.ts";
import type {OrchardBuilder} from "./orchard-art-metadata.ts";
export const WESTWATCH_OWNER="ADVISOR-0126-ALDERWICK/v4/CONT/0/COUNTRY/4/SITE/0";
export const WESTWATCH_TILE="ADVISOR-0126-ALDERWICK/PLANET/v5/F3/L21/3722/1693260/PATCH";
export const WESTWATCH_ID=JSON.stringify([WESTWATCH_OWNER,"poi-themed-dressing-v1","rim/landmark/4/face/0"]);
export const WESTWATCH_CAPITAL_GROUP="ruin-capital/westwatch/0";
export const WESTWATCH_CAPITAL_TRIANGLES=108;
export const WESTWATCH_CAPITAL_SIZE=[.5688,.2888,.40599999999999997] as const;
export const WESTWATCH_STOCK={x:-42470.49538248104,z:29490.61420896457,y:20.95400402349326,yaw:.07412258547265083,triangles:88,height:.29} as const;
export type WestwatchArtKey=Readonly<{family:"ruin-capital";kind:"westwatch";variant:0}>;
export type WestwatchEmitter=(b:OrchardBuilder)=>void;
export function westwatchSlot(source:Pick<ThemedWorldSource,"id"|"serial">,row:ThemedWorldProp){
 return source.id==="exterior/"+WESTWATCH_TILE&&Number.isSafeInteger(source.serial)&&source.serial>0&&row.id===WESTWATCH_ID&&
 row.art.family==="poi"&&row.art.kind==="fallen-capital"&&row.art.variant===1&&
 row.x===WESTWATCH_STOCK.x&&row.z===WESTWATCH_STOCK.z&&row.y===WESTWATCH_STOCK.y&&row.yaw===WESTWATCH_STOCK.yaw?source.serial:undefined;
}
export function westwatchReplacement(row:ThemedWorldProp):ThemedWorldProp{
 return {...row,art:{family:"ruin-capital",kind:"westwatch",variant:0},y:row.y+(WESTWATCH_CAPITAL_SIZE[1]-WESTWATCH_STOCK.height)/2};
}
