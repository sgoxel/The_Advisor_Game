import {prepareNativeSwampPigment,nativeSwampSampleAt,permitsSwampGround} from "./swamp-biome.ts";
import {forestCoverForTile} from "./forest-cover.ts";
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
/** Worker-only canonical candidate. The real native terrain proof runs on
 * the receiving installed fine index; the worker cannot assert that alone. */
export type MarshDriftwoodCandidate=Readonly<{
 owner:string;seed:string;id:string;x:number;z:number;yaw:number;sizeM:MarshDriftwoodSize;
 owners:readonly MarshDriftwoodStamp[];
 samples:readonly Readonly<{x:number;z:number;groundY:number;wetness:number}>[];
}>;
export function prepareMarshDriftwoodCandidate(tile:Tile,source:ForestDressingNativeSource,rows:readonly ForestDressingReceipt[]):MarshDriftwoodCandidate|undefined{
 const canonical=canonicalForestDressingTile(tile),size=fitMarshDriftwood(MARSH_DRIFTWOOD_SIZE_M);if(!canonical||!size)return;
 const branch=rows.filter(p=>p.owner===canonical.key&&p.model==="fallen-branch"&&!p.verge)
  .sort((a,b)=>hash(a.id+"/marsh-driftwood")-hash(b.id+"/marsh-driftwood")||order(a.id,b.id))[0];if(!branch)return;
 const wet=prepareNativeSwampPigment(canonical);if(!wet||wet.wetProbeCount<5||wet.meanWetness<.25||forestCoverForTile(canonical).patches.length<4)return;
 const halo=nativeForestDressingHalo(canonical);if(!halo)return;
 const owners:MarshDriftwoodStamp[]=[];
 for(const t of halo.tiles){const serial=source.currentSerial(t);if(serial===undefined||!Number.isSafeInteger(serial)||serial<=0)return;
  const snapshot=source.billboards(t,serial);if(!snapshot||snapshot.seed!==WORLD_SEED||snapshot.tileKey!==t.key||snapshot.serial!==serial)return;
  owners.push({key:t.key,serial});}
 const [w,,d]=size,metric=sourceUnitsPerMetreAt(branch.z),c=Math.cos(branch.yaw),s=Math.sin(branch.yaw),guard=makeBillboardPlacementGuard(canonical);
 if(guard.blocked(branch.x,branch.z,Math.hypot(w,d)/2+.46))return;
 const samples:{x:number;z:number;groundY:number;wetness:number}[]=[];
 for(const a of [-w/2,0,w/2])for(const b of [-d/2,0,d/2]){
  const x=wrapSourceX(branch.x+(a*c+b*s)*metric.x),z=branch.z+(-a*s+b*c)*metric.z,
   g=finalSurfaceAt(x,z),wet=nativeSwampSampleAt(x,z),owner=tileForPosition(x,z);
  if(owner.key!==canonical.key||!permitsSwampGround(g)||!wet||wet.wetness<.25||
     finalSurfaceLocalSlopeAt(x,z)>Math.tan(8*Math.PI/180)||Math.abs(g.groundHeight-branch.y)>.08)return;
  samples.push({x,z,groundY:g.groundHeight,wetness:wet.wetness});
 }
 if(halo.tiles.some((t,i)=>source.currentSerial(t)!==owners[i].serial))return;
 return {id:branch.id,owner:canonical.key,seed:WORLD_SEED,x:branch.x,z:branch.z,yaw:branch.yaw,sizeM:size,owners,samples};
}
/** Transfer can only describe the exact stock receipt and bounded halo.
 * Validate the shape without querying world/terrain on the render thread. */
export function matchesMarshCandidate(c:MarshDriftwoodCandidate,row:ForestDressingReceipt,tile:Tile,owners:readonly MarshDriftwoodStamp[]){
 if(!c||row.model!=="fallen-branch"||row.verge||c.id!==row.id||c.owner!==row.owner||c.owner!==tile.key||c.seed!==WORLD_SEED||
    c.x!==row.x||c.z!==row.z||c.yaw!==row.yaw||!Array.isArray(c.sizeM)||c.sizeM.length!==3||c.sizeM.some((v,i)=>v!==MARSH_DRIFTWOOD_SIZE_M[i])||
    !Array.isArray(c.owners)||c.owners.length!==9||owners.length!==9||c.owners.some((r,i)=>r.key!==owners[i].key||r.serial!==owners[i].serial)||
    !Array.isArray(c.samples)||c.samples.length!==9)return false;
 const [w,,d]=c.sizeM,metric=sourceUnitsPerMetreAt(c.z),cos=Math.cos(c.yaw),sin=Math.sin(c.yaw);let i=0;
 for(const a of [-w/2,0,w/2])for(const b of [-d/2,0,d/2]){
  const x=wrapSourceX(c.x+(a*cos+b*sin)*metric.x),z=c.z+(-a*sin+b*cos)*metric.z,q=c.samples[i++];
  if(q.x!==x||q.z!==z||![q.groundY,q.wetness].every(Number.isFinite)||q.wetness<.25||q.wetness>1||Math.abs(q.groundY-row.y)>.08)return false;
 }
 return true;
}
export type MarshRuntimeSource=Pick<MarshDriftwoodSource,"currentSerial"|"ground">;
export function certifyMarshDriftwood(tile:Tile,branch:ForestDressingReceipt,c:MarshDriftwoodCandidate,source:MarshRuntimeSource):MarshDriftwoodReceipt|undefined{
 const halo=nativeForestDressingHalo(tile);if(!halo)return;
 const owners=halo.tiles.map(t=>({key:t.key,serial:source.currentSerial(t)??0}));
 if(owners.some(t=>!Number.isSafeInteger(t.serial)||t.serial<=0)||!matchesMarshCandidate(c,branch,tile,owners))return;
 const ys:number[]=[],ws:number[]=[];
 for(const sample of c.samples){
  const native=source.ground(sample.x,sample.z);
  if(!native||native.key!==tile.key||native.serial!==owners[0].serial||!native.walkable||!Number.isFinite(native.heightM)||!Number.isFinite(native.slope)||
     native.slope<0||native.slope>Math.tan(8*Math.PI/180)||Math.abs(native.heightM-sample.groundY)>.04||Math.abs(native.heightM-branch.y)>.08)return;
  ys.push(native.heightM);ws.push(sample.wetness);
 }
 const low=Math.min(...ys);if(Math.max(...ys)-low>.034||halo.tiles.some((t,i)=>source.currentSerial(t)!==owners[i].serial))return;
 const row:MarshDriftwoodReceipt=Object.freeze({id:branch.id,owner:tile.key,seed:WORLD_SEED,stock:Object.freeze({...branch}),model:"marsh-driftwood-102",
  sizeM:Object.freeze([...c.sizeM]) as MarshDriftwoodSize,x:branch.x,z:branch.z,y:low+c.sizeM[1]/2,yaw:branch.yaw,wetness:Math.min(...ws),owners:Object.freeze(owners.map(o=>Object.freeze(o)))});
 approved.add(row);return row;
}
/** Standalone composition for focused actual native tests. */
export function planNativeMarshDriftwood(tile:Tile,source:MarshDriftwoodSource):MarshDriftwoodReceipt|undefined{
 const rows=planNativeForestThemedDressing(tile,source),c=prepareMarshDriftwoodCandidate(tile,source,rows);
 const row=c&&rows.find(r=>r.id===c.id);return row&&certifyMarshDriftwood(tile,row,c!,source);
}
