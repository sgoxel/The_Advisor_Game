/** Decorative footprint checks only; do not feed these into simulation,
 * terrain generation, collision layers or wildlife receipts. */
import {roads,nearbyPlaces,roadDistanceAt,type Road} from "./geography.ts";
import {roadWidthM} from "./road-dimensions.ts";
import {canonicalRoadBucketCells,canonicalRoadBucketX} from "./road-spatial-index.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M,SOURCE_PRESENTATION_WIDTH,wrapSourceX} from "./planet.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {featuresFor,finalSurfaceAt,type Tile} from "./world.ts";
import {settlementExteriorFor,type SettlementPoint} from "./settlement-exterior.ts";
import {naturalSurfaceAt} from "./hydrology.ts";
import {nearbyWilderness} from "./wilderness.ts";

const size=256;
const roadIndex=new Map<string,Road[]>();
let indexed=false;
function index(){
 if(indexed)return;
 indexed=true;
 for(const road of roads)for(const [x,z] of canonicalRoadBucketCells(road,size,8,SOURCE_PRESENTATION_WIDTH)){
  const k=x+"/"+z, list=roadIndex.get(k)??[];list.push(road);roadIndex.set(k,list);
 }
}

/** Reuse exact canonical polylines and carriageways; finite scope is a
 * search bound, not a replacement world road network. */
function nearbyCarriageways(tile:Tile){
 index();
 const x=Math.floor(wrapSourceX(tile.minX+tile.size/2)/size),z=Math.floor((tile.minZ+tile.size/2)/size);
 const out=new Set<Road>();
 for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)
  for(const r of roadIndex.get(canonicalRoadBucketX(x+i,size,SOURCE_PRESENTATION_WIDTH)+"/"+(z+j))??[])out.add(r);
 return [...out];
}
function distanceM(x:number,z:number,a:SettlementPoint,b:SettlementPoint){
 const m=sourceUnitsPerMetreAt(z), ax=wrapSourceX(a.x-x)/m.x,az=(a.z-z)/m.z,
   dx=wrapSourceX(b.x-a.x)/m.x,dz=(b.z-a.z)/m.z;
 const t=Math.max(0,Math.min(1,-(ax*dx+az*dz)/(dx*dx+dz*dz||1)));
 return Math.hypot(ax+dx*t,az+dz*t);
}
export function makeBillboardPlacementGuard(tile:Tile){
 const cx=tile.minX+tile.size/2,cz=tile.minZ+tile.size/2;
 const carri=nearbyCarriageways(tile);
 const sites=nearbyWilderness(cx,cz,tile.size+8,24).filter(f=>!["forest","lake","waterfall","hill"].includes(f.kind)&&!(f.kind==="cliff"&&f.code.includes("/COUNTRYSIDE/")));
 const blocked=(x:number,z:number,pad:number)=>{
  for(const road of carri){
   const edge=(pad+roadWidthM(road)/2)/M;
   if(roadDistanceAt(x,z,road,edge)<=edge)return true;
  }
  for(const site of sites){
   const u=sourceUnitsPerMetreAt(site.z);
   if(Math.hypot(wrapSourceX(x-site.x)/u.x,(z-site.z)/u.z)<site.radiusM+pad)return true;
  }
  return false;
 };
 const plans=nearbyPlaces(cx,cz).filter(p=>{
  const u=sourceUnitsPerMetreAt(p.z);
  return Math.hypot(wrapSourceX(p.x-cx)/u.x,(p.z-cz)/u.z)<(p.kind==="city"?1590:610);
 }).map(p=>({p,plan:settlementExteriorFor(p)}));
 if(!plans.length)return {blocked};
 const structs=featuresFor({...tile,minX:tile.minX-4,minZ:tile.minZ-4,size:tile.size+8});
 const footprints: {x:number;z:number;rot:number;halfW:number;halfD:number;buffer:number}[]=[];
 for(const f of structs){
  if(["tree","rock","street","roadside-tree"].includes(f.kind))continue;
  const scale=sourceUnitsPerMetreAt(f.z).z,
   standin=f.kind==="keep"?72:f.kind==="well"?7:f.kind==="guard-post"?5:
     f.kind==="gate"?16:f.kind==="street-joint"?11:f.kind==="park"||f.kind==="field"?60:8,
   w=f.widthM??(f.footprintWidth===undefined?standin:f.footprintWidth/scale),
   d=f.depthM??(f.footprintDepth===undefined?standin:f.footprintDepth/scale);
  if(![w,d,f.x,f.z,f.yawRad??0].every(Number.isFinite)||w<=0||d<=0)
   return {blocked,settlementCoverAt:()=>false};
  footprints.push({x:f.x,z:f.z,rot:f.yawRad??0,halfW:w/2,halfD:d/2,
   buffer:f.shop||f.service==="inn"?6:f.kind==="residence"||f.kind==="service"?1.2:.6});
 }
 const streets=plans.flatMap(({plan})=>plan.streets.flatMap(s=>
   s.points.slice(1).map((b,i)=>({a:s.points[i],b,r:s.width*M/2+2.3}))));
 return {blocked,settlementCoverAt(x:number,z:number,pad:number){
  const s=finalSurfaceAt(x,z),ground=naturalSurfaceAt(x,z);
  if(pad<0||pad>3.3||ground.vegetationDensityScale<=0||!["Meadow","Island meadow","Woodland","Riverbank"].includes(ground.material)||
    s.groundMaterial!=="Settlement"||s.water.kind!=="none"||s.traversal!=="open"||s.deckHeight!==null||
    !plans.some(({p})=>s.reservedUse===p.code&&s.contributingModifierIds.length===1&&s.contributingModifierIds[0]===p.code+"/PAD"))return false;
  if(blocked(x,z,pad+2.3)||streets.some(s=>distanceM(x,z,s.a,s.b)<=s.r+pad))return false;
  for(const q of footprints){
   const m=sourceUnitsPerMetreAt(q.z),dx=wrapSourceX(x-q.x)/m.x,dz=(z-q.z)/m.z,
    co=Math.cos(q.rot),si=Math.sin(q.rot),margin=q.buffer+pad;
   if(Math.abs(dx*co-dz*si)<=q.halfW+margin&&Math.abs(dx*si+dz*co)<=q.halfD+margin)return false;
  }
  return true;
 }};
}
