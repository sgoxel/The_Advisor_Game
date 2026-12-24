import type {featuresFor,Tile} from "./world.ts";
import {CAFE_SERVING_LIMITS,type CafeServingKind} from "./cafe-serving-art.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE,wrapSourceX} from "./planet.ts";

export const SLEEPY_CAT_SEED="ADVISOR-0126-ALDERWICK";
export const SLEEPY_CAT_OWNER=SLEEPY_CAT_SEED+"/v5/F/0/0/1/"+SLEEPY_CAT_SEED+"/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/1/RESIDENCE/131";
export const SLEEPY_CAT_TILE=SLEEPY_CAT_SEED+"/PLANET/v5/F1/L21/1602380/610600/PATCH";
export const CAFE_SERVING_RADIUS_M=24;
const MAX_PROOF_FACES=8000,TOP=.75,EPS=.001,MARGIN=.01;
const slots=[
 {key:"left/oat-loaf",x:-1.8,z:6.3,hx:.23,hz:.15,kind:"oat-loaf"},
 {key:"middle/cut-cheese",x:1.4,z:6.3,hx:.20,hz:.15,kind:"cut-cheese"},
] as const;
type Owner=ReturnType<typeof featuresFor>[number];
type Mesh=Readonly<{positions:ArrayLike<number>;indices:ArrayLike<number>}>;
type Window=Readonly<{mesh:Mesh;start:number;end:number}>;
type P=Readonly<{x:number;y:number;z:number}>;
type Triangle=readonly [P,P,P];
export type CafeServingReceipt=Readonly<{x:number;y:number;z:number;footY:number;yaw:number;id:string;owner:string;
 art:Readonly<{family:"cafe";kind:CafeServingKind;variant:0}>}>;
const finite=(...x:number[])=>x.every(Number.isFinite);
function checkedWindow(w:Window){
 const {start,end,mesh}=w;
 return Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&start>=0&&end>=start&&end<=mesh.indices.length&&
  start%3===0&&end%3===0&&mesh.positions.length%3===0;
}
export function isSleepyCatFineTile(seed:string,tile:Tile){return seed===SLEEPY_CAT_SEED&&tile.key===SLEEPY_CAT_TILE&&tile.level===17&&tile.size===2;}
const contains=([a,b,c]:Triangle,p:Readonly<{x:number;z:number}>)=>{
 const cross=(a:P,b:P)=>(b.x-a.x)*(p.z-a.z)-(b.z-a.z)*(p.x-a.x);
 const d=(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);
 return d< -1e-9&&Math.max(cross(a,b),cross(b,c),cross(c,a))<=1e-5;
};
function safeLayer(w:Window,visit:(t:Triangle)=>void,local:(x:number,y:number,z:number)=>P){
 const {start,end,mesh}=w;
 const at=(i:number)=>{
  if(!Number.isSafeInteger(i)||i<0||i*3+2>=mesh.positions.length)return;
  const [x,y,z]=[mesh.positions[3*i],mesh.positions[3*i+1],mesh.positions[3*i+2]];
  if(finite(x,y,z))return local(x,y,z);
 };
 for(let i=start;i<end;i+=3){
  const a=at(mesh.indices[i]),b=at(mesh.indices[i+1]),c=at(mesh.indices[i+2]);
  if(!a||!b||!c)return false;
  visit([a,b,c]);
 }
 return true;
}

/** One authenticated café facade only. Both tops must be real emitted faces
 * and their entire padded prop prisms empty of stock mesh. No collider or RNG. */
export function nativeSleepyCatServings(seed:string,tile:Tile,owner:Owner,tableFaces:Window,stock:readonly Mesh[]):readonly CafeServingReceipt[]{
 if(!isSleepyCatFineTile(seed,tile)||owner.code!==SLEEPY_CAT_OWNER||owner.kind!=="residence"||owner.shop!=="cafe"||
   owner.widthM!==8||owner.depthM!==10||owner.variant!==2433757860||owner.fpsSupplement||
   !finite(owner.x,owner.y,owner.z,owner.yawRad??NaN)||!checkedWindow(tableFaces)||!stock.includes(tableFaces.mesh)||stock.length>8)return [];
 const tileX=tile.minX+1,tileZ=tile.minZ+1,u=sourceUnitsPerMetreAt(owner.z),yaw=owner.yawRad!,c=Math.cos(yaw),s=Math.sin(yaw);
 if(!finite(tileX,tileZ,u.x,u.z)||u.x<=0||u.z<=0||owner.x<tile.minX||owner.x>=tile.minX+tile.size||
   owner.z<tile.minZ||owner.z>=tile.minZ+tile.size)return [];
 const w=stock.map(mesh=>({mesh,start:0,end:mesh.indices.length}));
 if(w.some(p=>!checkedWindow(p))||w.reduce((n,p)=>n+p.end/3,0)+((tableFaces.end-tableFaces.start)/3)>MAX_PROOF_FACES)return [];
 const local=(a:number,y:number,b:number):P=>{
  const x=wrapSourceX(tileX+a-owner.x)/u.x,z=(tileZ+b-owner.z)/u.z;
  return {x:x*c-z*s,y:y*SCALE-owner.y,z:x*s+z*c};
 };
 const support=slots.map(q=>[[0,0],[-q.hx,-q.hz],[-q.hx,q.hz],[q.hx,-q.hz],[q.hx,q.hz]]
   .map(([x,z])=>({x:x+q.x,z:z+q.z}))),marked=[0,0];
 if(!safeLayer(tableFaces,t=>{
  if(t.every(p=>Math.abs(p.y-TOP)<EPS))for(const [i,p] of support.entries())for(const [j,q] of p.entries())
   if(contains(t,q))marked[i]|=1<<j;
 },local)||marked.some(n=>n!==31))return [];
 let conflict=false;
 for(const f of w){
  if(!safeLayer(f,t=>{
    const min=(k:keyof P)=>Math.min(t[0][k],t[1][k],t[2][k]),max=(k:keyof P)=>Math.max(t[0][k],t[1][k],t[2][k]);
    if(max("y")<=TOP+EPS||min("y")>=TOP+.21)return;
    conflict||=slots.some(q=>min("x")<=q.x+q.hx+MARGIN&&max("x")>=q.x-q.hx-MARGIN&&
      min("z")<=q.z+q.hz+MARGIN&&max("z")>=q.z-q.hz-MARGIN);
  },local)||conflict)return [];
 }
 // The old parasol passes through x=2.6; no slot is emitted there or in
 // the door axis. Confirm sizes match the surveyed smaller tabletops.
 if(slots.some(q=>Math.abs(q.x)<.9+q.hx||q.x+q.hx>=2.5||
   CAFE_SERVING_LIMITS[q.kind].sizeM[0]>2*q.hx||CAFE_SERVING_LIMITS[q.kind].sizeM[2]>2*q.hz))return [];
 return slots.map(q=>({
  id:JSON.stringify([seed,owner.code,"cafe-tables-v1",q.key]),owner:owner.code,
  x:wrapSourceX(owner.x+(q.x*c+q.z*s)*u.x),z:owner.z+(-q.x*s+q.z*c)*u.z,
  yaw,footY:owner.y+TOP,y:owner.y+TOP+CAFE_SERVING_LIMITS[q.kind].sizeM[1]*.5,
  art:{family:"cafe",kind:q.kind,variant:0},
 }));
}
