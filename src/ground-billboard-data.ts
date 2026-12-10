import type {HeroGroundCover} from "./hero-ground-cover.ts";
import type {Tile} from "./world.ts";
export type BillboardRoot=HeroGroundCover&{rgb:readonly [number,number,number];wideGrassSafe?:boolean};
export type BillboardGround={positions:Float32Array;indices:Uint32Array;colors:Uint8Array};
const terrainLinear=Float32Array.from({length:256},(_,v)=>(v/255)**2.2);
/** Match the terrain material’s linear-light interpolation, then return display RGB.
 * Sample the composed terrain triangle facing the root, rather than a
 * hand-selected green. Mesh X/Z are patch-relative source units. */
export function paletteBillboardRoots(plants:readonly BillboardRoot[],tile:Tile,g:BillboardGround,
  project?:(root:BillboardRoot)=>readonly [number,number],yMetres=1){
 const {positions:p,indices:i,colors:c}=g,x0=tile.minX+tile.size/2,z0=tile.minZ+tile.size/2;
 if(i.length/3>1600)return {roots:plants,sampled:0};
 let sampled=0;
 const roots=plants.map(root=>{
  const [x,z]=project?project(root):[root.x-x0,root.z-z0];
  let best=Infinity, rgb=root.rgb;
  for(let n=0;n<i.length;n+=3){
   const a=i[n]*3,b=i[n+1]*3,d=i[n+2]*3;
   if(x<Math.min(p[a],p[b],p[d])-1e-7||x>Math.max(p[a],p[b],p[d])+1e-7||
     z<Math.min(p[a+2],p[b+2],p[d+2])-1e-7||z>Math.max(p[a+2],p[b+2],p[d+2])+1e-7)continue;
   const den=(p[b+2]-p[d+2])*(p[a]-p[d])+(p[d]-p[b])*(p[a+2]-p[d+2]);
   if(Math.abs(den)<1e-16)continue;
   const u=((p[b+2]-p[d+2])*(x-p[d])+(p[d]-p[b])*(z-p[d+2]))/den,
      v=((p[d+2]-p[a+2])*(x-p[d])+(p[a]-p[d])*(z-p[d+2]))/den,w=1-u-v;
   if(Math.min(u,v,w)<-1e-6)continue;
   const dy=Math.abs((u*p[a+1]+v*p[b+1]+w*p[d+1])*yMetres-root.y);
   if(dy>=best)continue;
   best=dy;
   rgb=[0,1,2].map(k=>Math.round(255*Math.max(0,u*terrainLinear[c[i[n]*4+k]]+v*terrainLinear[c[i[n+1]*4+k]]+w*terrainLinear[c[i[n+2]*4+k]])**(1/2.2))) as [number,number,number];
  }
  if(best<.10){sampled++;return {...root,rgb};}
  return root;
 });
 return {roots,sampled};
}
export function billboardRisingAxis(up:readonly [number,number,number]){
 const y=Math.max(.12,up[1]), d=Math.hypot(up[0],y,up[2])||1;
 return [up[0]/d,y/d,up[2]/d] as const;
}

/** Renderer dimensions in metres. Placement and GPU batch use the same values. */
export function billboardCardDimensions(plant:Pick<BillboardRoot,"kind"|"radiusM"|"heightM">){
 const shrub=plant.kind==="shrub";
 return {width:plant.radiusM*(shrub?1.65:1.82),height:plant.heightM*(shrub?1.1:1.45)};
}
/** Bound any camera-facing corner including maximum gust. A horizontal
 * corner cannot exceed the 2D card diagonal; add a small overlap margin. */
export function billboardGuardRadius(plant:Pick<BillboardRoot,"kind"|"radiusM"|"heightM">){
 const {width,height}=billboardCardDimensions(plant);
 return Math.hypot(width*.5+height*.105,Math.max(height,width*1.04))+.10;
}


// 15,000 cards × 4 vertices remains below the unsigned short index limit.
export const BILLBOARD_BASE_CARD_LIMIT=12_000;
export const BILLBOARD_CARD_CAP=15_000;
export const BILLBOARD_STAGING_BYTES_PER_CARD=188;

/** Keep previous card slots and shrubs; add only certified surplus grass. */
export function selectBillboardCards<T extends Pick<BillboardRoot,"kind"|"wideGrassSafe">>(slots:readonly T[]):T[]{
 const roots=slots.slice(0,BILLBOARD_BASE_CARD_LIMIT);
 const more=Math.min(BILLBOARD_CARD_CAP-roots.length,Math.round(roots.filter(r=>r.kind==="grass").length*.25));
 for(let i=BILLBOARD_BASE_CARD_LIMIT,added=0;i<slots.length&&added<more;i++){
  const r=slots[i];
  if(r.kind==="grass"&&r.wideGrassSafe){roots.push(r);added++;}
 }
 return roots;
}

export function wideGrassGuardRadius(plant:Pick<BillboardRoot,"kind"|"radiusM"|"heightM">){
 const {width,height}=billboardCardDimensions(plant);
 const w=Math.max(.90,Math.min(1.25,width*.62));
 const h=Math.max(.20,Math.min(.35,height*.5));
 // The in-plane turn preserves the card diagonal.
 return Math.hypot(w+h*.105,Math.max(h,w*.78))+.10;
}
