// Clear interior and facade must agree on the same structural masonry depth.
export const RESIDENCE_OUTER_THICKNESS_M = .30;

/** Exact small authored single-room envelope. The old .72m opening was below
 * the .75m admission gate and narrower than a diagonally projected standing
 * collision prism (2*.26*sqrt(2)=.735m) before the open hinged leaf. Provide
 * .95m of real reveal, matching the actual facade and contact receipt. */
type HouseProfile=Readonly<{houseType?:string;roomCount?:number;storeys?:number;wallHeightM?:number}>;
export function isNativeSingleRoomShack(widthM:number,depthM:number,house:HouseProfile|undefined){
 return widthM===2.4&&depthM===3.4&&house?.houseType==="shack"&&house.roomCount===1&&house.storeys===1&&house.wallHeightM===2.4;
}
export function residenceEntranceWidthM(widthM:number,depthM:number,house:HouseProfile|undefined){
 return isNativeSingleRoomShack(widthM,depthM,house) ? .95 : Math.min(1.35,widthM*.3);
}
