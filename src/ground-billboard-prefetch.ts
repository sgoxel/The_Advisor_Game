/** Presentation-only tile warming: the source terrain remains authoritative. */
import type {Tile} from "./world.ts";
import {wrapSourceX} from "./planet.ts";

export const BILLBOARD_WARM_LIMIT = 16;

export function billboardAdjacentTiles<T extends {tile:Tile;serial:number}>(
 visible:readonly T[], at:(level:number,x:number,z:number)=>T|undefined,
 focus:{x:number;z:number}, heading:{x:number;z:number},
):T[]{
 const visibleKeys=new Set(visible.map(v=>v.tile.key)),found=new Map<string,T>();
 for(const {tile} of visible){
  const n=2**tile.level;
  for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){
   if((!dx&&!dz)||tile.z+dz<0||tile.z+dz>=n)continue;
   const row=at(tile.level,(tile.x+dx+n)%n,tile.z+dz);
   if(row&&!visibleKeys.has(row.tile.key))found.set(row.tile.key,row);
  }
 }
 const score=({tile}:T)=>{
  const x=wrapSourceX(tile.minX+tile.size/2-focus.x),z=tile.minZ+tile.size/2-focus.z;
  return Math.hypot(x,z)-.65*(x*heading.x+z*heading.z);
 };
 return [...found.values()].sort((a,b)=>score(a)-score(b)||a.serial-b.serial).slice(0,BILLBOARD_WARM_LIMIT);
}

export function billboardNext<T extends {serial:number}>(
 visible:readonly T[],warm:readonly T[],has:(serial:number)=>boolean,mayWarm:()=>boolean,
):{tile:T;speculative:boolean}|undefined{
 const foreground=visible.find(t=>!has(t.serial));
 if(foreground)return {tile:foreground,speculative:false};
 const next=warm.find(t=>!has(t.serial));
 return next&&mayWarm()?{tile:next,speculative:true}:undefined;
}

/** Let a useful speculative receipt finish. On a hard pan, a now-irrelevant
 * background request cannot consume the only slot ahead of visible work. */
export function shouldDropSpeculativeBillboardJob(
 pending:{serial:number;speculative:boolean}|undefined,
 wanted:ReadonlySet<number>,
 foregroundMiss:boolean,
):boolean{
 return !!pending?.speculative&&!wanted.has(pending.serial)&&foregroundMiss;
}
