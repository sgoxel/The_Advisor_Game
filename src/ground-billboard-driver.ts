import {workerNameForActiveCampaign} from "./clock.ts";
/** Bounded and non-blocking decorative preparation. The physical world
 * pipeline never awaits this render-only data. */
import type * as pc from "playcanvas";
import {WORLD_SEED} from "./config.ts";
import type {Tile} from "./world.ts";
import type {LocalRenderFrame} from "./render-frame.ts";
import {createGroundBillboards} from "./ground-billboard-scene.ts";
import type {BillboardGround} from "./ground-billboard-data.ts";
import type {GroundBillboardReply,GroundBillboardRequest,GroundBillboardResult} from "./ground-billboard-worker.ts";
export type BillboardInput=Readonly<{tile:Tile;serial:number;terrain:BillboardGround}>;
export function createGroundBillboardDriver(app:pc.AppBase,parent:pc.Entity,frame:LocalRenderFrame){
 const scene=createGroundBillboards(app,parent,frame);
 let worker:Worker|undefined,pending:GroundBillboardRequest|undefined,fault=false,seq=0;
 const drawn=new Map<number,GroundBillboardResult>(),failed=new Set<number>();
 let desired:readonly BillboardInput[]=[],current:readonly BillboardInput[]=[];
 function start(){
   if(worker||fault)return;
   worker=new Worker(new URL("./ground-billboard-worker-bootstrap.ts",import.meta.url),{type:"module",name:workerNameForActiveCampaign()});
   worker.onmessage=({data:r}:MessageEvent<GroundBillboardReply>)=>{
     if(!pending||r.id!==pending.id||r.serial!==pending.serial||r.key!==pending.tile.key||r.seed!==WORLD_SEED)return;
     const q=pending;pending=undefined;
     if(desired.some(x=>x.serial===q.serial&&x.tile.key===r.key)){
       if(r.result)drawn.set(r.serial,r.result);else failed.add(r.serial);
     }
   };
   worker.onerror=()=>{worker?.terminate();worker=undefined;pending=undefined;fault=true;};
 }
 app.once("destroy",()=>{worker?.terminate();drawn.clear();failed.clear();});
 return {
   update(visible:boolean,tiles:readonly BillboardInput[],camera:pc.Entity,now:number,light:ArrayLike<number>,focus:{x:number;z:number}){
     desired=visible?tiles:[];
     if(current!==desired){
       const keep=new Set(desired.map(d=>d.serial));
       for(const k of drawn.keys())if(!keep.has(k))drawn.delete(k);
       for(const k of failed)if(!keep.has(k))failed.delete(k);
       current=desired;
     }
     if(visible&&desired.length){
       start();
       const q=desired.find(r=>!drawn.has(r.serial)&&!failed.has(r.serial));
       if(q&&!pending&&worker){
        pending={id:++seq,serial:q.serial,tile:q.tile,terrain:q.terrain};
        worker.postMessage(pending);
       }
     }
     scene.update(desired.flatMap(d=>{
      const roots=drawn.get(d.serial);
      return roots?[{serial:d.serial,rootSprites:roots}]:[];
     }),camera,now,light,visible,focus);
   },
   evidence(){return {...scene.evidence(),tiles:drawn.size,expected:desired.length,pending:pending?.tile.key??null,failed:failed.size,workerFault:fault};},
    /** Evidence only: pass an exact breeze phase through to the scene, or null for real time. */
    setSyntheticPhase(phase:number|null){scene.setSyntheticPhase(phase);}
 };
}
