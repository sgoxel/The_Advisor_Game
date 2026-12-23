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


type NearbySign=Here&Readonly<{model:Readonly<{kind:string}>}>;
type FinishInput=Input&Readonly<{
 /** Existing tile-owned sign rows; use native owner lookup for other civic verges. */
 presentSigns:readonly NearbySign[];
 roleSurvey:(x:number,z:number)=>readonly Feature[]|undefined;
 civicVerge:(street:Feature)=>readonly NearbySign[]|undefined;
}>;
const SIGN="street-sign",MERCHANT_SLOT="bazaar-back/1/0/0",ROLE_GAP=6;
export const MERCHANT_SIGN_SURVEY_M=32;
type MerchantFinish=Readonly<{shade?:MarketDressingReceipt;sign?:MarketDressingReceipt}>;

/** Pilot one merchant sign only where the same installed owner has already
 * certified its whole southern deck and the original end basket exists.
 * This held slot replaces one receipt; no extra placement is introduced. */
export function nativeMarketFinish(input:FinishInput):MerchantFinish{
 const shade=nativeMarketShadePocket(input);
 if(!shade)return {};
 const sign=nativeMerchantSign(input,shade);
 return sign?{shade,sign}:{shade};
}

function nativeMerchantSign(input:FinishInput,shade:MarketDressingReceipt):MarketDressingReceipt|undefined{
 const {seed,owner:f,tile,stock,utilities,roleSurvey,ground,presentSigns,civicVerge}=input;
 const yaw=f.yawRad!,w=f.widthM!,d=f.depthM!,W=w/2,D=d/2;
 const id=JSON.stringify([seed,f.code,"theme-prop-v1",MERCHANT_SLOT]);
 const base=utilities.find(r=>r.id===id);
 if(!base||base.kind!=="woven-basket"||utilities.filter(r=>r.id===id).length!==1||
   utilities.some(r=>r.kind===SIGN)||presentSigns.length>72)return;
 const u=sourceUnitsPerMetreAt(f.z),c=Math.cos(yaw),s=Math.sin(yaw);
 const local=(x:number,z:number):Here=>{
  const a=wrapSourceX(x-f.x)/u.x,b=(z-f.z)/u.z;
  return {x:a*c-b*s,z:a*s+b*c};
 };
 const source=(x:number,z:number):Here=>({
  x:wrapSourceX(f.x+(x*c+z*s)*u.x),z:f.z+(-x*s+z*c)*u.z,
 });
 const p=local(base.x,base.z),pitch=3.3,count=Math.floor((w-2)/pitch);
 const expectedX=-(count-1)*pitch/2-.52,expectedZ=.1*d+2.2;
 if(!finite(p.x,p.z,base.y,base.yaw)||Math.abs(p.x-expectedX)>.18+EPS||
   Math.abs(p.z-expectedZ)>EPS||Math.abs(base.y-(shade.y+.01))>EPS||
   Math.abs(Math.sin((base.yaw-yaw-Math.PI)*.5))>EPS)return;
 const art=marketPropRecipe(SIGN,base.variant),[hx,hz]=art.footprintHalfM;
 if(!art.contexts.includes("market-frontage"))return;
 const area=box(p.x,p.z,hx+art.clearanceM,hz+art.clearanceM);
 // The admitted shade proves the entire continuous southern quad. The reserved
 // lane envelope includes the stalls/awnings, circulation, ramps and end strips.
 if(area.x0<=-W+1.35||area.x1>=W-1.35||area.z0<=.1*d+1.61+EPS||area.z1>=D-.55)return;
 const entry=local(f.entranceX!,f.entranceZ!);
 if(overlaps(area,box(entry.x,entry.z,1.55,1.55)))return;
 const walk={x0:-W-2.55,x1:-W-1.05,z0:-.115*d-.45,z1:1.40};
 const stockTop=shade.y,roof=stockTop+art.sizeM[1],ox=tile.minX+tile.size*.5,oz=tile.minZ+tile.size*.5;
 // Stock indices/finite triangle inputs and the deck range were validated by
 // shade admission; take a conservative axis-aligned bound of actual triangles
 // in the local market frame, including surfaces owned by nearby fixtures.
 for(const mesh of stock)for(let i=0;i<mesh.indices.length;i+=3){
  const v=[0,1,2].map(j=>mesh.indices[i+j]*3),y=v.map(j=>mesh.positions[j+1]*M);
  const low=Math.min(...y),high=Math.max(...y);
  if(high<=f.y+.068||low>=Math.max(roof+.04,f.y+1.85))continue;
  const q=v.map(j=>local(ox+mesh.positions[j],oz+mesh.positions[j+2]));
  const solid={x0:Math.min(...q.map(p=>p.x))-EPS,x1:Math.max(...q.map(p=>p.x))+EPS,
    z0:Math.min(...q.map(p=>p.z))-EPS,z1:Math.max(...q.map(p=>p.z))+EPS};
  if((high>stockTop+.012&&low<roof+.04&&overlaps(solid,area))||
     (low<f.y+1.85&&overlaps(solid,walk)))return;
 }
 for(const row of [...utilities,shade]){
  if(row===base)continue;
  const q=local(row.x,row.z),r=marketPropRecipe(row.kind,row.variant),a=Math.abs(Math.cos(row.yaw-yaw)),b=Math.abs(Math.sin(row.yaw-yaw));
  const [dx,dz]=r.footprintHalfM;
  if(overlaps(area,box(q.x,q.z,a*dx+b*dz+.08,b*dx+a*dz+.08)))return;
 }
 // Full static settlement-profile survey around the existing slot, not the
 // camera/worker readiness. A path may emit a street sign from beyond this
 // tile, and a plaza can emit its own notice: preserve both logical roles.
 const survey=roleSurvey(base.x,base.z);
 if(!survey||survey.length>MAX_FIXTURES||survey.filter(q=>q.code===f.code).length!==1)return;
 const expanded=box(p.x,p.z,hx+art.clearanceM+ROLE_GAP,hz+art.clearanceM+ROLE_GAP);
 const nearSign=(row:NearbySign)=>{
  const q=local(row.x,row.z);
  return row.model.kind===SIGN&&(!finite(q.x,q.z)||overlaps(expanded,box(q.x,q.z,.55,.55)));
 };
 if(presentSigns.some(nearSign))return;
 const streets:Feature[]=[];
 for(const f2 of survey){
  if(f2.code===f.code)continue;
  if(!finite(f2.x,f2.z,f2.yawRad??0))return;
  const q=local(f2.x,f2.z),road=f2.kind==="street"||f2.kind==="street-joint"||f2.kind==="path";
  const halfW=(f2.widthM??(f2.footprintWidth!==undefined?f2.footprintWidth*M:2.6))*.5;
  const halfD=(f2.depthM??((f2.length??f2.footprintDepth??0)*M||2.6))*.5;
  const pad=road?(f2.pavementWidth??0)*M:f2.service==="inn"?5:.35;
  const a=Math.abs(Math.cos((f2.yawRad??0)-yaw)),b=Math.abs(Math.sin((f2.yawRad??0)-yaw));
  const footprint=(dw:number,dd:number)=>box(q.x,q.z,
   (halfW+dw)*a+(halfD+dd)*b,(halfW+dw)*b+(halfD+dd)*a);
  if(!finite(halfW,halfD,pad)||halfW<=0||halfD<=0||
    overlaps(footprint(pad,road ? .20 : pad),area)||(!road&&overlaps(footprint(pad,pad),walk)))return;
  // Native forge/butcher sign: path-local side offset 2.93m with the rest of
  // the position within the stock path length. Also exclude hanging stock
  // storefront signs and actual stock notice boards/market-center plazas.
  if((f2.kind==="path"&&f2.serviceEntrancePath&&overlaps(footprint(3.55,.6),expanded))||
     ((f2.kind==="notice-board"||f2.kind==="service"||!!f2.shop||f2.kind==="park"&&f2.label==="square")&&
        overlaps(footprint(pad,pad),expanded)))return;
  // A civic verge sign is constrained to its exact native street segment,
  // outside its pavement by less than two further metres. Ask that exact
  // existing read-only producer only for potentially relevant street owners.
  if(f2.kind==="street"&&overlaps(footprint(pad+2.0,.5),expanded))streets.push(f2);
 }
 if(streets.length>12)return;
 for(const street of streets){
  const rows=civicVerge(street);
  if(!rows||rows.length>4||rows.some(nearSign))return;
 }
 const place=f.code.slice(f.code.lastIndexOf(seed+"/"),-"/PLOT/MARKET".length);
 for(const x of [area.x0,p.x,area.x1])for(const z of [area.z0,p.z,area.z1]){
  const q=source(x,z),g=ground(q.x,q.z);
  if(!g.walkable||g.water.kind!=="none"||g.deckHeight!==null||g.reservedUse!==place||
    g.groundMaterial==="Road"||!Number.isFinite(g.groundHeight)||Math.abs(g.groundHeight-f.y)>.065)return;
 }
 for(const x of [walk.x0,(walk.x0+walk.x1)*.5,walk.x1])for(const z of [walk.z0,(walk.z0+walk.z1)*.5,walk.z1]){
  const q=source(x,z),g=ground(q.x,q.z);
  if(!g.walkable||g.water.kind!=="none"||g.deckHeight!==null||
    !Number.isFinite(g.groundHeight)||Math.abs(g.groundHeight-f.y)>.065)return;
 }
 return {...base,kind:SIGN,y:stockTop};
}
