/** Shared hard ceilings for one decorative worker request and its receipt. */
export const BILLBOARD_REQUEST_MAX_BYTES=512*1024;
export const BILLBOARD_ROOT_LIMIT=720;
export const BILLBOARD_ROOT_ESTIMATE_BYTES=448;
export const BILLBOARD_RESULT_HEADER_ESTIMATE_BYTES=64;
export const BILLBOARD_RESULT_MAX_ESTIMATE_BYTES=
  BILLBOARD_RESULT_HEADER_ESTIMATE_BYTES+BILLBOARD_ROOT_LIMIT*BILLBOARD_ROOT_ESTIMATE_BYTES;
// A cloned request and its result can coexist until the receipt is accepted.
export const BILLBOARD_WARM_RESERVE_BYTES=BILLBOARD_REQUEST_MAX_BYTES+BILLBOARD_RESULT_MAX_ESTIMATE_BYTES;

export function billboardWarmReservationFits(used:number,trimStart:number):boolean{
  return Number.isFinite(used)&&used>=0&&Number.isFinite(trimStart)&&
    used+BILLBOARD_WARM_RESERVE_BYTES<trimStart*.85;
}
