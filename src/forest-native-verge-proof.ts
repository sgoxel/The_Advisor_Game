/** Shared, opt-in native access-track verge certificate. This module only
 * certifies candidate facts: it places nothing and starts no background work. */
import {roadDistanceAt, type Road} from "./geography.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M, SOURCE_PRESENTATION_POLE_DISTANCE,sourceToLonLat,wrapSourceX} from "./planet.ts";
import {naturalSurfaceRoadCandidates} from "./natural-surface-mesh.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {roadWidthM,ROAD_SHOULDER_M} from "./road-dimensions.ts";
import {siteAccessRoads} from "./sites.ts";
import {WORLD_SEED,finalSurfaceAt,roadTangentAt,tileForPosition,type Tile} from "./world-core.ts";

const stockTracks:ReadonlySet<Road>=new Set(siteAccessRoads);
const MIN_EDGE_M=.80,MAX_EDGE_M=2.75,LANE_GAP_M=.46,PROOF_PAD_M=.025;
const MAX_RADIUS_M=1,MAX_STOCK_POINTS=25,MAX_SEARCH_M=9;
type Stamp=Readonly<{key:string;seed:string;serial:number;representation:"ground"|"overlay"|"hidden";kind:"detail"|"other"}>;
export type NativeForestVergeSource=Readonly<{
  /** Snapshot used for the surrounding native forest plan. */
  expectedSerial(tile:Tile):number|undefined;
  /** Current enabled tile, not just a pending worker or any cached tile. */
  installed(tile:Tile):Stamp|undefined;
}>;
export type NativeForestVergeSnapshotSource=Readonly<{
  expectedSerial(tile:Tile):number|undefined;
  /** Trusted detail-worker receipt, not a claim about enabled road paint. */
  snapshot(tile:Tile):Omit<Stamp,"representation">|undefined;
}>;
export type NativeForestVergeCandidate=Readonly<{
  x:number;z:number;owner:Tile;
  /** Radius enclosing the whole oriented footprint and its placement pad. */
  footprintRadiusM:number;
}>;
export type NativeForestVergeProof=Readonly<{
  routeCode:string;seed:string;edgeDistanceM:number;laneClearanceM:number;
  routeX:number;routeZ:number;
  routeTiles:readonly Readonly<{tile:Tile;serial:number}>[];
  owner:Readonly<{tile:Tile;serial:number}>;
}>;
const dryOpen=(x:number,z:number)=>{
  const s=finalSurfaceAt(x,z);
  return s.water.kind==="none"&&s.deckHeight===null&&s.walkable&&s.traversal==="open"&&s.reservedUse===null&&s.vegetationDensityScale>=.6;
};
const current=(source:NativeForestVergeSource,tile:Tile,serial:number)=>{
  if(source.expectedSerial(tile)!==serial)return false;
  const row=source.installed(tile);
  return row?.key===tile.key&&row.seed===WORLD_SEED&&row.serial===serial&&row.representation==="ground"&&row.kind==="detail";
};
export function nativeForestVergeProofCurrent(proof:NativeForestVergeProof,source:NativeForestVergeSource) {
  return proof.seed===WORLD_SEED&&current(source,proof.owner.tile,proof.owner.serial)&&
    proof.routeTiles.every(s=>current(source,s.tile,s.serial));
}

export function proveNativeForestVerge(c:NativeForestVergeCandidate,source:NativeForestVergeSource):NativeForestVergeProof|undefined {
  return prove(c,source.expectedSerial,(tile,serial)=>current(source,tile,serial));
}

/** Worker can attest only the immutable seed/serial detail snapshot. This
 * option still needs enabled ground-representation admission by the renderer. */
export function deriveTentativeNativeForestVerge(c:NativeForestVergeCandidate,source:NativeForestVergeSnapshotSource):NativeForestVergeProof|undefined {
  return prove(c,source.expectedSerial,(tile,serial)=>{
    const row=source.snapshot(tile);
    return source.expectedSerial(tile)===serial&&row?.key===tile.key&&row.seed===WORLD_SEED&&row.serial===serial&&row.kind==="detail";
  });
}

function prove(c:NativeForestVergeCandidate,expectedSerial:(tile:Tile)=>number|undefined,
  current:(tile:Tile,serial:number)=>boolean):NativeForestVergeProof|undefined {
  const {x,z,footprintRadiusM:radius}=c;
  if(![x,z,radius].every(Number.isFinite)||radius<=0||radius>MAX_RADIUS_M)return;
  // Reuse the existing native fragment index without changing its terrain
  // owner or proof inputs. Its 268-source halo covers our 9m search here.
  if(Math.abs(z)>=SOURCE_PRESENTATION_POLE_DISTANCE||Math.cos(sourceToLonLat(0,z).lat)<.01||
     Math.abs(wrapSourceX(x)-x)>1e-8)return;
  const tile=tileForPosition(x,z);
  if(tile.key!==c.owner.key||c.owner.level!==tile.level||c.owner.minX!==tile.minX||
     c.owner.minZ!==tile.minZ||c.owner.size!==tile.size)return;
  const candidates=naturalSurfaceRoadCandidates(tile);
  if(!candidates.length||candidates.length>48||candidates.reduce((n,r)=>n+(r.centerline?.length??2),0)>8192)return;
  const ownerSerial=expectedSerial(tile);
  if(ownerSerial===undefined||!Number.isSafeInteger(ownerSerial)||ownerSerial<=0||!current(tile,ownerSerial))return;

  const metric=sourceUnitsPerMetreAt(z);
  // The entire padded footprint stays on its half-open installed owner;
  // use the largest local east scale across this small footprint.
  const rz=radius*metric.z,rx=radius*Math.max(metric.x,sourceUnitsPerMetreAt(z-rz).x,sourceUnitsPerMetreAt(z+rz).x);
  if(x-rx<tile.minX||x+rx>=tile.minX+tile.size||z-rz<tile.minZ||z+rz>=tile.minZ+tile.size)return;
  let picked:Road|undefined,edge=Infinity;
  for(const road of candidates) {
    const e=roadDistanceAt(x,z,road,MAX_SEARCH_M/M)*M-roadWidthM(road)/2-ROAD_SHOULDER_M;
    // The enclosing footprint is at least the safety gap clear of every
    // physical travel strip, not just the nearest centre or winning road.
    if(e<radius+LANE_GAP_M+PROOF_PAD_M)return;
    if(e<edge){picked=road;edge=e;}
  }
  if(!picked||!stockTracks.has(picked)||picked.coarseFallback||
     !(picked.centerline&&picked.centerline.length>=2&&picked.centerline.length<=MAX_STOCK_POINTS)||
     !Number.isFinite(edge)||edge<MIN_EDGE_M||edge>MAX_EDGE_M)return;
  const q=roadTangentAt(x,z,picked),routeMetric=sourceUnitsPerMetreAt(q.cz);
  const len=Math.hypot(q.x/routeMetric.x,q.z/routeMetric.z);
  // Refuse endpoints and junction extrapolation. All three real stations
  // are inside this same native centreline segment.
  if(!Number.isFinite(len)||q.t*len<1||(1-q.t)*len<1)return;
  const routeTiles=new Map<string,{tile:Tile;serial:number}>();
  for(const d of [-1,0,1]) {
    const px=wrapSourceX(q.cx+d*q.x/len),pz=q.cz+d*q.z/len;
    const t=tileForPosition(px,pz);
    // Match the same adjacent finest owners that forest worker can attest.
    const neighbour=2*tile.size;
    if(Math.abs(wrapSourceX(t.minX-tile.minX))>=neighbour||Math.abs(t.minZ-tile.minZ)>=neighbour)return;
    const serial=expectedSerial(t);
    if(serial===undefined||!Number.isSafeInteger(serial)||serial<=0||!current(t,serial))return;
    const old=routeTiles.get(t.key);if(old&&old.serial!==serial)return;
    routeTiles.set(t.key,{tile:t,serial});
    const s=finalSurfaceAt(px,pz);
    if(!s.walkable||s.water.kind!=="none"||s.deckHeight!==null||s.traversal!=="road"||
       s.groundMaterial!=="Road"||s.groundMaterialOwnerId!==picked.code||s.reservedUse!==picked.code)return;
  }
  // Dry compositional checks at enough positions to accompany, not replace,
  // the planner's usual exact ground contacts/structure/vegetation proof.
  if(!dryOpen(x,z)||![-1,1].every(a=>[-1,1].every(b=>dryOpen(x+a*rx,z+b*rz))))return;
  const proof={routeCode:picked.code,seed:WORLD_SEED,edgeDistanceM:edge,laneClearanceM:edge-radius-PROOF_PAD_M,
    routeX:q.cx,routeZ:q.cz,routeTiles:[...routeTiles.values()],owner:{tile,serial:ownerSerial}};
  return current(tile,ownerSerial)&&proof.routeTiles.every(s=>current(s.tile,s.serial))?proof:undefined;
}
