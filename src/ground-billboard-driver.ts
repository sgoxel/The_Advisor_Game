/** Bounded and non-blocking decorative preparation. The physical world
 * pipeline never awaits this render-only data. */
import type * as pc from "playcanvas";
import {workerNameForSeed,WORLD_SEED} from "./config.ts";
import type {Tile} from "./world.ts";
import type {LocalRenderFrame} from "./render-frame.ts";
import {createGroundBillboards} from "./ground-billboard-scene.ts";
import type {BillboardGround} from "./ground-billboard-data.ts";
import type {GroundBillboardReply,GroundBillboardRequest,GroundBillboardResult} from "./ground-billboard-worker.ts";
import {billboardNext,BILLBOARD_WARM_LIMIT,shouldDropSpeculativeBillboardJob} from "./ground-billboard-prefetch.ts";
import {BILLBOARD_RESULT_HEADER_ESTIMATE_BYTES,BILLBOARD_ROOT_ESTIMATE_BYTES} from "./ground-billboard-worker-budget.ts";
export type BillboardInput=Readonly<{tile:Tile;serial:number;terrain:BillboardGround}>;
export function createGroundBillboardDriver(app:pc.AppBase,parent:pc.Entity,frame:LocalRenderFrame){
 const scene=createGroundBillboards(app,parent,frame);
 let worker:Worker|undefined,pending:GroundBillboardRequest|undefined,fault=false,seq=0;
 let pendingSpeculative=false,warmCancelled=0;
 const drawn=new Map<number,GroundBillboardResult>(),failed=new Set<number>();
 let desired:readonly BillboardInput[]=[],warm:readonly BillboardInput[]=[];
 let foregroundSerials=new Set<number>(),wantedSerials=new Set<number>(),warmDispatched=0,promoted=0;
 let priorDesired:readonly BillboardInput[]|undefined,priorWarm:readonly BillboardInput[]|undefined;
 const nothing:readonly BillboardInput[]=[];
 const resultBytes=(r:GroundBillboardResult)=>BILLBOARD_RESULT_HEADER_ESTIMATE_BYTES+r.roots.length*BILLBOARD_ROOT_ESTIMATE_BYTES;
 let bytes=0,requestBytes=0;
 const drop=(serial:number)=>{const old=drawn.get(serial);if(old){bytes-=resultBytes(old);drawn.delete(serial);}};
 function endWorker(){
   const previous=worker;worker=undefined;pending=undefined;pendingSpeculative=false;requestBytes=0;
   previous?.terminate();
 }
 function start(){
   if(worker||fault)return;
   const current=new Worker(new URL("./ground-billboard-worker.ts",import.meta.url),{type:"module",name:workerNameForSeed(WORLD_SEED)});
   worker=current;
   current.onmessage=({data:r}:MessageEvent<GroundBillboardReply>)=>{
     if(worker!==current||!pending||r.id!==pending.id||r.serial!==pending.serial||r.key!==pending.tile.key||r.seed!==WORLD_SEED)return;
     const q=pending;pending=undefined;pendingSpeculative=false;requestBytes=0;
     if(wantedSerials.has(q.serial)){
       if(r.result){drawn.set(r.serial,r.result);bytes+=resultBytes(r.result);}
       else failed.add(r.serial);
     }
   };
   current.onerror=()=>{if(worker===current){endWorker();fault=true;}};
 }
 app.once("destroy",()=>{endWorker();drawn.clear();failed.clear();bytes=0;});
 return {
   update(visible:boolean,tiles:readonly BillboardInput[],camera:pc.Entity,now:number,light:ArrayLike<number>,focus:{x:number;z:number},
     neighbours:readonly BillboardInput[],mayWarm:()=>boolean){
     desired=visible?tiles:nothing;
     warm=visible?neighbours:nothing;
     if(priorDesired!==desired||priorWarm!==warm){
       const incoming=new Set(desired.map(d=>d.serial));
       for(const serial of incoming)if(!foregroundSerials.has(serial)&&drawn.has(serial))promoted++;
       foregroundSerials=incoming;
       wantedSerials=new Set([...incoming,...warm.slice(0,BILLBOARD_WARM_LIMIT).map(d=>d.serial)]);
       for(const serial of drawn.keys())if(!wantedSerials.has(serial))drop(serial);
       for(const serial of failed.keys())if(!wantedSerials.has(serial))failed.delete(serial);
       if(shouldDropSpeculativeBillboardJob(pending&&{serial:pending.serial,speculative:pendingSpeculative},
         wantedSerials,desired.some(t=>!drawn.has(t.serial)&&!failed.has(t.serial)))){
         warmCancelled++;endWorker();
       }
       priorDesired=desired;priorWarm=warm;
     }
     if(visible&&desired.length&&!pending&&!fault){
       const next=billboardNext(desired,warm,s=>drawn.has(s)||failed.has(s),mayWarm);
       if(next){
        start();
        const q=next.tile;
        pendingSpeculative=next.speculative;
        if(next.speculative)warmDispatched++;
        requestBytes=q.terrain.positions.byteLength+q.terrain.indices.byteLength+q.terrain.colors.byteLength;
        pending={id:++seq,serial:q.serial,tile:q.tile,terrain:q.terrain};
        worker?.postMessage(pending);
       }
     }
     scene.update(desired.flatMap(d=>{
      const roots=drawn.get(d.serial);
      return roots?[{serial:d.serial,rootSprites:roots}]:[];
     }),camera,now,light,visible,focus);
   },
   get retainedBytes(){return bytes+requestBytes;},
   evidence(){
    const ready=desired.filter(t=>drawn.has(t.serial)).length;
    return {...scene.evidence(),tiles:ready,expected:desired.length,pending:pending?.tile.key??null,
      failed:desired.filter(t=>failed.has(t.serial)).length,workerFault:fault,
      warmReady:drawn.size-ready,warmDispatched,warmCancelled,pendingSpeculative,promoted,cacheBytes:bytes+requestBytes,
      preparedNeighbours:warm.filter(t=>drawn.has(t.serial)).map(({tile,serial})=>
        ({key:tile.key,x:tile.minX+tile.size/2,z:tile.minZ+tile.size/2,serial})),
      presentedSerials:desired.filter(t=>drawn.has(t.serial)).map(t=>t.serial)};
   }
 };
}
