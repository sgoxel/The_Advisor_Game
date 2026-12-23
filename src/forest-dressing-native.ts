import {makeBillboardPlacementGuard} from "./billboard-placement-guard.ts";
import {climateSampleAt} from "./climate.ts";
import {forestCoverForTile} from "./forest-cover.ts";
import {canonicalForestDressingTile,nativeForestDressingHalo} from "./forest-dressing-halo.ts";
import {FOREST_DRESSING_BASELINE_TILE_LIMIT,FOREST_DRESSING_MIN_INPUT_HALO_M,FOREST_DRESSING_SURFACE_CHECK_LIMIT,forestBaselineVergeAnchor,planForestThemedDressing,type ForestDressingInput,
  type ForestDressingReceipt} from "./forest-themed-dressing.ts";
import {forestTextureFor} from "./forest-texture.ts";
import {deriveTentativeNativeForestVerge,type NativeForestVergeProof} from "./forest-native-verge-proof.ts";
import {MEDIEVAL_WORLD_PROP_RECIPES} from "./medieval-world-prop-recipes.ts";
import {billboardGuardRadius} from "./ground-billboard-data.ts";
import {heroGroundCoverForTile,type HeroGroundCover} from "./hero-ground-cover.ts";
import {sourceToLonLat,wrapSourceX} from "./planet.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {nearbyCriticalSites} from "./sites.ts";
import {vegetationForTile} from "./vegetation.ts";
import {finalSurfaceAt,finalSurfaceLocalSlopeAt,WORLD_SEED,type Tile} from "./world.ts";

export {nativeForestDressingHalo} from "./forest-dressing-halo.ts";
const MAX_HALO_OWNERS=9;
const MAX_SPRITES=720; // The native ground-billboard worker bounds this same ordered root list.
const EMPTY:readonly ForestDressingReceipt[]=Object.freeze([]);
type Rect=Readonly<{x0:number;x1:number;z0:number;z1:number}>;
type Blocker=NonNullable<ForestDressingInput["blockers"]>[number];
type PlacementFootprint=Pick<HeroGroundCover,"kind"|"x"|"z"|"radiusM"|"heightM">;
export type ForestDressingBillboardSnapshot=Readonly<{
  seed:string;tileKey:string;serial:number;
  /** Pre-camera-admission root array from the native receipt, not currently visible cards. */
  roots:readonly PlacementFootprint[];
}>;
export type ForestDressingNativeSource=Readonly<{
  /** The installed finest-detail tile serial, not a scheduled worker serial. */
  currentSerial(tile:Tile):number|undefined;
  /** Undefined while the exact seed/serial native ground result is unavailable. */
  billboards(tile:Tile,serial:number):ForestDressingBillboardSnapshot|undefined;
}>;

const xyIn=(p:{x:number;z:number},b:Rect)=>p.x>=b.x0&&p.x<b.x1&&p.z>=b.z0&&p.z<b.z1;
const tileBounds=(t:Tile):Rect=>({x0:t.minX,x1:t.minX+t.size,z0:t.minZ,z1:t.minZ+t.size});

/** Same bounded native shrub placement as the billboard worker, without
 * grass palettes or GPU work. Intended for worker/CPU fixtures, not live
 * synchronous render frames; live assembly consumes the prior native reply. */
export function captureNativeForestShrubs(tile:Tile,serial:number):ForestDressingBillboardSnapshot|undefined {
  const t=canonicalForestDressingTile(tile);
  if(!t||!Number.isSafeInteger(serial)||serial<=0)return;
  const guard=makeBillboardPlacementGuard(t);
  const {plants}=heroGroundCoverForTile(t,undefined,guard.blocked,guard.settlementCoverAt);
  return {seed:WORLD_SEED,tileKey:t.key,serial,roots:plants.slice(0,MAX_SPRITES).filter(p=>p.kind==="shrub")};
}

/** Optional close-tile snap-in: no mesh, cache mutation, global scan, or
 * arbitrary trail assumption. Partial halo or stale worker facts produce no
 * props, so the caller may retry once the next native owner receipt arrives. */
export function planNativeForestThemedDressing(tile:Tile,source:ForestDressingNativeSource,
  density:NonNullable<ForestDressingInput["density"]>="native-stand", tentativeVerge=false):readonly ForestDressingReceipt[]{
  const halo=nativeForestDressingHalo(tile);
  if(!halo||halo.tiles.length>MAX_HALO_OWNERS)return EMPTY;
  const snapshots:{tile:Tile;serial:number;roots:readonly PlacementFootprint[]}[]=[];
  for(const owner of halo.tiles){
    const serial=source.currentSerial(owner);
    if(serial===undefined||!Number.isSafeInteger(serial)||serial<=0)return EMPTY;
    const row=source.billboards(owner,serial);
    if(!row||row.seed!==WORLD_SEED||row.tileKey!==owner.key||row.serial!==serial||row.roots.length>MAX_SPRITES)return EMPTY;
    snapshots.push({tile:owner,serial,roots:row.roots});
  }
  const ownerCover=forestCoverForTile(halo.tiles[0]);
  if(!ownerCover.fine||!ownerCover.patches.length)return EMPTY;
  const inHalo=(p:{x:number;z:number})=>xyIn({
    x:tile.minX+wrapSourceX(p.x-tile.minX),z:p.z,
  },halo.bounds);
  const blockers:Blocker[]=[],crowns=[...ownerCover.patches],vegetation=[];
  for(const [index,{tile:owner,roots}] of snapshots.entries()){
    const b=tileBounds(owner);
    for(const shrub of roots){
      if(shrub.kind!=="shrub")continue;
      if(!xyIn(shrub,b)||![shrub.radiusM,shrub.heightM].every(v=>Number.isFinite(v)&&v>0))return EMPTY;
      if(!inHalo(shrub))continue;
      const d=2*billboardGuardRadius(shrub);
      // The forest planner adds a .46 m vegetation/route toe to blockers.
      if(d/2+.46>FOREST_DRESSING_MIN_INPUT_HALO_M)return EMPTY;
      blockers.push({x:shrub.x,z:shrub.z,widthM:d,depthM:d});
      if(blockers.length>128)return EMPTY;
    }
    if(index){
      const cover=forestCoverForTile(owner);
      if(!cover.fine)return EMPTY;
      crowns.push(...cover.patches.filter(inHalo));
    }
    vegetation.push(...vegetationForTile(owner).features.filter(inHalo));
  }
  const guard=makeBillboardPlacementGuard(halo.tiles[0]);
  const critical=nearbyCriticalSites(tile.minX+1,tile.minZ+1,34,12);
  if(critical.length===12)return EMPTY; // Do not guess when the native query is truncated.
  let checked=0;
  function readNativeSurface(x:number,z:number) {
    const surface=finalSurfaceAt(x,z);
    if(!surface.walkable||surface.water.kind!=="none"||surface.deckHeight!==null||
       surface.traversal!=="open"||surface.reservedUse!==null||surface.vegetationDensityScale<.6||
       guard.blocked(x,z,.65))return;
    // Site pads/dressing and urban furniture have independent owners.
    for(const site of critical){
      const m=sourceUnitsPerMetreAt(site.z);
      if(Math.hypot(wrapSourceX(x-site.x)/m.x,(z-site.z)/m.z)<=site.radiusM+site.falloffM+3)return;
    }
    const ll=sourceToLonLat(x,z);
    const standDensity=forestTextureFor(ll,climateSampleAt(ll,surface.groundHeight).forestFamily,surface.vegetationDensityScale);
    if(standDensity<.35)return;
    return {...surface,standDensity,slope:finalSurfaceLocalSlopeAt(x,z)};
  }
  const samples=tentativeVerge?new Map<string,ReturnType<typeof readNativeSurface>>():undefined;
  const inputs:ForestDressingInput={seed:WORLD_SEED,tile,fineCover:true,halosComplete:true,crowns,vegetation,blockers,density,readSurface(x,z){
    if(++checked>FOREST_DRESSING_SURFACE_CHECK_LIMIT)return;
    if(!samples)return readNativeSurface(x,z);
    const key=x+"/"+z;
    if(!samples.has(key))samples.set(key,readNativeSurface(x,z));
    return samples.get(key);
  }};
  const rows=planForestThemedDressing(inputs);
  const haloCurrent=()=>snapshots.every(s=>source.currentSerial(s.tile)===s.serial);
  if(!haloCurrent())return EMPTY;
  if(!tentativeVerge||!rows.length)return rows;
  const eligible=rows.filter(r=>forestBaselineVergeAnchor(WORLD_SEED,r.anchorKey)).slice(0,FOREST_DRESSING_BASELINE_TILE_LIMIT);
  if(!eligible.length)return rows;
  const byOwner=new Map(snapshots.map(s=>[s.tile.key,s] as const));
  const proofSource={
    expectedSerial:(q:Tile)=>byOwner.get(q.key)?.serial,
    snapshot(q:Tile){
      const s=byOwner.get(q.key);
      return s&&source.currentSerial(q)===s.serial?{key:q.key,seed:WORLD_SEED,serial:s.serial,kind:"detail" as const}:undefined;
    },
  };
  // Padded discs bound the full alternative footprint at any yaw. Do not
  // allow a larger alternative to displace another retained stock prop.
  const radius=(model:ForestDressingReceipt["model"])=>Math.hypot(...MEDIEVAL_WORLD_PROP_RECIPES[model].footprintM)/2+.08;
  const vergeRadius=Math.max(radius("trail-marker"),radius("forest-cairn"));
  const metric=sourceUnitsPerMetreAt(tile.minZ+tile.size/2);
  const proofAt=new Map<string,NativeForestVergeProof>(),proofFor=new Map<string,NativeForestVergeProof>();
  for(const row of eligible){
    if(rows.some(r=>r!==row&&Math.hypot(wrapSourceX(r.x-row.x)/metric.x,(r.z-row.z)/metric.z)<
      vergeRadius+Math.max(radius(r.model),vergeRadius)))continue;
    const proof=deriveTentativeNativeForestVerge({x:row.x,z:row.z,owner:tile,footprintRadiusM:vergeRadius},proofSource);
    if(!proof)continue;
    proofFor.set(row.id,proof);proofAt.set(row.x+"/"+row.z,proof);
  }
  if(!haloCurrent())return EMPTY;
  if(!proofAt.size)return rows;
  checked=0;
  const alternatives=planForestThemedDressing({...inputs,trailEdgeDistanceM(x,z){
    // Positive only at exact, already admitted stock centres. The proof
    // separately covers the complete circumscribed footprint.
    return proofAt.get(x+"/"+z)?.edgeDistanceM;
  }});
  if(!haloCurrent())return EMPTY;
  return rows.map(row=>{
    const p=proofFor.get(row.id);
    if(!p)return row;
    const alt=alternatives.find(a=>a.id===row.id);
    if(!alt||(alt.model!=="forest-cairn"&&alt.model!=="trail-marker")||alt.anchorKey!==row.anchorKey||
       alt.owner!==row.owner||alt.x!==row.x||alt.y!==row.y||alt.z!==row.z||alt.yaw!==row.yaw)return row;
    return {...row,verge:{model:alt.model,variant:alt.variant,
      routeTiles:p.routeTiles.map(({tile:t,serial})=>({key:t.key,serial}))}};
  });
}
