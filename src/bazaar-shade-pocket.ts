import type { MarketDressingReceipt } from "./bazaar-themed-dressing.ts";
import type { FinalSurface } from "./final-surface.ts";
import { marketPropRecipe, seededMarketPropRecipe } from "./market-prop-art.ts";
import { sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { CANONICAL_METRES_PER_SOURCE_UNIT as M, wrapSourceX } from "./planet.ts";
import { tileForPosition, type featuresFor, type Tile } from "./world.ts";

type Feature=ReturnType<typeof featuresFor>[number];
type Mesh=Readonly<{indices:ArrayLike<number>;positions:ArrayLike<number>}>;
type Range=readonly [start:number,end:number];
type Vertex=readonly [x:number,z:number,y:number];
type Rect=Readonly<{x0:number;x1:number;z0:number;z1:number}>;
type Here=Readonly<{x:number;z:number}>;
type Input=Readonly<{
 seed:string;owner:Feature;tile:Tile;
 /** Exactly the southern flat emitted by the existing owner platform. */
 deck:Readonly<{mesh:Mesh;range:Range}>;
 /** Complete structure, detail and furnishing layers of the actual owner tile. */
 stock:readonly Mesh[];
 utilities:readonly MarketDressingReceipt[];
 nearby:(x:number,z:number)=>readonly Feature[]|undefined;
 ground:(x:number,z:number)=>FinalSurface;
}>;
const ART="market-umbrella",SLOT="bazaar/verified-rear-shade/v1";
const MAX_TRIANGLES=16_000,MAX_FIXTURES=768,EPS=.002;
const finite=(...values:number[])=>values.every(Number.isFinite);
const overlaps=(a:Rect,b:Rect)=>a.x0<b.x1&&a.x1>b.x0&&a.z0<b.z1&&a.z1>b.z0;
const box=(x:number,z:number,a:number,b:number):Rect=>({x0:x-a,x1:x+a,z0:z-b,z1:z+b});
const rangeValid=(m:Mesh,[a,b]:Range)=>Number.isSafeInteger(a)&&Number.isSafeInteger(b)&&a>=0&&b>=a&&
 b<=m.indices.length&&a%3===0&&b%3===0&&m.positions.length%3===0;
const cross=([ax,az]:Vertex,[bx,bz]:Vertex,[cx,cz]:Vertex)=>(bx-ax)*(cz-az)-(bz-az)*(cx-ax);

/** Existing one-piece rear deck + safe display-only zone; never certify a
 * collision change, a new walkway, a new geometry footprint, or a canopy on a route. */
export function nativeMarketShadePocket(input:Input):MarketDressingReceipt|undefined{
 const {seed,owner:f,tile,deck,stock,utilities,nearby,ground}=input;
 const yaw=f.yawRad,w=f.widthM,d=f.depthM;
 const nativeCode=f.code?.slice(f.code.lastIndexOf(seed+"/"));
 const place=nativeCode?.endsWith("/PLOT/MARKET")?nativeCode.slice(0,-"/PLOT/MARKET".length):undefined;
 if(!seed||!place?.includes("/SETTLEMENT/")||!f.code.startsWith(seed+"/")||f.kind!=="service"||
   f.service!=="market"||!f.ownerId?.startsWith(place+"/RESIDENT/")||f.fpsSupplement||
   w===undefined||d===undefined||yaw===undefined||f.entranceX===undefined||f.entranceZ===undefined||
   !finite(f.x,f.y,f.z,w,d,yaw,f.entranceX,f.entranceZ)||w<24||w>64||d<18||d>50||
   tile.level!==17||tile.size!==2||tileForPosition(f.x,f.z,17).key!==tile.key||
   stock.length!==7||!stock.includes(deck.mesh)||utilities.length>36||
   utilities.some(p=>p.kind===ART)||!rangeValid(deck.mesh,deck.range)||deck.range[1]-deck.range[0]!==6)return;
 const scale=sourceUnitsPerMetreAt(f.z),c=Math.cos(yaw),s=Math.sin(yaw);
 const local=(x:number,z:number):Here=>{
  const a=wrapSourceX(x-f.x)/scale.x,b=(z-f.z)/scale.z;
  return {x:a*c-b*s,z:a*s+b*c};
 };
 const source=(x:number,z:number):Here=>({
  x:wrapSourceX(f.x+(x*c+z*s)*scale.x),z:f.z+(-x*s+z*c)*scale.z,
 });
 const W=w/2,D=d/2,centre={x:0,z:D-2.2},recipe=seededMarketPropRecipe(ART,seed,f.code,0);
 const [hx,hz]=recipe.footprintHalfM,area=box(centre.x,centre.z,hx+recipe.clearanceM,hz+recipe.clearanceM);
 const aisleCentre=-.115*d,aisleSouth=aisleCentre+1.3;
 // Keep the same public central aisle and both ramps, plus the rear perimeter
 // and established service entry rather than treating empty pixels as a slot.
 if(area.x0<-W+1.35||area.x1>W-1.35||area.z0<=.1*d+1.61||area.z1>D-.55)return;
 const entry=local(f.entranceX,f.entranceZ);
 if(overlaps(area,box(entry.x,entry.z,1.55,1.55)))return;
 const ox=tile.minX+tile.size/2,oz=tile.minZ+tile.size/2;
 function triangle(mesh:Mesh,j:number):readonly [Vertex,Vertex,Vertex]|undefined {
  const read=(i:number):Vertex|undefined=>{
   if(!Number.isSafeInteger(i)||i<0||i*3+2>=mesh.positions.length)return;
   const x=mesh.positions[i*3],y=mesh.positions[i*3+1]*M,z=mesh.positions[i*3+2];
   if(!finite(x,y,z))return;
   const a=local(ox+x,oz+z);
   return [a.x,a.z,y];
  };
  const a=read(mesh.indices[j]),b=read(mesh.indices[j+1]),c=read(mesh.indices[j+2]);
  return a&&b&&c?[a,b,c]:undefined;
 }
 const a=triangle(deck.mesh,deck.range[0]),b=triangle(deck.mesh,deck.range[0]+3);
 if(!a||!b)return;
 const top=f.y+.18;
 // Six indexed vertices form two coplanar, upward triangles sharing precisely
 // one rectangle diagonal. Checking all four corners of the reserved bounds
 // then proves continuous support, not just sparse feet on unrelated geometry.
 if(a.concat(b).some(v=>Math.abs(v[2]-top)>EPS)||cross(...a)>=-EPS||cross(...b)>=-EPS)return;
 const corners=[[-W,aisleSouth],[-W,D],[W,aisleSouth],[W,D]] as const;
 const corner=(v:Vertex)=>corners.findIndex(([x,z])=>Math.abs(v[0]-x)<EPS&&Math.abs(v[1]-z)<EPS);
 const labels=[a.map(corner),b.map(corner)];
 if(labels.flat().some(i=>i<0)||new Set(labels.flat()).size!==4||labels.some(i=>new Set(i).size!==3))return;
 const shared=labels[0].filter(i=>labels[1].includes(i));
 if(shared.length!==2||shared[0]+shared[1]!==3||area.z0<=aisleSouth+EPS)return;
 if(stock.reduce((n,m)=>n+m.indices.length/3,0)>MAX_TRIANGLES)return;
 const roofTop=top+recipe.sizeM[1];
 // Also certify a short, ordinary exterior viewing/walking strip. This is not
 // permission to enter the unaltered platform by its intentionally closed flank.
 const walk=box(0,D+2,.85,.80);
 for(const mesh of stock){
  if(!rangeValid(mesh,[0,mesh.indices.length]))return;
  for(let i=0;i<mesh.indices.length;i+=3){
   const t=triangle(mesh,i);if(!t)return;
   const x=t.map(v=>v[0]),z=t.map(v=>v[1]),y=t.map(v=>v[2]);
   const solid={x0:Math.min(...x)-EPS,x1:Math.max(...x)+EPS,z0:Math.min(...z)-EPS,z1:Math.max(...z)+EPS};
   // Existing .182-.190m paving overlays are not above-deck fixtures.
   if((Math.max(...y)>top+.012&&Math.min(...y)<roofTop+.04&&overlaps(solid,area))||
      (Math.max(...y)>f.y+.068&&Math.min(...y)<f.y+1.85&&overlaps(solid,walk)))return;
  }
 }
 for(const row of utilities){
  if(![row.x,row.y,row.z,row.yaw].every(Number.isFinite))return;
  const p=local(row.x,row.z),r=marketPropRecipe(row.kind,row.variant),a=Math.abs(Math.cos(row.yaw-yaw)),b=Math.abs(Math.sin(row.yaw-yaw));
  const [dx,dz]=r.footprintHalfM;
  if(overlaps(area,box(p.x,p.z,a*dx+b*dz+.08,b*dx+a*dz+.08)))return;
 }
 // Bounded native feature ownership veto for paths/fixtures whose centre is
 // owned by a neighbouring worker. Use one native settlement-profile tile
 // around the small pocket, not a network/scene search or extra detail jobs.
 const q=source(0,D),survey=nearby(q.x,q.z);
 if(!survey||survey.length>MAX_FIXTURES||!survey.some(p=>p.code===f.code))return;
 for(const feature of survey){
  if(feature.code===f.code)continue;
  if(!finite(feature.x,feature.z))return;
  const p=local(feature.x,feature.z);
  const road=feature.kind==="street"||feature.kind==="street-joint"||feature.kind==="path";
  const extra=road?(feature.pavementWidth??0)*M:feature.service==="inn"?5:.35;
  const dx=(feature.widthM??(feature.footprintWidth!==undefined?feature.footprintWidth*M:2.6))/2+extra;
  const dz=(feature.depthM??((feature.length??feature.footprintDepth??0)*M||2.6))/2+(road ? .20 : extra);
  if(!finite(dx,dz)||dx<=0||dz<=0)return;
  const angle=(feature.yawRad??0)-yaw,a=Math.abs(Math.cos(angle)),b=Math.abs(Math.sin(angle));
  const obstruction=box(p.x,p.z,dx*a+dz*b,dx*b+dz*a);
  if(overlaps(obstruction,area)||(!road&&overlaps(obstruction,walk)))return;
 }
 for(const x of [walk.x0,0,walk.x1])for(const z of [walk.z0,D+2,walk.z1]){
  const q=source(x,z),g=ground(q.x,q.z);
  if(!g.walkable||g.water.kind!=="none"||g.deckHeight!==null||g.reservedUse!==place||
    !Number.isFinite(g.groundHeight)||Math.abs(g.groundHeight-f.y)>.065)return;
 }
 const pos=source(centre.x,centre.z);
 return {...pos,y:top,yaw:yaw+Math.PI,id:JSON.stringify([seed,f.code,"theme-prop-v1",SLOT]),kind:ART,variant:recipe.variant};
}
