import type * as pc from "playcanvas";
import {residenceDressingRecipe} from "./residence-dressing-art.ts";
import {residenceDressingRooms} from "./residence-dressing-stream.ts";
import {residenceActualPlane} from "./residence-room-light.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {LocalRenderFrame} from "./render-frame.ts";
import type {buildResidenceTileShell} from "./residence-tile-shell.ts";
import type {ThemedWorldProp,ThemedWorldSource} from "./themed-world-scene.ts";
import type {ResidenceWindowSky} from "./residence-window-skylight.ts";
import type {Tile} from "./world.ts";
type Packet=NonNullable<ReturnType<typeof buildResidenceTileShell>>;
type V4=readonly [number,number,number,number];
export type WindowContactShadow=Readonly<{id:string;foot:V4;axis:V4}>;
export const WINDOW_CONTACT_LIMIT=4;
export const CONTACT_PENUMBRA_M=.20;
export const CONTACT_ATTENUATION=.55;
const zero:V4=[0,0,0,0];
/** Only current, actually admitted, grounded residence furnishings may dim
 * diffuse window fill on their own native room floor. No added shadow pass,
 * mesh, material or per-object light; reject unsupported/foreign/floating rows. */
export function windowContactShadows(packet:Packet,tile:Tile,source:ThemedWorldSource,sky:ResidenceWindowSky,rows:readonly ThemedWorldProp[],viewer:Readonly<{acrossM:number;inwardM:number}>) :readonly WindowContactShadow[]{
 let owner:unknown;try{owner=JSON.parse(packet.portalKey)[1];}catch{return [];}
 if(!sky||!sky.panes.length||sky.gain[0]<=0||sky.owner!==owner||packet.tileKey!==tile.key||source.id!=="residence/"+sky.owner||source.residenceLightRoom!==sky.room||!Number.isSafeInteger(source.serial)||source.serial<1)return [];
 const room=residenceDressingRooms(packet,sky.owner).find(r=>r.key===sky.room);if(!room)return [];
 const [left,near,right,far]=room.rect,cx=(left+right)/2,cz=(near+far)/2,owned=new Set(source.props),frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2),seen=new Set<string>();
 const result:{shadow:WindowContactShadow;distance:number}[]=[];
 for(const row of rows){
  if(!owned.has(row)||seen.has(row.id)||row.art.family!=="residence"||row.residenceLight||row.woodTabletopHost||![row.x,row.y,row.z,row.yaw].every(Number.isFinite))continue;
  const recipe=residenceDressingRecipe(row.art.kind,row.art.variant===0?"maintained":"worn");if(recipe.anchor!=="ground-center")continue;
  const [w,h,d]=recipe.sizeM,loc=packet.placement.fromWorld(row),scale=sourceUnitsPerMetreAt(row.z),ahead=packet.placement.fromWorld({x:row.x+Math.sin(row.yaw)*scale.x,y:row.y,z:row.z+Math.cos(row.yaw)*scale.z});
  const dx=ahead.acrossM-loc.acrossM,dz=ahead.inwardM-loc.inwardM,len=Math.hypot(dx,dz);if(!Number.isFinite(len)||len<.95||len>1.05||Math.abs(loc.aboveFloorM-h/2-room.floorYM)>.045)continue;
  const fx=dx/len,fz=dz/len,rx=fz,rz=-fx,hw=w/2,hd=d/2;
  const contacts=[-hw,0,hw].flatMap(a=>[-hd,0,hd].map(b=>[loc.acrossM+a*rx+b*fx,loc.inwardM+a*rz+b*fz] as const));
  if(!contacts.every(([x,z])=>x>=left+.015&&x<=right-.015&&z>=near+.015&&z<=far-.015&&residenceActualPlane(packet,frame,x,z,room.floorYM,true)))continue;
  const x=loc.acrossM-cx,z=loc.inwardM-cz,pane=sky.panes.reduce((best,p)=>Math.hypot(x-p[0],z-p[2])<Math.hypot(x-best[0],z-best[2])?p:best,sky.panes[0]);if(!pane)continue;
  const awayX=x-pane[0],awayZ=z-pane[2],away=Math.hypot(awayX,awayZ),shift=away>.05?.055/away:0;
  seen.add(row.id);result.push({shadow:{id:row.id,foot:[x,z,hw,hd],axis:[fx,fz,awayX*shift,awayZ*shift]},distance:Math.hypot(loc.acrossM-viewer.acrossM,loc.inwardM-viewer.inwardM)});
 }
 return result.sort((a,b)=>a.distance-b.distance||a.shadow.id.localeCompare(b.shadow.id)).slice(0,WINDOW_CONTACT_LIMIT).map(r=>r.shadow);
}
function smooth(x:number){const t=Math.max(0,Math.min(1,x));return t*t*(3-2*t);}
export function windowContactMask(shadows:readonly WindowContactShadow[],local:readonly [number,number,number],half:readonly [number,number,number],normalY:number){
 if(normalY<.9||Math.abs(local[1]+half[1])>.045||Math.abs(local[0])>half[0]+.018||Math.abs(local[2])>half[2]+.018)return 0;
 let mask=0;for(const s of shadows.slice(0,WINDOW_CONTACT_LIMIT)){
  const [x,z,w,d]=s.foot,[fx,fz,ax,az]=s.axis,qx=local[0]-x-ax,qz=local[2]-z-az,ex=Math.abs(qx*fz-qz*fx)-w,ez=Math.abs(qx*fx+qz*fz)-d;
  const sd=Math.hypot(Math.max(0,ex),Math.max(0,ez))+Math.min(Math.max(ex,ez),0);
  mask=Math.max(mask,1-smooth((sd+.018)/(CONTACT_PENUMBRA_M+.018)));
 }return CONTACT_ATTENUATION*mask;
}
export function windowContactShader(w:boolean){
 const u=w?"uniform.":"",d=w?"let":"float",v2=w?"vec2f":"vec2";
 const declarations=Array.from({length:WINDOW_CONTACT_LIMIT},(_,i)=>["homeContactFoot"+i,"homeContactAxis"+i]).flat().map(n=>w?`uniform ${n}: vec4f;`:`uniform vec4 ${n};`).join("\n");
 const slots=Array.from({length:WINDOW_CONTACT_LIMIT},(_,i)=>`{
  ${w?"let":"vec4"} cFoot=${u}homeContactFoot${i}; ${w?"let":"vec4"} cAxis=${u}homeContactAxis${i};
  ${w?"let":"vec2"} cQ=skyLocal.xz-cFoot.xy-cAxis.zw;
  ${w?"let":"vec2"} cEdge=abs(${v2}(dot(cQ,${v2}(cAxis.y,-cAxis.x)),dot(cQ,cAxis.xy)))-cFoot.zw;
  ${d} cDist=length(max(cEdge,${v2}(0.0)))+min(max(cEdge.x,cEdge.y),0.0);
  cMask=max(cMask,step(.02,cFoot.z)*(1.0-smoothstep(-.018,${CONTACT_PENUMBRA_M.toFixed(2)},cDist)));
 }`).join("\n");
 return {declarations,body:`${w?"var":"float"} cMask=0.0;
 if(dVertexNormalW.y>=.9&&abs(skyLocal.y+${u}homeSkyHalf.y)<=.045&&skyInside>0.0){${slots}}
 dEmission=mix(contactPreSky,dEmission,1.0-${CONTACT_ATTENUATION.toFixed(2)}*cMask);`};
}
export function applyWindowContact(material:pc.StandardMaterial,shadows:readonly WindowContactShadow[]){
 for(let i=0;i<WINDOW_CONTACT_LIMIT;i++){material.setParameter("homeContactFoot"+i,[...(shadows[i]?.foot??zero)]);material.setParameter("homeContactAxis"+i,[...(shadows[i]?.axis??zero)]);}
}
