import type {Geometry} from "./geometry-core.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M,wrapSourceX} from "./planet.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {LocalRenderFrame} from "./render-frame.ts";
import type {Tile} from "./world.ts";
import type {ServiceEntrance} from "./settlement-service-entrance.ts";

/** Wall-mounted public name plates only. Open markets, house/shop awnings and
 * street-junction directions need independent actual support/route proofs. */
export const PUBLIC_SIGN_LIMIT=8, PUBLIC_SIGN_RANGE_M=24, PUBLIC_SIGN_WIDTH_M=2.4, PUBLIC_SIGN_HEIGHT_M=.60;
export const PUBLIC_SIGN_ATLAS_WIDTH=512,PUBLIC_SIGN_ATLAS_HEIGHT=256;
export const PUBLIC_SIGN_ATLAS_BYTES=PUBLIC_SIGN_ATLAS_WIDTH*PUBLIC_SIGN_ATLAS_HEIGHT*4;
export const PUBLIC_SIGN_BATCH_BYTES=PUBLIC_SIGN_ATLAS_BYTES+32*1024;
const wallServices=new Set(["inn","blacksmith","butcher","guard-office","farmstead","headman","merchant"]);
type Feature=Readonly<{kind:string;code:string;name?:string;service?:string;label?:string;ownerId?:string;x:number;y:number;z:number;yawRad?:number;widthM?:number;depthM?:number;entranceX?:number;entranceZ?:number;serviceEntrance?:ServiceEntrance;fpsSupplement?:boolean}>;
export type PublicSign=Readonly<{id:string;owner:string;seed:string;tileKey:string;serial:number;name:string;role:string;x:number;y:number;z:number;yaw:number;width:number;height:number;wallIndex:number}>;
type Stock=Pick<Geometry,"positions"|"indices">;
function footprintPoint(f:Feature){
 const yaw=f.yawRad, u=sourceUnitsPerMetreAt(f.z);
 if(yaw===undefined||![f.x,f.y,f.z,yaw,f.widthM,f.depthM,f.entranceX,f.entranceZ].every(Number.isFinite)||!f.widthM||!f.depthM)return;
 if(f.kind==="service"&&f.service&&wallServices.has(f.service)&&f.serviceEntrance){
  const e=f.serviceEntrance;if(![e.x,e.z,e.wallYaw,e.width,e.height].every(Number.isFinite)||e.width<.75||e.height<1.9)return;
  // The native entry coordinate, not a new place marker or projected street.
  return {x:f.entranceX!,z:f.entranceZ!,yaw:yaw+e.wallYaw,doorTop:e.height};
 }
 if(f.kind==="keep"&&f.code.endsWith("/PLOT/KEEP")){
  const c=Math.cos(yaw),s=Math.sin(yaw),dx=wrapSourceX(f.entranceX!-f.x)/u.x,dz=(f.entranceZ!-f.z)/u.z;
  const a=dx*c-dz*s,front=dx*s+dz*c,b=f.depthM/2;
  if(Math.abs(a)>2.2||front<b-.5||front>b+.05)return;
  return {x:wrapSourceX(f.x+(a*c+b*s)*u.x),z:f.z+(-a*s+b*c)*u.z,yaw,doorTop:2.35};
 }
}
type P=readonly [number,number,number];
/** Exact positive-area native wall quad support, not just a footprint guess.
 * Require adjacent, coplanar native triangle pairs forming axis-aligned
 * rectangular surfaces whose union contains the entire panel + a .03 m margin. */
function wallQuad(g:Stock,frame:LocalRenderFrame,anchor:{x:number;z:number;yaw:number},centreY:number,width:number,height:number){
 const u=sourceUnitsPerMetreAt(anchor.z),c=Math.cos(anchor.yaw),s=Math.sin(anchor.yaw),origin=frame.sourceToRender(anchor.x,anchor.z,centreY),
  side=frame.sourceToRender(wrapSourceX(anchor.x+c*u.x),anchor.z-s*u.z,centreY),out=frame.sourceToRender(wrapSourceX(anchor.x+s*u.x),anchor.z+c*u.z,centreY);
 const ax=(side.x-origin.x)*M,az=(side.z-origin.z)*M,ox=(out.x-origin.x)*M,oz=(out.z-origin.z)*M;
 const an=Math.hypot(ax,az),on=Math.hypot(ox,oz);if(an<.95||an>1.05||on<.95||on>1.05)return;
 const point=(id:number):P=>{const x=(g.positions[id*3]-origin.x)*M,z=(g.positions[id*3+2]-origin.z)*M;
   return [(x*ax+z*az)/an,(g.positions[id*3+1]-origin.y)*M,(x*ox+z*oz)/on];};
 const margin=.03,flat=.025,close=(a:number,b:number)=>Math.abs(a-b)<.025;
 const target={l:-width/2-margin,r:width/2+margin,b:-height/2-margin,t:height/2+margin};
 const rects:{l:number;r:number;b:number;t:number;index:number}[]=[];
 const area=(a:P,b:P,c:P)=>Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))*.5;
 for(let i=0;i+5<g.indices.length;i+=3){
  const q=[0,1,2,3,4,5].map(j=>point(g.indices[i+j]));if(!q.every(v=>v.every(Number.isFinite)&&Math.abs(v[2])<flat))continue;
  const l=Math.min(...q.map(v=>v[0])),r=Math.max(...q.map(v=>v[0])),b=Math.min(...q.map(v=>v[1])),t=Math.max(...q.map(v=>v[1]));
  if(l>=target.r||r<=target.l||b>=target.t||t<=target.b)continue;
  if(!q.every(v=>(close(v[0],l)||close(v[0],r))&&(close(v[1],b)||close(v[1],t))))continue;
  const corners=new Set(q.map(v=>(close(v[0],l)?"L":"R")+(close(v[1],b)?"B":"T")));
  if(corners.size!==4)continue;
  if(Math.abs(area(q[0],q[1],q[2])+area(q[3],q[4],q[5])-(r-l)*(t-b))>.025)continue;
  if(l<=target.l&&r>=target.r&&b<=target.b&&t>=target.t)return i;
  rects.push({l:Math.max(l,target.l),r:Math.min(r,target.r),b:Math.max(b,target.b),t:Math.min(t,target.t),index:i});
 }
 // Sweep the exact clipped axis-aligned rectangles. Adjacent wall bands may
 // cover one sign (e.g. lintel plus jambs), but any aperture/gap fails closed.
 if(!rects.length)return;
 const xs=[...new Set([target.l,target.r,...rects.flatMap(q=>[q.l,q.r])])].sort((a,b)=>a-b);
 for(let j=1;j<xs.length;j++){
   if(xs[j]-xs[j-1]<.001)continue;
   const mid=(xs[j]+xs[j-1])/2,spans=rects.filter(q=>q.l<=mid&&q.r>=mid).sort((a,b)=>a.b-b.b);
   let high=target.b;for(const q of spans){if(q.b>high+.001)break;high=Math.max(high,q.t);}
   if(high<target.t-.001)return;
 }
 return rects[0].index;
}
/** The caller owns current native tile/worker serial; no sign on absent
 * support, decorative FPS supplement, distant proxy, private building or
 * an invented role/name. */
export function nativePublicBuildingSigns(seed:string,tile:Tile,serial:number,features:readonly Feature[],structures:Stock):readonly PublicSign[]{
 if(tile.size!==2||!tile.key.startsWith(seed+"/PLANET/")||!Number.isSafeInteger(serial)||serial<=0||structures.indices.length>120000)return [];
 const frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2),out:PublicSign[]=[];
 for(const f of features){
  if(out.length>=8)break;
  if(f.fpsSupplement||!f.code.startsWith(seed+"/")||!f.name||f.name.length>64||f.name.trim()!==f.name||!f.label||f.x<tile.minX||f.x>=tile.minX+tile.size||f.z<tile.minZ||f.z>=tile.minZ+tile.size)continue;
  const role=f.kind==="keep"?"keep":f.kind==="service"?f.service:undefined;
  if(!role||f.label!==role)continue;
  const anchor=footprintPoint(f);if(!anchor)continue;
  for(const y of [anchor.doorTop+.80,anchor.doorTop+1.15,anchor.doorTop+.45]){
   const wallIndex=wallQuad(structures,frame,anchor,f.y+y,PUBLIC_SIGN_WIDTH_M,PUBLIC_SIGN_HEIGHT_M);
   if(wallIndex===undefined)continue;
   out.push({id:JSON.stringify([seed,f.code,"public-wall-name-v1"]),owner:f.code,seed,tileKey:tile.key,serial,name:f.name,role,x:anchor.x,y:f.y+y,z:anchor.z,yaw:anchor.yaw,width:PUBLIC_SIGN_WIDTH_M,height:PUBLIC_SIGN_HEIGHT_M,wallIndex});break;
  }
 }
 return out;
}
export function selectPublicSigns(rows:readonly PublicSign[],viewer:Readonly<{x:number;z:number}>,previous:ReadonlySet<string>=new Set()):readonly PublicSign[]{
 const unique=new Map<string,{row:PublicSign;score:number}>();
 for(const row of rows){
   const u=sourceUnitsPerMetreAt(row.z),dx=wrapSourceX(viewer.x-row.x)/u.x,dz=(viewer.z-row.z)/u.z,d=Math.hypot(dx,dz);
   if(!Number.isFinite(d)||d>PUBLIC_SIGN_RANGE_M||dx*Math.sin(row.yaw)+dz*Math.cos(row.yaw)<.5)continue;
   const old=unique.get(row.id);if(old&&old.row.serial>=row.serial)continue;
   unique.set(row.id,{row,score:d-(previous.has(row.id)?1.2:0)});
 }
 return [...unique.values()].sort((a,b)=>a.score-b.score||a.row.id.localeCompare(b.row.id)).slice(0,PUBLIC_SIGN_LIMIT).map(r=>r.row).sort((a,b)=>a.id.localeCompare(b.id));
}

export const SIGN_CELL_W=256,SIGN_CELL_H=64;
export function publicSignGeometry(rows:readonly PublicSign[],frame:LocalRenderFrame){
  const positions:number[]=[],normals:number[]=[],uvs:number[]=[],indices:number[]=[];
  for(const [i,row] of rows.slice(0,PUBLIC_SIGN_LIMIT).entries()){
   const u=sourceUnitsPerMetreAt(row.z),c=Math.cos(row.yaw),s=Math.sin(row.yaw),l=-row.width/2,r=row.width/2,b=-row.height/2,t=row.height/2;
   const point=(x:number,y:number,z:number)=>frame.sourceToRender(wrapSourceX(row.x+(x*c+z*s)*u.x),row.z+(-x*s+z*c)*u.z,row.y+y);
   const q=(vertices:readonly (readonly[number,number,number])[],normal:readonly[number,number,number],front:boolean)=>{
    const k=positions.length/3,ux=(i%2)*SIGN_CELL_W,uy=Math.floor(i/2)*SIGN_CELL_H;
    const UV=front?[[ux+1,uy+SIGN_CELL_H-1],[ux+SIGN_CELL_W-1,uy+SIGN_CELL_H-1],[ux+SIGN_CELL_W-1,uy+1],[ux+1,uy+1]]:[[ux+3,uy+4],[ux+4,uy+4],[ux+4,uy+5],[ux+3,uy+5]];
    vertices.forEach(([x,y,z],j)=>{const p=point(x,y,z);positions.push(p.x,p.y,p.z);normals.push(normal[0]*c+normal[2]*s,normal[1],-normal[0]*s+normal[2]*c);uvs.push(UV[j][0]/PUBLIC_SIGN_ATLAS_WIDTH,UV[j][1]/PUBLIC_SIGN_ATLAS_HEIGHT);});
    indices.push(k,k+1,k+2,k,k+2,k+3);
   };
   // .045m wall-backed panel has a front and four shallow side edges.
   // It never extends into reachable shoulder/head space below the doorway.
   const n=.006,f=.051;
   q([[l,b,f],[r,b,f],[r,t,f],[l,t,f]],[0,0,1],true);
   q([[l,b,n],[l,b,f],[l,t,f],[l,t,n]],[-1,0,0],false);
   q([[r,b,f],[r,b,n],[r,t,n],[r,t,f]],[1,0,0],false);
   q([[l,t,f],[r,t,f],[r,t,n],[l,t,n]],[0,1,0],false);
   q([[l,b,n],[r,b,n],[r,b,f],[l,b,f]],[0,-1,0],false);
  }
 return {positions,normals,uvs,indices};
}
