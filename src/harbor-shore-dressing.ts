import {harborReceiptId,type HarborSlotKind} from "./harbor-art-metadata.ts";
import {countryAt,roads} from "./geography.ts";
import {transportNetwork,type TransportHarbor} from "./transport-network.ts";
import {finalSurfaceAt,finalSurfaceLocalSlopeAt,featuresFor,tileForPosition,WORLD_SEED,type Tile} from "./world.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M,wrapSourceX,sourceToLonLat} from "./planet.ts";
import {macroSampleAt} from "./macro-geography.ts";
import {LocalRenderFrame} from "./render-frame.ts";
import {marketPropRecipe} from "./market-prop-art.ts";
import type {buildInspectionNativeIndex} from "./inspection-native-index.ts";
import type {ThemedWorldProp} from "./themed-world-scene.ts";

const RECIPE=marketPropRecipe("street-bench",1);
const RACK=marketPropRecipe("fish-drying-rack",0);
export const HARBOR_RACK_SIZE=RACK.sizeM;
const NEAR_M=12,PAD=.10;
export const HARBOR_SHORE_SIZE=RECIPE.sizeM;
type Native=Pick<NonNullable<ReturnType<typeof buildInspectionNativeIndex>>,"support"|"obstacles">;
type Focus=Readonly<{x:number;z:number}>;
type Slot=Readonly<Focus&{yaw:number}>;
type ShorePlan=Readonly<{owner:TransportHarbor;tileKey:string;approach:Focus;ocean:Focus;table:Slot;rack:Slot}>;
const MAX_SHORE_M=5250;
const plans=new Map<string,ShorePlan|null>();
const routeProofs=new WeakMap<ShorePlan,boolean>();
function distance(a:Focus,b:Focus){const m=sourceUnitsPerMetreAt(a.z);return Math.hypot(wrapSourceX(b.x-a.x)/m.x,(b.z-a.z)/m.z);}
function withinHarborRadius(slot:Focus,focus:Focus){return distance(slot,focus)<=NEAR_M;}
function coastalScore(p:Focus){return macroSampleAt(sourceToLonLat(p.x,p.z)).coastDistanceRad;}
/** One deterministic, locally owned dry approach plan per real road-linked
 * harbor. The coarse macro search is bounded; no authored world coordinates.
 * Final surface and native per-tile proofs remain independently mandatory. */
export function harborShorePlan(h:TransportHarbor):ShorePlan|undefined{
 if(!transportNetwork.harbors.includes(h)||!h.code.startsWith(WORLD_SEED+"/")||!h.roadCode)return;
 if(plans.has(h.code))return plans.get(h.code)??undefined;
 const road=roads.find(r=>r.code===h.roadCode);
 if(!road||road.to!==h.sourceId||finalSurfaceAt(h.x,h.z).reservedUse!==road.code){plans.set(h.code,null);return;}
 const m=sourceUnitsPerMetreAt(h.z),p=(x:number,z:number)=>({x:wrapSourceX(h.x+x*m.x),z:h.z+z*m.z});
 const macro=(x:number,z:number)=>coastalScore(p(x,z));
 const gx=macro(100,0)-macro(-100,0),gz=macro(0,100)-macro(0,-100);
 if(!Number.isFinite(gx+gz)||Math.hypot(gx,gz)<1e-12){plans.set(h.code,null);return;}
 const theta=Math.atan2(-gz,-gx);
 for(const offset of [0,1,-1,2,-2,3,-3,4,-4,5,-5,6,-6,7,-7,8]){
  const angle=theta+offset*Math.PI/16,dx=Math.cos(angle),dz=Math.sin(angle);
  let d=250;while(d<=MAX_SHORE_M&&macro(dx*d,dz*d)>0)d+=250;
  if(d>MAX_SHORE_M)continue;
  let lo=d-250,hi=d;while(hi-lo>.25){const mid=(lo+hi)/2;if(macro(dx*mid,dz*mid)>0)lo=mid;else hi=mid;}
  let oceanDistance:number|undefined;
  for(let q=hi-15;q<hi+35;q+=1){const a=p(dx*q,dz*q);if(finalSurfaceAt(a.x,a.z).water.kind==="ocean"){oceanDistance=q;break;}}
  if(oceanDistance===undefined||oceanDistance<=5||oceanDistance>MAX_SHORE_M)continue;
  const point=(along:number,side:number)=>p(dx*along-dz*side,dz*along+dx*side);
  const yaw=Math.atan2(-dz,dx),ocean=point(oceanDistance,0),approach=point(oceanDistance-2,0);
  const table={...point(oceanDistance-5,4),yaw},rack={...point(oceanDistance-5,7),yaw};
  const tile=tileForPosition(table.x,table.z,17);
  if(tileForPosition(rack.x,rack.z,17).key!==tile.key||featuresFor(tile,true).length||
    finalSurfaceAt(table.x,table.z).material!=="Sandy beach"||finalSurfaceAt(rack.x,rack.z).material!=="Sandy beach"||
    finalSurfaceAt(approach.x,approach.z).water.kind!=="none")continue;
  // Select independently of camera or unloaded native packets. Only the
  // one selected approach can request the more expensive route proof later.
  const plan={owner:h,tileKey:tile.key,approach,ocean,table,rack};plans.set(h.code,plan);return plan;
 }
 plans.set(h.code,null);
}
function shoreRouteProof(plan:ShorePlan){
 const previous=routeProofs.get(plan);if(previous!==undefined)return previous;
 const h=plan.owner,a=plan.approach,steps=Math.ceil(distance(h,a)/2);
 let okay=steps>0&&steps<=Math.ceil(MAX_SHORE_M/2);
 // Even the first proof runs only on actual arrival within the old 12m
 // admission interval with a current native tile, not while touring inland.
 for(let i=0;okay&&i<=steps;i++){
  const t=i/steps,x=wrapSourceX(h.x+wrapSourceX(a.x-h.x)*t),z=h.z+(a.z-h.z)*t,g=finalSurfaceAt(x,z);
  okay=g.walkable&&g.water.kind==="none"&&g.deckHeight===null&&countryAt(x,z)?.code===h.countryCode&&finalSurfaceLocalSlopeAt(x,z)<.015;
 }
 routeProofs.set(plan,okay);return okay;
}
function currentShorePlan(seed:string,tile:Tile,focus:Focus):ShorePlan|undefined{
 if(seed!==WORLD_SEED||tile.level!==17||tile.size!==2||!tile.key.startsWith(seed+"/PLANET/")||![focus.x,focus.z].every(Number.isFinite))return;
 for(const h of transportNetwork.harbors){
  if(distance(h,focus)>MAX_SHORE_M+NEAR_M)continue;
  // Discover only once when the player reaches an actual sandy coast, never
  // from global/star/map views or an unrelated inland tile.
  if(!plans.has(h.code)&&(tileForPosition(focus.x,focus.z,17).key!==tile.key||finalSurfaceAt(focus.x,focus.z).material!=="Sandy beach"))continue;
  const plan=harborShorePlan(h);
  if(plan?.tileKey===tile.key&&(withinHarborRadius(plan.table,focus)||withinHarborRadius(plan.rack,focus)))return plan;
 }
}
export function harborShoreNear(seed:string,tile:Tile,focus:Focus){return Boolean(currentShorePlan(seed,tile,focus));}
export function nearHarborShoreRows(rows:readonly ThemedWorldProp[],focus:Focus){
 return rows.filter(row=>row.harborReceipt&&withinHarborRadius(row,focus));
}
export function harborShoreRowMask(rows:readonly ThemedWorldProp[]){
 return rows.reduce((mask,row)=>mask|(row.harborReceipt?.kind==="workbench"?1:row.harborReceipt?.kind==="fish-drying-rack"?2:0),0);
}
/** Certify once per installed native index+serial. No terrain, collision,
 * road, water or physics changes, only one render-only decorative receipt. */
function certifyShoreSlot(seed:string,tile:Tile,serial:number,native:Native,plan:ShorePlan,slot:Slot,kind:HarborSlotKind,recipe:typeof RECIPE|typeof RACK,pad:number):ThemedWorldProp|undefined{
 if(seed!==WORLD_SEED||!Number.isSafeInteger(serial)||serial<=0||tile.key!==plan.tileKey||tile.level!==17||tile.size!==2)return;
 const h=plan.owner;
 if(!transportNetwork.harbors.includes(h)||plans.get(h.code)!==plan||finalSurfaceAt(plan.ocean.x,plan.ocean.z).water.kind!=="ocean"||featuresFor(tile,true).length)return;
 const {x,z,yaw}=slot,[w,height,d]=recipe.sizeM,m=sourceUnitsPerMetreAt(z),c=Math.cos(yaw),s=Math.sin(yaw);
 const frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2),xs:number[]=[],zs:number[]=[],ys:number[]=[];
 // Full reserved footprint incl padding, not a single center sample.
 for(const p of [-w/2-pad,0,w/2+pad])for(const q of [-d/2-pad,0,d/2+pad]){
  const X=x+(p*c+q*s)*m.x,Z=z+(-p*s+q*c)*m.z,g=finalSurfaceAt(X,Z);
  if(tileForPosition(X,Z,17).key!==tile.key||countryAt(X,Z)?.code!==h.countryCode||g.water.kind!=="none"||g.deckHeight!==null||g.reservedUse!==null||g.material!=="Sandy beach"||!g.walkable||g.traversal!=="open")return;
  const at=frame.sourceToRender(X,Z),lx=at.x*M,lz=at.z*M,n=native.support(lx,lz);
  if(!n?.walkable||!Number.isFinite(n.heightM+n.slope)||n.slope>.12||Math.abs(n.heightM-g.groundHeight)>.03)return;
  xs.push(lx);zs.push(lz);ys.push(n.heightM);
 }
 const y=Math.min(...ys);if(Math.max(...ys)-y>.02)return;
 const blockers=native.obstacles({minX:Math.min(...xs),maxX:Math.max(...xs),minY:y+.01,maxY:y+height,minZ:Math.min(...zs),maxZ:Math.max(...zs)});
 if(!blockers||blockers.length)return;
 const id=harborReceiptId(h.code,kind),pose={x,z,y:y+height/2,yaw};
 const harborReceipt={id,owner:h.code,sourceId:"exterior/"+tile.key,serial,kind,...pose};
 return kind==="workbench"?{id,art:{family:"market",kind:"street-bench",variant:1},...pose,harborReceipt}:
  {id,art:{family:"market",kind:"fish-drying-rack",variant:0},...pose,harborReceipt};
}
function planForTile(seed:string,tile:Tile){
 if(seed!==WORLD_SEED)return;
 // The native tile may only consume the same plan discovered by the near
 // check. No alternate candidate chosen by camera, cache or packet order.
 const found=[...plans.values()].filter(p=>p?.tileKey===tile.key);
 return found.length===1?found[0]??undefined:undefined;
}
export function certifyHarborShore(seed:string,tile:Tile,serial:number,native:Native){
 const plan=planForTile(seed,tile);if(!plan||!Number.isSafeInteger(serial)||serial<=0||!shoreRouteProof(plan))return;
 return certifyShoreSlot(seed,tile,serial,native,plan,plan.table,"workbench",RECIPE,PAD);
}
export function certifyHarborShoreRows(seed:string,tile:Tile,serial:number,native:Native):readonly ThemedWorldProp[]{
 const plan=planForTile(seed,tile);if(!plan)return [];
 const table=certifyHarborShore(seed,tile,serial,native);if(!table)return [];
 const [w,,d]=HARBOR_SHORE_SIZE,[rw,,rd]=HARBOR_RACK_SIZE;
 const gap=distance(plan.rack,table)-Math.hypot(w,d)/2-RECIPE.clearanceM-Math.hypot(rw,rd)/2-RACK.clearanceM;
 const a=plan.approach,m=sourceUnitsPerMetreAt(a.z);
 const vx=wrapSourceX(plan.owner.x-a.x)/m.x,vz=(plan.owner.z-a.z)/m.z;
 const clearance=(slot:Slot,rad:number)=>{
  const px=wrapSourceX(slot.x-a.x)/m.x,pz=(slot.z-a.z)/m.z,k=Math.max(0,Math.min(1,(px*vx+pz*vz)/(vx*vx+vz*vz)));
  return Math.hypot(px-k*vx,pz-k*vz)-rad;
 };
 if(clearance(plan.table,Math.hypot(w,d)/2+RECIPE.clearanceM)<=1.25)return [];
 if(!(gap>.5&&clearance(plan.rack,Math.hypot(rw,rd)/2+RACK.clearanceM)>1.25))return [table];
 const rack=certifyShoreSlot(seed,tile,serial,native,plan,plan.rack,"fish-drying-rack",RACK,RACK.clearanceM);
 return rack?[table,rack]:[table];
}
