/** Optional map-Hero CPU receipts only. The installed terrain and ordinary
 * worker remain authoritative; this cache never creates a tile or GPU batch. */
import {wrapSourceX} from "./planet.ts";
import type {Tile} from "./world.ts";
import type {BillboardGround} from "./ground-billboard-data.ts";
import type {GroundBillboardRequest,GroundBillboardReply,GroundBillboardResult} from "./ground-billboard-worker.ts";
export type BillboardInput=Readonly<{tile:Tile;serial:number;terrain:BillboardGround}>;
export const BILLBOARD_WARM_LIMIT=16;
const REQUEST_BYTES=512*1024,RESULT_ROOTS=720,ROOT_ESTIMATE=448,HEADER=64;
// Retain the input until the same worker replies; if the terrain is evicted
// meanwhile, conservatively count its original arrays as well as the clone.
const RESERVE=2*REQUEST_BYTES+RESULT_ROOTS*ROOT_ESTIMATE+HEADER;
export type BillboardWarmContext=Readonly<{
 neighbor(level:number,x:number,z:number):BillboardInput|undefined;
 current(tile:Tile):BillboardInput|undefined;
 live():boolean;
 spare():boolean;
 fits(extraBytes:number):boolean;
}>;
type WarmJob=GroundBillboardRequest&{speculative:true};
type BillboardOwner=Pick<BillboardInput,"tile"|"serial">;
type Receipt={input:BillboardOwner;result:GroundBillboardResult;bytes:number};
const idOf=(q:BillboardOwner)=>`${q.serial}/${q.tile.key}`;
const same=(a:BillboardOwner,b:BillboardOwner|undefined)=>!!b&&a.serial===b.serial&&a.tile.key===b.tile.key&&a.tile.level===b.tile.level&&a.tile.x===b.tile.x&&a.tile.z===b.tile.z&&a.tile.minX===b.tile.minX&&a.tile.minZ===b.tile.minZ&&a.tile.size===b.tile.size;
const fine=(q:BillboardInput)=>q.tile.level===17&&q.tile.size===2&&Number.isSafeInteger(q.serial)&&q.serial>0;
const sourceBytes=(q:BillboardInput)=>q.terrain.positions.byteLength+q.terrain.indices.byteLength+q.terrain.colors.byteLength;
const bytes=(r:GroundBillboardResult)=>HEADER+r.roots.length*ROOT_ESTIMATE;
function address(level:number,x:number,z:number){return `${level}/${x}/${z}`;}
function adjacent(visible:readonly BillboardInput[]){
 const ring=new Set<string>(),inside=new Set(visible.map(q=>address(q.tile.level,q.tile.x,q.tile.z)));
 for(const q of visible){if(!fine(q))continue;const {level,x,z}=q.tile,n=2**level;
  for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++)if(dx||dz){const Z=z+dz,X=(x+dx+n)%n;if(Z<0||Z>=n)continue;
   const a=address(level,X,Z);if(!inside.has(a))ring.add(a);
  }
 }return ring;
}
export function createBillboardWarmQueue(seed:string){
 const cache=new Map<string,Receipt>(),failed=new Map<string,BillboardOwner>();
 let context:BillboardWarmContext|undefined,visible:readonly BillboardInput[]=[],visibleIds=new Set<string>(),ring=new Set<string>();
 let focus:{x:number;z:number}|undefined,heading:{x:number;z:number}|undefined,epoch=0;
 let pending:{job:WarmJob;epoch:number;input:BillboardInput}|undefined;
 let hits=0,dispatched=0,dropped=0;
 function clear(){dropped+=cache.size;cache.clear();failed.clear();epoch++;}
 function near(q:BillboardOwner){return visibleIds.has(idOf(q))||ring.has(address(q.tile.level,q.tile.x,q.tile.z));}
 function current(q:BillboardOwner){return !!context&&context.live()&&same(q,context.current(q.tile));}
 function setDemand(next:BillboardWarmContext|undefined,views:readonly BillboardInput[],at:{x:number;z:number}){
  if(!next||!next.live()||!views.length||views.length>256||![at.x,at.z].every(Number.isFinite)){
   if(context||visible.length){clear();context=undefined;focus=undefined;heading=undefined;visible=[];visibleIds.clear();ring.clear();}return;
  }
  context=next;
  if(focus){const x=wrapSourceX(at.x-focus.x),z=at.z-focus.z,n=Math.hypot(x,z);if(n>.04){
   const h={x:x/n,z:z/n};if(heading&&h.x*heading.x+h.z*heading.z<0)clear();heading=h;focus={...at};
  }}else focus={...at};
  if(visible!==views){visible=views;visibleIds=new Set(views.map(idOf));ring=adjacent(visible);}
  for(const [id,q] of cache)if(!near(q.input)||!current(q.input)){cache.delete(id);dropped++;}
  for(const [id,q] of failed)if(!near(q)||!current(q))failed.delete(id);
  // A withdrawn serial must not be resurrected even if the exact key returns.
  if(pending&&pending.epoch===epoch&&(!near(pending.input)||!current(pending.input)))epoch++;
 }
 function next(id:number,blocked:(q:BillboardInput)=>boolean):WarmJob|undefined{
  if(!context||!context.live()||!focus||pending||cache.size>=BILLBOARD_WARM_LIMIT||!context.spare())return;
  if(!context.fits(RESERVE)){clear();return;}
  const candidates:BillboardInput[]=[];
  for(const a of ring){const [level,x,z]=a.split("/").map(Number),q=context.neighbor(level,x,z);
   if(!q||!fine(q)||q.tile.level!==level||q.tile.x!==x||q.tile.z!==z||!current(q)||sourceBytes(q)>REQUEST_BYTES||blocked(q)||cache.has(idOf(q))||failed.has(idOf(q)))continue;
   candidates.push(q);
  }
  const score=(q:BillboardInput)=>{const x=wrapSourceX(q.tile.minX+1-focus!.x),z=q.tile.minZ+1-focus!.z,n=Math.hypot(x,z);
   return [heading&&n>0?-(x*heading.x+z*heading.z)/n:0,n] as const;};
  candidates.sort((a,b)=>{const A=score(a),B=score(b);return A[0]-B[0]||A[1]-B[1]||a.serial-b.serial;});
  const input=candidates[0];if(!input)return;
  const job:WarmJob={id,serial:input.serial,tile:input.tile,terrain:input.terrain,speculative:true};pending={job,epoch,input};dispatched++;return job;
 }
 function accept(job:WarmJob,reply:GroundBillboardReply|undefined){
  const p=pending;if(!p||p.job!==job)return false;pending=undefined;
  if(!context||!context.live()||p.epoch!==epoch||!near(p.input)||!current(p.input)||!reply||reply.id!==job.id||reply.key!==job.tile.key||reply.serial!==job.serial||reply.seed!==seed){dropped++;return false;}
  const input={tile:p.input.tile,serial:p.input.serial};
  const r=reply.result;if(!r||r.roots.length>RESULT_ROOTS){failed.set(idOf(input),input);while(failed.size>BILLBOARD_WARM_LIMIT)failed.delete(failed.keys().next().value!);return false;}
  const charge=bytes(r);if(cache.size>=BILLBOARD_WARM_LIMIT||!context.fits(charge)){dropped++;return false;}
  cache.set(idOf(input),{input,result:r,bytes:charge});return true;
 }
 function promote(input:BillboardInput){
  const key=idOf(input),q=cache.get(key);if(!q||!visibleIds.has(key)||!current(input)||!same(q.input,input))return;
  cache.delete(key);hits++;return q.result;
 }
 return {setDemand,next,accept,promote,hasReady:()=>cache.size>0,clear,stop(){clear();pending=undefined;context=undefined;focus=undefined;heading=undefined;visible=[];visibleIds.clear();ring.clear();},
  bytes:()=>{let sum=pending?RESERVE:0;for(const r of cache.values())sum+=r.bytes;return sum;},
  evidence:()=>({cached:cache.size,dispatched,hits,dropped,pending:pending?.job.tile.key??null})};
}

/** One actual serial lease, always regular visible roots then forest, then
 * optional prepared-neighbor work. Later consumers are not even called. */
export function nextBillboardWork<T>(foreground:()=>T|undefined,forest:()=>T|undefined,warm:()=>T|undefined):T|undefined{
 return foreground()??forest()??warm();
}
