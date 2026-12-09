import { sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { CANONICAL_METRES_PER_SOURCE_UNIT as M, wrapSourceX } from "./planet.ts";

import { HERO_HALF_HEIGHT } from "./handoff.ts";

export const CHIMNEY_SMOKE_LIMITS=Object.freeze({halfHeightM:HERO_HALF_HEIGHT*M,rangeM:22,chimneys:8,puffs:4});
export type ChimneyMouth=Readonly<{code:string;x:number;z:number;elevation:number}>;
type Residence=Readonly<{kind:string;code:string;x:number;y:number;z:number;urban?:boolean;
  widthM?:number;depthM?:number;yawRad?:number;house?:{wallHeightM:number}}>;
export function residentialChimney(widthM:number,depthM:number,yawRad:number,wallHeightM:number,urban:boolean){
  const a=widthM*.26,b=-depthM*.18,c=Math.cos(yawRad),s=Math.sin(yawRad);
  return {east:a*c+b*s,south:-a*s+b*c,bottomM:wallHeightM,heightM:urban?1.05:.78};
}
export function residentialChimneyMouth(feature:Residence,tileSize:number):ChimneyMouth|null {
  const {kind,code,x,y,z,widthM,depthM,yawRad=0,urban}=feature,wall=feature.house?.wallHeightM??2.8;
  if(kind!=="residence"||!code||!(tileSize>0&&tileSize<=8)||
    widthM===undefined||depthM===undefined||Math.min(widthM,depthM,wall)<=0||
    ![x,y,z,widthM,depthM,yawRad,wall].every(Number.isFinite))return null;
  const p=residentialChimney(widthM,depthM,yawRad,wall,Boolean(urban)),u=sourceUnitsPerMetreAt(z);
  return {code,x:wrapSourceX(x+p.east*u.x),z:z+p.south*u.z,elevation:y+p.bottomM+p.heightM};
}
function hash(v:string){
  let h=2166136261;
  for(let i=0;i<v.length;i++)h=Math.imul(h^v.charCodeAt(i),16777619);
  return h>>>0;
}
/** Camera selects which already-emitted vents to draw, not their motion. */
export function chimneyMouthsInView(mouths:readonly ChimneyMouth[],x:number,z:number,halfHeightM:number){
  if(![x,z,halfHeightM].every(Number.isFinite)||!(halfHeightM>0&&halfHeightM<=CHIMNEY_SMOKE_LIMITS.halfHeightM))return [];
  const cos=Math.max(.001,Math.cos(z*M/637100));
  const range=Math.min(CHIMNEY_SMOKE_LIMITS.rangeM,halfHeightM*2.6+3);
  const seen=new Set<string>();
  return mouths.flatMap(m=>{
    if(seen.has(m.code))return [];
    seen.add(m.code);
    const distance=Math.hypot(wrapSourceX(m.x-x)*cos,m.z-z)*M;
    return distance<=range?[{m,distance}]:[];
  }).sort((a,b)=>a.distance-b.distance||(a.m.code<b.m.code?-1:1))
    .slice(0,CHIMNEY_SMOKE_LIMITS.chimneys).map(x=>x.m);
}
/** Slow drift in metres, with each puff gradually appearing and dissolving. */
export function chimneyPuff(code:string,index:number,seconds:number){
  const h=hash(code),offset=(h%997)/997,raw=seconds/5.6+index/CHIMNEY_SMOKE_LIMITS.puffs+offset,
    t=raw-Math.floor(raw), sway=(.09+((h>>>6)%19)/100)*Math.sin(t*2.8+offset);
  return {east:.88*t*t+sway*t,south:-.31*t*t,height:.055+1.65*t,
    radius:.115+.43*t,opacity:.28*Math.min(1,t*7)*(1-t)**1.5};
}
