import type {Geometry} from "./geometry-core.ts";

type Owner=Readonly<{id:string;key:string;serial:number}>;
/** The caller first proves the installed draw's live tile and aperture source.
 * An opened exterior leaf alone doesn't mean the eye is inside the shell. */
export function interiorWindowViewOwner(installed:Owner|undefined,opened:(Owner&{readonly frame:unknown})|undefined,frame:unknown,
 local:Readonly<{acrossM:number;inwardM:number;aboveFloorM:number}>|undefined,
 room:readonly [number,number,number,number]|undefined,ceilingM:number|undefined):Owner|undefined{
 if(!installed||!opened||!frame||opened.frame!==frame||opened.key!==installed.key||opened.id!==installed.id||
    opened.serial!==installed.serial||!local||!room||ceilingM===undefined)return;
 const [l,n,r,f]=room,p=local;
 if(![l,n,r,f,ceilingM,p.acrossM,p.inwardM,p.aboveFloorM].every(Number.isFinite)||l>=r||n>=f||ceilingM<=0)return;
 if(p.acrossM>l&&p.acrossM<r&&p.inwardM>n&&p.inwardM<f&&p.aboveFloorM>0&&p.aboveFloorM<ceilingM)return installed;
}
const outwardOnly=new WeakMap<Geometry,Geometry|null>();
/** Existing authenticated per-building WINDOW SPILL geometry consists of
 * upright aperture light fans and nonvertical exterior wedges. Classify the
 * emitted planes by actual geometric normals AND vertex cross-products.
 * Never inspect the generic solid facade, lamp glow, glass or collision.
 * Fail back to the original mesh if the emitted partition is unrecognized. */
export function outwardWindowSpill(g:Geometry):Geometry{
 const cached=outwardOnly.get(g);if(cached!==undefined)return cached??g;
 function refuse(){outwardOnly.set(g,null);return g;}
 const {positions:p,normals:n,indices:i}=g,count=p.length/3;
 if(!Number.isInteger(count)||n.length!==p.length||i.length%3!==0||i.length===0)return refuse();
 const kept:number[]=[];let upright=0;
 for(let t=0;t<i.length;t+=3){
  const a=i[t]*3,b=i[t+1]*3,c=i[t+2]*3;
  if(a>=p.length||b>=p.length||c>=p.length)return refuse();
  const ux=p[b]-p[a],uy=p[b+1]-p[a+1],uz=p[b+2]-p[a+2],
    vx=p[c]-p[a],vy=p[c+1]-p[a+1],vz=p[c+2]-p[a+2],
    nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx,len=Math.hypot(nx,ny,nz);
  if(!Number.isFinite(len)||len<=1e-12)return refuse();
  // The builder computes normals before Float32 conversion. Independent
  // position tolerance accommodates that conversion with rotated façades.
  const horizontal=Math.abs(ny)<=len*1e-4;
  const nativeNormal=[a,b,c].every(k=>Number.isFinite(n[k])&&Number.isFinite(n[k+1])&&Number.isFinite(n[k+2])&&
    Math.abs(Math.hypot(n[k],n[k+1],n[k+2])-1)<1e-4&&Math.abs(n[k+1])<1e-6);
  if(horizontal!==nativeNormal)return refuse();
  if(horizontal)upright++;else kept.push(i[t],i[t+1],i[t+2]);
 }
 // Known emitted shape: each aperture has four upright fan triangles and
 // twelve outward triangles. This validates family membership, not order.
 if(!upright||upright%4!==0||kept.length!==upright*9)return refuse();
 const filtered={...g,indices:Uint32Array.from(kept)};
 outwardOnly.set(g,filtered);return filtered;
}
