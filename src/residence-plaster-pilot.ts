import type {Geometry} from "./geometry-core.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE} from "./planet.ts";
import {LocalRenderFrame} from "./render-frame.ts";
import type {ResidenceInteriorSource} from "./residence-interior-source.ts";
import type {buildResidenceTileShell} from "./residence-tile-shell.ts";
import type {Tile} from "./world.ts";

export const PLASTER_SEED="ADVISOR-0126-ALDERWICK";
const village=PLASTER_SEED+"/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/0/VILLAGE/0";
export const PLASTER_ACTOR=village+"/RESIDENT/37";
export const PLASTER_HOME=village+"/RESIDENCE/37";
export const PLASTER_OWNER=PLASTER_SEED+"/v5/F/0/0/0/0/"+PLASTER_HOME;
export const PLASTER_TILE=PLASTER_SEED+"/PLANET/v5/F1/L21/1488899/723465/PATCH";
export const PLASTER_TEXTURE_GPU_BYTES=87380;
export const PLASTER_TEXTURE_PIXEL_BYTES=65536;
const EPS=.002, PERIOD_M=.86;
const isNear=(a:number,b:number)=>Number.isFinite(a)&&Math.abs(a-b)<EPS;

export type PlasterStamp=Readonly<{seed:string;tileKey:string;serial:number;owner:string}>;
type Grant=Readonly<{ok:boolean;scope?:string;actor?:string;home?:string;portal?:string}>;
type Packet=NonNullable<ReturnType<typeof buildResidenceTileShell>>;
export function currentPlasterStamp(stamp:PlasterStamp,live:PlasterStamp|undefined,grant:Grant|undefined):boolean{
 return stamp.seed===PLASTER_SEED&&stamp.tileKey===PLASTER_TILE&&stamp.owner===PLASTER_OWNER&&
  Number.isSafeInteger(stamp.serial)&&stamp.serial>0&&live?.seed===stamp.seed&&live.tileKey===stamp.tileKey&&
  live.owner===stamp.owner&&live.serial===stamp.serial&&grant?.ok===true&&grant.scope==="camera-only"&&
  grant.actor===PLASTER_ACTOR&&grant.home===PLASTER_HOME&&grant.portal===PLASTER_HOME+"/ENTRANCE";
}

/** Draw-only proof. No collision buffers or leaf indices are changed. */
export function hearthbrookPlasterGeometry(tile:Tile,source:ResidenceInteriorSource,packet:Packet,
 stamp:PlasterStamp,live:PlasterStamp|undefined,grant:Grant|undefined):Geometry|undefined{
 if(!currentPlasterStamp(stamp,live,grant)||tile.key!==stamp.tileKey||tile.size!==2||
    packet.tileKey!==stamp.tileKey||source.interiorId!==stamp.owner||source.ownerId!==PLASTER_ACTOR||
    source.recipeVersion!=="residence-entry-1"||!source.closedLeafDetailRange||source.hasWindowOpenings!==true||
    packet.portalKey!==JSON.stringify([stamp.seed,stamp.owner,source.recipeVersion]))return;
 const shell=packet.shell,programme=shell.roomPlan,g=packet.mesh.geometry;
 if(shell.storeys!==1||programme?.rooms.length!==3||shell.floors.length!==1||shell.floors[0].panels.length!==1||
    shell.floors[0].level!==0||g.uvs||g.indices.length!==360||g.positions.length!==720||
    g.normals.length!==g.positions.length||g.colors.length!==960)return;
 const fromId=stamp.owner+"/FLOOR/0/ROOM/1",rearId=stamp.owner+"/FLOOR/0/ROOM/2";
 const rear=programme.rooms.find(room=>room.id===rearId);
 const matches=programme.partitions.filter(p=>p.floor===0&&p.rooms[0]===fromId&&p.rooms[1]===rearId);
 if(!rear||matches.length!==1||!isNear(matches[0].z,rear.near))return;
 const host=matches[0],a=host.opening.right,b=shell.floors[0].panels[0][2],z=host.z+.06,h=shell.clearHeightM;
 if(![a,b,z,h].every(Number.isFinite)||a<=0||b-a<1||h<2||h>3.5)return;
 const leaves=packet.mesh.roomLeaves.filter(r=>r.doorKey===host.doorKey);
 if(leaves.length!==1||leaves[0].start<0||leaves[0].end-leaves[0].start!==36||leaves[0].end>g.indices.length)return;
 const frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2);
 const at=(x:number,q:number,y:number)=>{
  const p=packet.placement.toWorld(x,q,y);
  return frame.sourceToRender(p.x,p.z,p.y);
 };
 const corners=[at(a,z,0),at(b,z,0),at(a,z,h),at(b,z,h)];
 const front=at(a,z+1,0),dx=front.x-corners[0].x,dz=front.z-corners[0].z,mag=Math.hypot(dx,dz);
 if(!Number.isFinite(mag)||mag<=0)return;
 const matching:number[][]=[],matchingOffsets:number[]=[];
 for(let i=0;i<g.indices.length;i+=3){
   const ids=[g.indices[i],g.indices[i+1],g.indices[i+2]];
   const codes=ids.map(id=>{
     const j=id*3;
     return corners.findIndex(p=>isNear((p.x-g.positions[j])*SCALE,0)&&isNear((p.y-g.positions[j+1])*SCALE,0)&&isNear((p.z-g.positions[j+2])*SCALE,0));
   });
   if(codes.some(c=>c<0))continue;
   if(new Set(codes).size!==3||packet.mesh.roomLeaves.some(r=>i>=r.start&&i<r.end))return;
   if(!ids.every(id=>isNear(g.normals[id*3],dx/mag)&&isNear(g.normals[id*3+1],0)&&isNear(g.normals[id*3+2],dz/mag)))return;
   const [A,B,C]=ids.map(id=>g.positions.subarray(id*3,id*3+3));
   const X=(B[1]-A[1])*(C[2]-A[2])-(B[2]-A[2])*(C[1]-A[1]);
   const Z=(B[0]-A[0])*(C[1]-A[1])-(B[1]-A[1])*(C[0]-A[0]);
   if(!(X*dx+Z*dz>0))return;
   matching.push([...ids,...codes]);matchingOffsets.push(i);
 }
 if(matching.length!==2)return;
 const [first,second]=matching,common=first.slice(3).filter(c=>second.slice(3).includes(c));
 if(common.length!==2||common[0]+common[1]!==3)return;
 const idsByCorner=new Map<number,number>();
 for(const face of matching)for(let i=0;i<3;i++){
   const id=face[i],corner=face[i+3],known=idsByCorner.get(corner);
   if(known!==undefined&&known!==id)return;
   idsByCorner.set(corner,id);
 }
 const ids=new Set(idsByCorner.values());
 if(ids.size!==4||g.indices.some((id,k)=>ids.has(id)&&!matchingOffsets.includes(k-k%3)))return;
 const uvs=new Float32Array(g.positions.length/3*2).fill(-1);
 for(const [corner,id] of idsByCorner){
  uvs[id*2]=.17+(corner%2)*(b-a)/PERIOD_M;
  uvs[id*2+1]=.31+(corner>=2?h/PERIOD_M:0);
 }
 return {...g,uvs};
}

/** Do not start even a module request before admission. Imports cannot be
 * cancelled; an old room/actor/device never obtains the settled module. */
export async function loadPlasterModuleIfCurrent<T>(current:()=>boolean,load:()=>Promise<T>):Promise<T|undefined>{
 if(!current())return;
 const module=await load();
 return current()?module:undefined;
}

/** One inflight/ready resource per app. Never publish or retain a late decode
 * when the renderer resets or the originally admitted entity has gone. */
export function createPlasterResourceCache<T>(
 load:(valid:()=>boolean)=>Promise<T|undefined>,dispose:(item:T)=>void,
){
 let epoch=0,stopped=false,broken=false,item:T|undefined,pending:Promise<T|undefined>|undefined,pendingEpoch=-1;
 const reset=(stop=false)=>{
  ++epoch;stopped=stop||stopped;broken=false;
  if(item!==undefined){const old=item;item=undefined;dispose(old);}
 };
 function get(eligible:()=>boolean):Promise<T|undefined>{
  if(stopped||broken||!eligible())return Promise.resolve(undefined);
  if(item!==undefined)return Promise.resolve(item);
  if(pending){
   const wanted=epoch;
   // A bitmap decode is not cancellable. Retain its one in-flight slot until
   // it settles; a fresh serial may queue only for that slot, not another decode.
   if(pendingEpoch!==wanted)return pending.then(()=>epoch===wanted&&eligible()?get(eligible):undefined);
   return pending;
  }
  const marker=epoch,valid=()=>!stopped&&marker===epoch&&eligible();
  const task=Promise.resolve().then(()=>valid()?load(valid):undefined).then(value=>{
   if(value===undefined)return;
   if(!valid()){dispose(value);return;}
   item=value;return value;
  },()=>{if(valid())broken=true;return undefined;});
  pending=task;pendingEpoch=marker;
  void task.then(()=>{if(pending===task)pending=undefined;});
  return task;
 }
 return {get,reset};
}
