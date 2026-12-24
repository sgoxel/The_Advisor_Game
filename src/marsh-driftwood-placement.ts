import {planNativeSwampTile,nativeSwampSampleAt,permitsSwampGround} from "./swamp-biome.ts";
import {canonicalForestDressingTile,nativeForestDressingHalo} from "./forest-dressing-halo.ts";
import {planNativeForestThemedDressing,type ForestDressingNativeSource} from "./forest-dressing-native.ts";
import {makeBillboardPlacementGuard} from "./billboard-placement-guard.ts";
import {MEDIEVAL_WORLD_PROP_RECIPES} from "./medieval-world-prop-recipes.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {finalSurfaceAt,finalSurfaceLocalSlopeAt,tileForPosition,WORLD_SEED,type Tile} from "./world.ts";
import {wrapSourceX} from "./planet.ts";
import {MARSH_DRIFTWOOD_SIZE_M} from "./marsh-driftwood-art.ts";
import type {ForestDressingReceipt} from "./forest-themed-dressing.ts";
export type MarshDriftwoodSize=readonly [number,number,number];
export type MarshDriftwoodStamp=Readonly<{key:string;serial:number}>;
export type MarshDriftwoodSource=ForestDressingNativeSource&Readonly<{
 ground(x:number,z:number):Readonly<{key:string;serial:number;heightM:number;slope:number;walkable:boolean}>|undefined;
}>;
export type MarshDriftwoodReceipt=Readonly<{
 id:string;owner:string;seed:string;stock:ForestDressingReceipt;model:"marsh-driftwood-102";sizeM:MarshDriftwoodSize;
 x:number;z:number;y:number;yaw:number;wetness:number;owners:readonly MarshDriftwoodStamp[];
}>;
const approved=new WeakSet<object>(),STOCK=MEDIEVAL_WORLD_PROP_RECIPES["fallen-branch"];
const hash=(s:string)=>{let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return h>>>0;};
const order=(a:string,b:string)=>a<b?-1:a>b?1:0;
/** Uniform fitting, never enlarge the already safe original footprint or
 * erase a reserved path. Preserve actual driftwood proportions and yaw. */
export function fitMarshDriftwood(size:MarshDriftwoodSize):MarshDriftwoodSize|undefined{
 if(size.length!==3||!size.every(n=>Number.isFinite(n)&&n>0))return;
 const scale=Math.min(1,STOCK.footprintM[0]/size[0],STOCK.footprintM[1]/size[2]);
 if(scale<.4)return;
 return [size[0]*scale,size[1]*scale,size[2]*scale];
}
export function marshDriftwoodCurrent(row:MarshDriftwoodReceipt,source:Pick<MarshDriftwoodSource,"currentSerial">,tile:Tile){
 if(!approved.has(row)||row.owner!==tile.key||row.seed!==WORLD_SEED)return false;
 const halo=nativeForestDressingHalo(tile);return !!halo&&halo.tiles.length===row.owners.length&&
   row.owners.every((o,i)=>o.key===halo.tiles[i].key&&source.currentSerial(halo.tiles[i])===o.serial);
}
/** One replacement, not an additional scattered prop: the original native
 * forest branch planner owns its complete non-overlapping footprint, tree,
 * shrub and path clearances. First rank only; missing native proof cannot
 * reroll another pose as detail tiles arrive in a different order. */
export function planNativeMarshDriftwood(tile:Tile,source:MarshDriftwoodSource):MarshDriftwoodReceipt|undefined{
 const canonical=canonicalForestDressingTile(tile),size=fitMarshDriftwood(MARSH_DRIFTWOOD_SIZE_M);if(!canonical||!size)return;
 const wet=planNativeSwampTile(canonical);if(wet?.theme!=="wet-woodland")return;
 const halo=nativeForestDressingHalo(canonical);if(!halo)return;
 const owners:MarshDriftwoodStamp[]=[];
 for(const t of halo.tiles){const serial=source.currentSerial(t);if(serial===undefined||!Number.isSafeInteger(serial)||serial<=0)return;
  owners.push({key:t.key,serial});}
 const branch=planNativeForestThemedDressing(canonical,source).filter(p=>p.model==="fallen-branch"&&!p.verge)
  .sort((a,b)=>hash(a.id+"/marsh-driftwood")-hash(b.id+"/marsh-driftwood")||order(a.id,b.id))[0];if(!branch)return;
 const [w,h,d]=size,metric=sourceUnitsPerMetreAt(branch.z),c=Math.cos(branch.yaw),s=Math.sin(branch.yaw),guard=makeBillboardPlacementGuard(canonical);
 // Re-check full new art footprint with a route toe, not only the center.
 if(guard.blocked(branch.x,branch.z,Math.hypot(w,d)/2+.46))return;
 const ys:number[]=[],ws:number[]=[];
 for(const a of [-w/2,0,w/2])for(const b of [-d/2,0,d/2]){
  const x=wrapSourceX(branch.x+(a*c+b*s)*metric.x),z=branch.z+(-a*s+b*c)*metric.z,
   g=finalSurfaceAt(x,z),wet=nativeSwampSampleAt(x,z),owner=tileForPosition(x,z),native=source.ground(x,z),stamp=owners.find(q=>q.key===owner.key);
  if(owner.key!==canonical.key||!stamp||!permitsSwampGround(g)||!wet||wet.wetness<.25||
     !native||native.key!==owner.key||native.serial!==stamp.serial||!native.walkable||!Number.isFinite(native.heightM)||!Number.isFinite(native.slope)||
     native.slope<0||native.slope>Math.tan(8*Math.PI/180)||finalSurfaceLocalSlopeAt(x,z)>Math.tan(8*Math.PI/180)||
     Math.abs(native.heightM-g.groundHeight)>.04||Math.abs(native.heightM-branch.y)>.08)return;
  ys.push(native.heightM);ws.push(wet.wetness);
 }
 const low=Math.min(...ys);if(Math.max(...ys)-low>.034||halo.tiles.some((t,i)=>source.currentSerial(t)!==owners[i].serial))return;
 const row:MarshDriftwoodReceipt=Object.freeze({id:branch.id,owner:canonical.key,seed:WORLD_SEED,stock:Object.freeze({...branch}),model:"marsh-driftwood-102",
  sizeM:Object.freeze(size),x:branch.x,z:branch.z,y:low+h/2,yaw:branch.yaw,wetness:Math.min(...ws),owners:Object.freeze(owners.map(o=>Object.freeze(o)))});
 approved.add(row);return row;
}
