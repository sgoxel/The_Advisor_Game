/** Continuous local-time presentation inputs for the existing FPS sky draw. */
export function nearSkySeedPhase(seed:string):number{
 let hash=2166136261;
 for(let i=0;i<seed.length;i++)hash=Math.imul(hash^seed.charCodeAt(i),16777619);
 return (hash>>>0)/4294967296*(2*Math.PI);
}
export function nearSkyWeather(second:number,phase:number,daylight:number):readonly [number,number,number]{
 const angle=second*(2*Math.PI/86400)+phase;
 return [Math.cos(angle)*.58,Math.sin(angle)*.58,Math.max(0,Math.min(1,daylight))];
}
