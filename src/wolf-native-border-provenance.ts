import type {Geometry} from "./geometry-core.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE,positionToEnu,sourceToLonLat} from "./planet.ts";
import {tilePatchOrigin} from "./render-frame.ts";
import type {Tile} from "./world.ts";

const EXTRUSION_M=12;
// Provenance comparison on a finest (size-two source-unit) patch's ENU edge,
// NOT a gameplay clearance tolerance. Ordinary terrain faces keep their limits.
const EDGE_ERROR_M=.00015;
const MAX_QUADS=256;
type V={x:number;y:number;z:number};
const isFiniteV=(v:V)=>[v.x,v.y,v.z].every(Number.isFinite);

function extrusion(top:V,bottom:V){
  if(top.x!==bottom.x||top.z!==bottom.z)return false;
  // Writer stores source height in Float32 before ENU conversion, then
  // renders height / SCALE as Float32. Bound both roundings, at this altitude.
  const magnitude=Math.abs(top.y)+EXTRUSION_M;
  const roundBudget=4*Math.max(1,magnitude)*2**-23;
  return Math.abs(top.y-bottom.y-EXTRUSION_M)<=roundBudget;
}

/**
 * Recognize only the natural writer's complete closed *terminal* border
 * extrusion; never classify a face by slope/vertical orientation alone.
 * This requires the actual native worker's natural.replaced provenance.
 * The writer emits physical top and banks first; its terminal skirt quads
 * then use [a,b,B,a,B,A] and the same duplicated edge vertices. If a later
 * surface refinement appended a ribbon, or one edge cannot be proved,
 * return null and keep ALL terrain collision faces conservative.
 */
export function provenRenderBorderStart(tile:Tile,terrain:Geometry,nativeAdaptive:boolean|undefined){
  if(nativeAdaptive!==true||tile.size!==2)return null;
  const p=terrain.positions,idx=terrain.indices,n=p.length/3;
  if(!(p instanceof Float32Array)||!(idx instanceof Uint32Array)||p.length%3||idx.length%3||idx.length<27)return null;
  const coords=(i:number):V=>({x:p[3*i]*SCALE,y:p[3*i+1]*SCALE,z:p[3*i+2]*SCALE});
  const origin=tilePatchOrigin(tile);
  const corner=(dx:number,dz:number)=>{
    const enu=positionToEnu({...sourceToLonLat(tile.minX+dx,tile.minZ+dz),elevation:0},origin);
    return {x:enu.east,z:-enu.north};
  };
  const corners=[corner(0,0),corner(2,0),corner(2,2),corner(0,2)];
  let end=idx.length,closing:number|undefined,priorStart:number|undefined,quads=0;
  const vertices=new Set<number>();
  for(let edge=3;edge>=0;edge--){
    const A=corners[edge],B=corners[(edge+1)%4],
      dx=B.x-A.x,dz=B.z-A.z,L=Math.hypot(dx,dz);
    if(!(L>0))return null;
    const along=(p:V)=>((p.x-A.x)*dx+(p.z-A.z)*dz)/L;
    const across=(p:V)=>Math.abs((p.x-A.x)*dz-(p.z-A.z)*dx)/L;
    let expected=L;
    for(;;){
      if(++quads>MAX_QUADS||end<9)return null;
      const a=idx[end-6],b=idx[end-5],bottomB=idx[end-4],bottomA=idx[end-1];
      if(a!==idx[end-3]||bottomB!==idx[end-2]||new Set([a,b,bottomA,bottomB]).size!==4||
        Math.max(a,b,bottomA,bottomB)>=n)return null;
      if(priorStart!==undefined&&b!==priorStart)return null;
      if(closing===undefined)closing=b;
      const u=coords(a),v=coords(b),s=coords(bottomA),t=coords(bottomB);
      if(![u,v,s,t].every(isFiniteV)||!extrusion(u,s)||!extrusion(v,t))return null;
      const m=along(u),k=along(v);
      if(across(u)>EDGE_ERROR_M||across(v)>EDGE_ERROR_M||Math.abs(k-expected)>EDGE_ERROR_M||
        m < -EDGE_ERROR_M||m>=k-EDGE_ERROR_M||
        Math.hypot(u.x-v.x,u.z-v.z)<=EDGE_ERROR_M)return null;
      for(const i of [a,b,bottomA,bottomB])vertices.add(i);
      end-=6;priorStart=a;expected=m;
      if(Math.abs(m)<=EDGE_ERROR_M)break;
    }
  }
  if(priorStart!==closing||quads<4||end<3)return null;
  // The natural writer allocates independently indexed vertices for the
  // skirt group; any sharing with earlier indexed physical geometry makes
  // this proof ambiguous (including unusual clipped lake-bank seams).
  for(let i=0;i<end;i++)if(idx[i]>=n||vertices.has(idx[i]))return null;
  const firstExtra=Math.min(...vertices);
  for(let i=0;i<end;i++)if(idx[i]>=firstExtra)return null;
  return end;
}
