/** First visual pilot only. The house/mine/cave palettes and other stairs are unchanged. */
export function isMossVisualPilot(interiorId:string,stepped:boolean){
  return stepped&&interiorId==="ADVISOR-0126-ALDERWICK/WILDERNESS/830/31/2";
}
const clamp01=(t:number)=>Math.max(0,Math.min(1,t));
const smooth=(t:number)=>{const x=clamp01(t);return x*x*(3-2*x);};
const blend=(z:number)=>smooth((z-12)/5);

/** Continuous in local metres so independently streamed panels share edges.
 * Move only the ceiling toward the chamber by at most 18 cm. The same floor
 * and tread triangles are still emitted and portal/landing stays untouched. */
export function mossRoofRelief(x:number,z:number){
  const broad=.5+.5*Math.sin(x*.81+Math.sin(z*.43)*1.05);
  const narrow=.5+.5*Math.sin(z*.98+x*.64);
  return -.18*blend(z)*(.76*broad+.24*narrow);
}

/** A light, non-periodic-looking macro stratum and fine mineral variation;
 * local-space inputs keep the surface identical on a render-origin change. */
export function mossRockTone(x:number,y:number,z:number,floorDistance:number,kind:"floor"|"wall"|"roof"){
  const weight=smooth((z-6)/5);
  const band=Math.sin(y*2.3+x*.3+Math.sin(z*.48)*.85);
  const mineral=Math.sin(x*3.3-z*2.97+y*.82)*Math.sin(z*4.4+x*.43);
  const contact=kind==="wall"?(1-smooth((floorDistance+.2)/1.35))*6:0;
  return Math.round(weight*((kind==="roof"?10:8)*band+4*mineral-contact));
}
