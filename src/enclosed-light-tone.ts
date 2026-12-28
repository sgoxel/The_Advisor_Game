/** Presentation only. Real native fixtures and existing underground depth authority
 * select the effect; no new source, light, texture, object or shadow pass. */
type RGB=readonly [number,number,number];
export const DEEP_ENCLOSED_AMBIENT:RGB=[.13,.14,.17];
/** Exit/entrance/outdoor use their original actual local clock values. */
export function enclosedAmbient(deep:boolean,ambient:RGB,exposure:number):RGB{
 return deep?DEEP_ENCLOSED_AMBIENT:[ambient[0]*exposure,ambient[1]*exposure,ambient[2]*exposure];
}
export const enclosedSunIntensity=(deep:boolean,value:number)=>deep?0:value;
export const ROOM_FIXTURE_DIRECT_GAIN=1.15, ROOM_FIXTURE_INNER_FRACTION=.72;
export const ROOM_BOUNCE_EDGE=.60,ROOM_BOUNCE_NEAR=.40;
/** The existing selected and enabled fixture is passed by the caller. Keep its
 * authored warm color, outer cone/range and world position unchanged. */
export function enclosedPendantTone(intensity:number,outerConeDeg:number){
 return {intensity:Math.min(3.2,Math.max(0,intensity)*ROOM_FIXTURE_DIRECT_GAIN),innerConeDeg:Math.max(0,outerConeDeg)*ROOM_FIXTURE_INNER_FRACTION};
}
/** Surface energy already certified from a real mount and an unblocked ray.
 * A slightly stronger high response preserves weak falloff, exact black and
 * the same occluder/range; fixture emission and source geometry are not touched. */
export function enclosedBakedSurfaceEnergy(energy:number){
 const e=Number.isFinite(energy)?Math.max(0,Math.min(1,energy)):0;
 return Math.min(1,e*(1+.25*e));
}
