import {buildMedievalWoodVariant} from "./medieval-prop-wood-variants.ts";
import {residenceDressingRecipe} from "./residence-dressing-art.ts";
import {WOOD_TABLETOP_ART,type WoodTabletopKind} from "./wood-tabletop-art.ts";
import {marketPropRecipe} from "./market-prop-art.ts";
import {CAFE_SERVING_LIMITS} from "./cafe-serving-art.ts";
import {PROP_PHYSICS_PROFILES} from "./prop-physics-profile.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {wrapSourceX} from "./planet.ts";
import type {ResidenceTileShellPacket} from "./residence-tile-shell.ts";
import type {ResidenceDressingStreamRoom} from "./residence-dressing-stream.ts";
import type {ResidenceInteriorSource} from "./residence-interior-source.ts";
import type {ThemedWorldProp} from "./themed-world-scene.ts";
type Row=ThemedWorldProp&{roomKey:string;storey:number};
type Rect=readonly [number,number,number,number];
type Size=readonly [number,number,number];
export const WOOD_TABLETOP_RADIUS_M=16;
export type WoodTabletopHost=Readonly<{id:string;group:string;x:number;y:number;z:number;yaw:number}>;
const finite=(...q:number[])=>q.every(Number.isFinite);
const hash=(s:string)=>{let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return h>>>0;};
const overlaps=(a:Rect,b:Rect,pad=0)=>a[0]<b[2]+pad&&a[2]>b[0]-pad&&a[1]<b[3]+pad&&a[3]>b[1]-pad;
const order=(a:string,b:string)=>a<b?-1:a>b?1:0;
export function woodTabletopHostMatches(receipt:WoodTabletopHost|undefined,row:ThemedWorldProp|undefined){
 return !!receipt&&!!row&&row.art.family==="residence"&&row.art.kind==="trestle-table"&&
   row.art.visual===undefined&&receipt.id===row.id&&receipt.group==="residence/trestle-table/"+row.art.variant&&receipt.x===row.x&&receipt.y===row.y&&receipt.z===row.z&&receipt.yaw===row.yaw;
}
/** Actual normalized emitted top boxes, not a broad assumed flat slab.
 * A small new object must fit entirely on one contiguous plank. */
export function nativeTrestleTopPlanks(size:Size):readonly Rect[]{
 const top:Rect[]=[];buildMedievalWoodVariant({box(x,y,z,w,h,d){if(Math.abs(y+h/2-.5)<1e-7)top.push([size[0]*(x-w/2),size[2]*(z-d/2),size[0]*(x+w/2),size[2]*(z+d/2)]);},pot(){throw Error("invalid trestle top");}},"table",1);
 return top;
}
function bounds(x:number,z:number,size:Size,yaw:number):Rect{
 const w=(Math.abs(Math.cos(yaw))*size[0]+Math.abs(Math.sin(yaw))*size[2])/2,d=(Math.abs(Math.sin(yaw))*size[0]+Math.abs(Math.cos(yaw))*size[2])/2;
 return [x-w,z-d,x+w,z+d];
}
/** Same admitted native room, stock table already present, empty tabletop
 * required. At most two small supplemental pieces per room, no new floor
 * footprint or interaction. A host's existing servings always win. */
export function planWoodTabletops(seed:string,packet:ResidenceTileShellPacket,source:ResidenceInteriorSource,room:ResidenceDressingStreamRoom,rows:readonly Row[],
 mounted:(x:number,z:number,w:number,d:number)=>boolean):readonly Row[]{
 const floor=packet.shell.floors[room.storey];
 if(!seed||!source.interiorId.startsWith(seed+"/")||!room.key.startsWith(source.interiorId+"/")||!source.closedLeafDetailRange||
    packet.placement.portalKey!==packet.portalKey||!floor||Math.abs(floor.yM-room.floorYM)>.001||rows.length>32||
    rows.some(q=>q.roomKey!==room.key||q.storey!==room.storey||!q.id.startsWith(room.key+"/")||!finite(q.x,q.y,q.z,q.yaw))||
    new Set(rows.map(q=>q.id)).size!==rows.length)return [];
 const options:WoodTabletopKind[]=["wooden-trencher","lidded-spice-box"],out:Row[]=[];
 const [l,n,r,f]=room.rect;
 const baseYaw=Math.atan2(-source.sinYaw,-source.cosYaw);
 // Only the actual known stock furniture/serving recipes can certify a
 // competing envelope. Read their dimensions, not generated mesh bodies.
 const sizeOf=(q:Row):Size|undefined=>{
  const a=q.art;
  if(a.family==="residence"&&a.visual===undefined)return residenceDressingRecipe(a.kind,a.variant===0?"maintained":"worn").sizeM;
  if(a.family==="market")return marketPropRecipe(a.kind,a.variant).sizeM;
  if(a.family==="cafe")return CAFE_SERVING_LIMITS[a.kind].sizeM;
  if(a.family==="medieval"&&a.kind==="barrel")return PROP_PHYSICS_PROFILES.barrel.sizeM;
 };
 for(const table of rows.filter(q=>q.art.family==="residence"&&q.art.kind==="trestle-table"&&q.art.visual===undefined).sort((a,b)=>order(a.id,b.id))){
  if(out.length===2)break;
  // Only real inward-aligned stock carrier pose: do not assume the legacy
  // zero-yaw freestanding fixture shares the native room orientation.
  if(Math.abs(Math.sin(table.yaw-baseYaw))>1e-6||Math.cos(table.yaw-baseYaw)<.99999)continue;
  const t=packet.placement.fromWorld(table),size=residenceDressingRecipe("trestle-table","maintained").sizeM;
  const [w,h,d]=size,lift=room.storey===0?.035:0;
  if(t.acrossM-w/2<l+.12||t.acrossM+w/2>r-.12||t.inwardM-d/2<n+.12||t.inwardM+d/2>f-.12||
     Math.abs(t.aboveFloorM-(floor.yM+lift+h/2))>.004||!mounted(t.acrossM,t.inwardM,w/2+.015,d/2+.015))continue;
  const top=table.y+h/2,metric=sourceUnitsPerMetreAt(table.z),c=Math.cos(table.yaw),s=Math.sin(table.yaw);
  const relative=(q:Row):readonly[number,number]=>{const dx=wrapSourceX(q.x-table.x)/metric.x,dz=(q.z-table.z)/metric.z;return [dx*c-dz*s,dx*s+dz*c];};
  // Refuse the whole table if an existing prop can occupy the upper slab.
  // All current art dimensions are actual model scales; deferred unknown
  // geometry within the room fails closed rather than risking overlap.
  const busy=rows.some(q=>{
   if(q===table)return false;const dims=sizeOf(q);if(!dims)return true;
   if(q.y+dims[1]/2<=top+.002||q.y-dims[1]/2>=top+.13)return false;
   const [x,z]=relative(q);return overlaps(bounds(x,z,dims,q.yaw-table.yaw),[-w/2,-d/2,w/2,d/2],.025);
  });
  if(busy)continue;
  const key=JSON.stringify([seed,source.interiorId,table.id,"wood-tabletop-v1"]),h0=hash(key),kind=options[h0%2],foot=WOOD_TABLETOP_ART[kind].sizeM;
  const planks=nativeTrestleTopPlanks(size).slice().sort((a,b)=>Math.abs(a[0]+a[2])-Math.abs(b[0]+b[2])||a[0]-b[0]);
  const fits=planks.filter(([a,b,c,d])=>c-a>=foot[0]+.012&&d-b>=foot[2]+.012);
  if(!fits.length)continue;
  const [a,b,c0,d0]=fits[(h0>>>8)%Math.min(2,fits.length)],dx=(a+c0)/2,dz=(b+d0)/2;
  const x=wrapSourceX(table.x+(dx*c+dz*s)*metric.x),z=table.z+(-dx*s+dz*c)*metric.z;
  const receipt:WoodTabletopHost={id:table.id,group:"residence/trestle-table/"+table.art.variant,x:table.x,y:table.y,z:table.z,yaw:table.yaw};
  out.push({id:table.id+"/wood-tabletop-v1",roomKey:room.key,storey:room.storey,art:{family:"wood-tabletop",kind,variant:0},x,z,y:top+foot[1]/2,yaw:table.yaw,woodTabletopHost:receipt});
 }
 return out;
}
