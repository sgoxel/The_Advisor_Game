// One game-day turn of the fixed celestial map. The prime sidereal reference
// is a game convention, not today's real Earth sky calendar.
const TAU=2*Math.PI;
const smooth=(t:number)=>t*t*(3-2*t);
export function nightStarVisibility(daylight:number){
  return 1-smooth(Math.max(0,Math.min(1,daylight/.18)));
}
export function nightStarAngle(localSecond:number){
  return (((localSecond%86400)+86400)%86400)/86400*TAU;
}
export function nightStarUv(east:number,up:number,south:number,latitude:number,localSecond:number){
  const north=-south,s=Math.sin(latitude),c=Math.cos(latitude);
  const dec=Math.asin(Math.max(-1,Math.min(1,up*s+north*c)));
  const hourAngle=Math.atan2(-east,up*c-north*s);
  const raw=.5-(nightStarAngle(localSecond)-hourAngle)/TAU;
  return [raw-Math.floor(raw),.5-dec/Math.PI] as const;
}
