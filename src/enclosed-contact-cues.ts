import {CANONICAL_METRES_PER_SOURCE_UNIT as M} from "./planet.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {LocalRenderFrame} from "./render-frame.ts";
import {residenceDressingRooms} from "./residence-dressing-stream.ts";
import {residenceDressingRecipe} from "./residence-dressing-art.ts";
import type {buildResidenceTileShell} from "./residence-tile-shell.ts";
import type {ThemedWorldProp,ThemedWorldSource} from "./themed-world-scene.ts";
import type {Tile} from "./world.ts";
type Packet=NonNullable<ReturnType<typeof buildResidenceTileShell>>;
type P=readonly [number,number];
type V=Readonly<{x:number;y:number;z:number;alpha:number}>;
type Face=Readonly<{p:readonly [P,P,P];height:number}>;
export type InteriorContactPatch=Readonly<{id:string;vertices:readonly V[];indices:readonly number[]}>;
export const CONTACT_LIMIT=6,CONTACT_SECTORS=8,CONTACT_PENUMBRA_M=.12,CONTACT_ALPHA=.26,CONTACT_INNER_ALPHA=.20,CONTACT_SOFT_ALPHA=.12,CONTACT_SOFT_INNER_ALPHA=.08,CONTACT_LIFT_M=.006;
/** Rounded, translucent ground cue: gradual center/inner/outer opacity.
 * Keep a weaker independent floor cue if the same prop already attenuates
 * window fill or casts a certified direct shadow. No additional geometry. */
export function contactVertexAlpha(i:number,soft=false){
 return i===0?(soft?CONTACT_SOFT_ALPHA:CONTACT_ALPHA):i<=CONTACT_SECTORS?(soft?CONTACT_SOFT_INNER_ALPHA:CONTACT_INNER_ALPHA):0;
}
const cross=(a:P,b:P,c:P)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const area=(p:readonly P[])=>Math.abs(p.reduce((v,q,i)=>{const n=p[(i+1)%p.length];return v+q[0]*n[1]-n[0]*q[1];},0))*.5;
/** Convex polygon/triangle intersection area. The whole patch must be covered
 * by actual upward coplanar support triangles, not nine guessed floor points. */
function clip(poly:readonly P[],tri:Face["p"]):P[]{
 let out=[...poly];const winding=Math.sign(cross(...tri));if(!winding)return [];
 for(let i=0;i<3&&out.length;i++){
  const a=tri[i],b=tri[(i+1)%3],input=out;out=[];
  for(let j=0;j<input.length;j++){
   const p=input[j],q=input[(j+1)%input.length],u=winding*cross(a,b,p),v=winding*cross(a,b,q);
   if(u>=-1e-10)out.push(p);
   if((u>=-1e-10)!==(v>=-1e-10)){const t=u/(u-v);out.push([p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t]);}
  }
 }
 return out;
}
export function exactContactPlane(outer:readonly P[],faces:readonly Face[]):number|undefined{
 const expected=area(outer);if(expected<.002)return;
 let covered=0,level:number|undefined;const admitted:Face[]=[];
 for(const face of faces){
  const intersection=clip(outer,face.p),hit=area(intersection);if(hit<1e-9)continue;
  if(admitted.length>=64||admitted.some(prior=>area(clip(intersection,prior.p))>1e-7))return;
  admitted.push(face);
  if(level!==undefined&&Math.abs(level-face.height)>.003)return;
  level=face.height;covered+=hit;
 }
 // Reject a hole or overlapping/double support. Do not bridge over stairs.
 return level!==undefined&&Math.abs(covered-expected)<=Math.max(.00005,expected*.0004)?level:undefined;
}
/** All coordinates come from the exact native tile shell and current presented
 * static source rows. The caller owns the current open/visible draw serial and
 * actual renderer-selected IDs. This never grants access or adds a floor. */
export function residenceContactPatches(packet:Packet,tile:Tile,source:ThemedWorldSource,stamp:Readonly<{
 owner:string;tileKey:string;serial:number;open:boolean;roomKey:string;presentedIds:ReadonlySet<string>;excludeIds?:ReadonlySet<string>;softIds?:ReadonlySet<string>;
}>,viewer:Readonly<{acrossM:number;inwardM:number;aboveFloorM:number}>):readonly InteriorContactPatch[]{
 let owner:unknown;try{owner=JSON.parse(packet.portalKey)[1];}catch{return [];}
 if(!stamp.open||owner!==stamp.owner||packet.tileKey!==tile.key||stamp.tileKey!==tile.key||source.id!=="residence/"+owner||source.serial!==stamp.serial||
  !Number.isSafeInteger(stamp.serial)||stamp.serial<1||source.residenceLightRoom!==stamp.roomKey)return [];
 const room=residenceDressingRooms(packet,stamp.owner).find(r=>r.key===stamp.roomKey);if(!room)return [];
 const [l,n,r,f]=room.rect;
 if(viewer.acrossM<l||viewer.acrossM>r||viewer.inwardM<n||viewer.inwardM>f||Math.abs(viewer.aboveFloorM-room.floorYM)>.25)return [];
 const frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2),g=packet.mesh.geometry;
 const origin=packet.placement.toWorld((l+r)/2,(n+f)/2,room.floorYM),p0=frame.sourceToRender(origin.x,origin.z,origin.y);
 const xy=(x:number,z:number):P=>[(x-p0.x)*M,(z-p0.z)*M],faces:Face[]=[];
 // Exact upward native floor only; no walls, roofs, treads at a different height.
 for(const [start,end] of packet.mesh.supports)for(let i=start;i+2<end;i+=3){
  if(faces.length>=2048)return []; // hard bounded owner scan, fail closed
  const q=[g.indices[i],g.indices[i+1],g.indices[i+2]].map(k=>k*3);
  if(q.some(k=>g.normals[k+1]<.9))continue;
  const h=q.map(k=>(g.positions[k+1]-p0.y)*M);
  if(h.some(z=>z<-.004||z>.045)||Math.max(...h)-Math.min(...h)>.002)continue;
  faces.push({p:q.map(k=>xy(g.positions[k],g.positions[k+2])) as unknown as Face["p"],height:h[0]});
 }
 if(source.props.length>256)return [];
 const currentRoomId=(id:string)=>{
  if(id.startsWith(room.key+"/"))return true;
  try{const q=JSON.parse(id);return Array.isArray(q)&&q[0]==="home-dressing-v1"&&q[2]===stamp.owner&&q[3]===room.key&&typeof q[1]==="string"&&stamp.owner.startsWith(q[1]+"/");}catch{return false;}
 };
 const seen=new Set<string>();
 const candidates=source.props.flatMap(row=>{
  if(!currentRoomId(row.id)||!stamp.presentedIds.has(row.id)||stamp.excludeIds?.has(row.id)||seen.has(row.id)||row.art.family!=="residence"||row.residenceLight||row.woodTabletopHost||![row.x,row.y,row.z,row.yaw].every(Number.isFinite))return [];
  seen.add(row.id);
  const recipe=residenceDressingRecipe(row.art.kind,row.art.variant===0?"maintained":"worn");
  if(recipe.anchor!=="ground-center"||recipe.physics!=="static-dressing")return [];
  const [w,h,d]=recipe.sizeM,loc=packet.placement.fromWorld(row);
  if(Math.abs(loc.aboveFloorM-h/2-room.floorYM)>.045)return [];
  const distance=Math.hypot(loc.acrossM-viewer.acrossM,loc.inwardM-viewer.inwardM);
  if(distance>6)return [];
  return [{row,w,h,d,loc,distance}];
 }).sort((a,b)=>a.distance-b.distance||a.row.id.localeCompare(b.row.id));
 const out:InteriorContactPatch[]=[],claimed:{x:number;z:number;radius:number}[]=[];
 for(const {row,w,d,loc} of candidates.slice(0,18)){
  if(out.length>=CONTACT_LIMIT)break;
  const radius=Math.hypot(w/2+CONTACT_PENUMBRA_M,d/2+CONTACT_PENUMBRA_M);
  if(radius>1.2||claimed.some(q=>Math.hypot(q.x-loc.acrossM,q.z-loc.inwardM)<q.radius+radius))continue;
  const metric=sourceUnitsPerMetreAt(row.z),ahead=packet.placement.fromWorld({x:row.x+Math.sin(row.yaw)*metric.x,y:row.y,z:row.z+Math.cos(row.yaw)*metric.z});
  const dx=ahead.acrossM-loc.acrossM,dz=ahead.inwardM-loc.inwardM,len=Math.hypot(dx,dz);if(len<.95||len>1.05)continue;
  const fx=dx/len,fz=dz/len,rx=fz,rz=-fx;
  const ring=(extra:number)=>Array.from({length:CONTACT_SECTORS},(_,i)=>{
   const a=i*2*Math.PI/CONTACT_SECTORS,x=Math.cos(a)*(w/2+extra),z=Math.sin(a)*(d/2+extra);
   return [loc.acrossM+x*rx+z*fx,loc.inwardM+x*rz+z*fz] as const;
  });
  const inner=ring(0),outer=ring(CONTACT_PENUMBRA_M);
  if(outer.some(([x,z])=>x<l+.015||x>r-.015||z<n+.015||z>f-.015))continue;
  const project=(q:P)=>packet.placement.toWorld(q[0],q[1],room.floorYM);
  const polygon=outer.map(q=>{const k=project(q),p=frame.sourceToRender(k.x,k.z,k.y);return xy(p.x,p.z);});
  const level=exactContactPlane(polygon,faces);if(level===undefined)continue;
  const points=[...[ [loc.acrossM,loc.inwardM] as P ],...inner,...outer];
  const vertices=points.map((q,i)=>{const p=project(q);return {...p,y:p.y+level+CONTACT_LIFT_M,alpha:contactVertexAlpha(i,stamp.softIds?.has(row.id)??false)};});
  const indices:number[]=[];
  for(let i=0;i<CONTACT_SECTORS;i++){const j=(i+1)%CONTACT_SECTORS,a=1+i,b=1+j,c=1+CONTACT_SECTORS+i,d=1+CONTACT_SECTORS+j;indices.push(0,b,a,a,b,d,a,d,c);}
  // Upward winding independent of native room orientation.
  const xyz=vertices.map(v=>frame.sourceToRender(v.x,v.z,v.y));
  for(let i=0;i<indices.length;i+=3){const [a,b,c]=indices.slice(i,i+3).map(k=>xyz[k]);if((b.z-a.z)*(c.x-a.x)-(b.x-a.x)*(c.z-a.z)<0)[indices[i+1],indices[i+2]]=[indices[i+2],indices[i+1]];}
  out.push({id:row.id,vertices,indices});claimed.push({x:loc.acrossM,z:loc.inwardM,radius});
 }
 return out;
}
