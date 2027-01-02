import {workerNameForActiveCampaign} from "./clock.ts";
/** Bounded and non-blocking decorative preparation. The physical world
 * pipeline never awaits this render-only data. */
import type * as pc from "playcanvas";
import {PROJECTION_PERSPECTIVE} from "playcanvas";
import {WORLD_SEED} from "./config.ts";
import type {LocalRenderFrame} from "./render-frame.ts";
import {createGroundBillboards} from "./grass-preview-scene.ts";
import {createGroundBillboards as createMapGrass} from "./ground-billboard-scene.ts";
import {grassSectorForCamera,grassSectorOverlaps} from "./grass-sector-prototype.ts";
import type {GroundBillboardReply,GroundBillboardRequest,GroundBillboardResult} from "./ground-billboard-worker.ts";
import {createForestBillboardQueue,type ForestBillboardDemand,type ForestBillboardReply,type ForestBillboardWork} from "./forest-billboard-work.ts";
export type {ForestBillboardDemand,InstalledForestBillboardOwner} from "./forest-billboard-work.ts";
import {createBillboardWarmQueue,nextBillboardWork,type BillboardInput,type BillboardWarmContext} from "./grass-preview-warm.ts";
export type {BillboardInput,BillboardWarmContext} from "./grass-preview-warm.ts";
export function createGroundBillboardDriver(app:pc.AppBase,parent:pc.Entity,frame:LocalRenderFrame,preview120=false){
 let cameraGrass:ReturnType<typeof createGroundBillboards>|undefined;
 let mapGrass:ReturnType<typeof createMapGrass>|undefined;
 let usesCameraGrass=false,syntheticPhase:number|null=null;
 let worker:Worker|undefined,pending:GroundBillboardRequest|ForestBillboardWork|undefined,fault=false,seq=0;
 const drawn=new Map<number,GroundBillboardResult>(),failed=new Set<number>();
 const forestQueue=createForestBillboardQueue(WORLD_SEED),warmQueue=createBillboardWarmQueue(WORLD_SEED);
 let nextWarmAt=0;
 const pool=new Map<number, {x:number;z:number;radius:number}>();
 let rebases=-1, candidates=0, dispatched=0, reused=0, outgoing=0, limited=false, sector=360;
 let desired:readonly BillboardInput[]=[],current:readonly BillboardInput[]=[];
 let desiredKey="";
 function start(){
   if(worker||fault)return;
   worker=new Worker(new URL("./ground-billboard-worker-bootstrap.ts",import.meta.url),{type:"module",name:workerNameForActiveCampaign()});
   worker.onmessage=({data:r}:MessageEvent<GroundBillboardReply|ForestBillboardReply>)=>{
     if(!pending||r.id!==pending.id)return;
     if("kind" in pending){
       const q=pending;pending=undefined;
       forestQueue.accept(q,"kind" in r?r:undefined);
       return;
     }
     if(pending.speculative){const q=pending;pending=undefined;warmQueue.accept(q as GroundBillboardRequest&{speculative:true},"kind" in r?undefined:r);return;}
     if("kind" in r||r.serial!==pending.serial||r.key!==pending.tile.key||r.seed!==WORLD_SEED)return;
     const q=pending;pending=undefined;
     if(limited||desired.some(x=>x.serial===q.serial&&x.tile.key===r.key)){
       if(r.result)drawn.set(r.serial,r.result);else failed.add(r.serial);
     }
   };
   worker.onerror=()=>{worker?.terminate();worker=undefined;pending=undefined;fault=true;forestQueue.setDemand(undefined);warmQueue.stop();};
 }
 app.once("destroy",()=>{worker?.terminate();worker=undefined;pending=undefined;forestQueue.setDemand(undefined);warmQueue.stop();drawn.clear();failed.clear();});
 return {
   update(visible:boolean,tiles:readonly BillboardInput[],camera:pc.Entity,now:number,light:ArrayLike<number>,focus:{x:number;z:number},moon?:readonly [number,number,number],
     forest?:ForestBillboardDemand,warm?:BillboardWarmContext){
     candidates=visible?tiles.length:0;
     const lens=camera.camera;
     const fps=lens?.projection===PROJECTION_PERSPECTIVE;
     forestQueue.setDemand(fps&&!fault?forest:undefined,focus);
     usesCameraGrass=preview120||fps;
     sector=fps&&lens?grassSectorForCamera(lens.fov,lens.aspectRatio,lens.horizontalFov,preview120):360;
     limited=visible&&fps&&sector<180;
     const theta=sector*Math.PI/360,cosHalf=Math.cos(theta),sinHalf=Math.sin(theta);
     let scoped=visible?tiles:[];
     if(limited){
       const heading=camera.forward, n=Math.hypot(heading.x,heading.z), eye=camera.getPosition();
       if(rebases!==frame.stats.rebases){rebases=frame.stats.rebases;pool.clear();}
       if(n>1e-5){
         const fx=heading.x/n,fz=heading.z/n;
         scoped=tiles.flatMap(r=>{
           let b=pool.get(r.serial);
           if(!b){
             const {minX:x,minZ:z,size:s}=r.tile, p=frame.sourceToRender(x+s/2,z+s/2);
             const radius=Math.max(...[[x,z],[x+s,z],[x,z+s],[x+s,z+s]].map(([u,v])=>{
                const q=frame.sourceToRender(u,v);return Math.hypot(q.x-p.x,q.z-p.z);
             }));
             b={x:p.x,z:p.z,radius};pool.set(r.serial,b);
           }
           const x=b.x-eye.x,z=b.z-eye.z;
           return grassSectorOverlaps(x,z,fx,fz,b.radius,cosHalf,sinHalf)?[{r,d:Math.hypot(x,z)-b.radius}]:[];
         }).sort((a,b)=>a.d-b.d||a.r.serial-b.r.serial).map(q=>q.r);
       }
     }
     const newKey=scoped.map(q=>q.serial).join("/");
     if(newKey!==desiredKey){
       const old=new Set(desired.map(q=>q.serial)), incoming=new Set(scoped.map(q=>q.serial));
       for(const serial of incoming)if(!old.has(serial)&&drawn.has(serial))reused++;
       for(const serial of old)if(!incoming.has(serial))outgoing++;
       desiredKey=newKey;desired=scoped;
     }
     if(current!==desired){
       const keep=new Set(desired.map(d=>d.serial));
       const outside=[...drawn.keys()].filter(k=>!keep.has(k));
       const excess=outside.length-(limited?12:0);
       for(let i=0;i<excess;i++)drawn.delete(outside[i]);
       const live=new Set(tiles.map(r=>r.serial));
       for(const k of pool.keys())if(!live.has(k))pool.delete(k);
       for(const k of failed)if(!keep.has(k))failed.delete(k);
       current=desired;
     }
     warmQueue.setDemand(visible&&!fps&&!preview120&&!fault?warm:undefined,desired,focus);
     if(warmQueue.hasReady())for(const q of desired)if(!drawn.has(q.serial)){const roots=warmQueue.promote(q);if(roots){drawn.set(q.serial,roots);reused++;}}
     if(visible&&desired.length)start();
     if(worker&&!pending){
       const id=seq+1,extra=nextBillboardWork<GroundBillboardRequest|ForestBillboardWork>(()=>{
         if(!visible)return;const q=desired.find(r=>!drawn.has(r.serial)&&!failed.has(r.serial));
         if(q){dispatched++;return {id,serial:q.serial,tile:q.tile,terrain:q.terrain};}
       },()=>forestQueue.next(id),()=>{
         if(now<nextWarmAt)return;nextWarmAt=now+.15;
         return warmQueue.next(id,q=>drawn.has(q.serial)||failed.has(q.serial));
       });
       if(extra){seq++;pending=extra;worker.postMessage(extra);}
     }
     const parts=desired.flatMap(d=>{
      const roots=drawn.get(d.serial);
      return roots?[{serial:d.serial,rootSprites:roots}]:[];
     });
     if(usesCameraGrass){
       mapGrass?.update([],camera,now,light,false,focus);
       if(!cameraGrass&&visible&&parts.length){
         cameraGrass=createGroundBillboards(app,parent,frame);
         cameraGrass.setSyntheticPhase(syntheticPhase);
       }
       cameraGrass?.update(parts,camera,now,light,visible,focus,fps,moon);
     }else{
       cameraGrass?.update([],camera,now,light,false,focus);
       if(!mapGrass&&visible&&parts.length){
         mapGrass=createMapGrass(app,parent,frame);
         mapGrass.setSyntheticPhase(syntheticPhase);
       }
       mapGrass?.update(parts,camera,now,light,visible,focus);
     }
   },
   /** Exact current owner receipts; undefined while pending/withdrawn/not admitted. */
   forestReceipts(tileKey:string,serial:number){return forestQueue.rows(tileKey,serial);},
   fungalReceipts(tileKey:string,serial:number){return forestQueue.fungal(tileKey,serial);},
   warmBytes:warmQueue.bytes,clearWarm:warmQueue.clear,
   evidence(){
     const scene=(usesCameraGrass?cameraGrass:mapGrass)?.evidence();
     return {...scene,mode:usesCameraGrass?"fixed-grass":"map-grass",
       tiles:desired.filter(q=>drawn.has(q.serial)).length,expected:desired.length,candidates,dispatched,reused,outgoing,cached:drawn.size,
       sector:limited?sector:360,pending:pending&&!("kind" in pending)&&!pending.speculative?pending.tile.key:null,failed:failed.size,workerFault:fault,
       forest:forestQueue.evidence(),warm:{...warmQueue.evidence(),bytes:warmQueue.bytes()}};
   },
   /** Evidence only: pass an exact breeze phase through to the scene, or null for real time. */
    setSyntheticPhase(phase:number|null){syntheticPhase=phase;cameraGrass?.setSyntheticPhase(phase);mapGrass?.setSyntheticPhase(phase);}
 };
}
