import {makeBillboardPlacementGuard} from "./billboard-placement-guard.ts";
import {climateSampleAt} from "./climate.ts";
import {forestCoverForTile} from "./forest-cover.ts";
import {FOREST_DRESSING_MIN_INPUT_HALO_M,FOREST_DRESSING_SURFACE_CHECK_LIMIT,planForestThemedDressing,type ForestDressingInput,
  type ForestDressingReceipt} from "./forest-themed-dressing.ts";
import {forestTextureFor} from "./forest-texture.ts";
import {billboardGuardRadius} from "./ground-billboard-data.ts";
import {heroGroundCoverForTile,type HeroGroundCover} from "./hero-ground-cover.ts";
import {sourceToLonLat,SOURCE_PRESENTATION_POLE_DISTANCE,SOURCE_PRESENTATION_WIDTH,wrapSourceX} from "./planet.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {nearbyCriticalSites} from "./sites.ts";
import {vegetationForTile} from "./vegetation.ts";
import {finalSurfaceAt,finalSurfaceLocalSlopeAt,tileForPosition,WORLD_SEED,type Tile} from "./world.ts";

const TILE_SIZE=2,TILE_LEVEL=17,MAX_HALO_OWNERS=9;
const MAX_SPRITES=720; // The native ground-billboard worker bounds this same ordered root list.
const HALF_WORLD=SOURCE_PRESENTATION_WIDTH*.5;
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

function canonical(tile:Tile){
  if(tile.level!==TILE_LEVEL||tile.size!==TILE_SIZE||!Number.isSafeInteger(tile.minX)||!Number.isSafeInteger(tile.minZ)||
     tile.minX< -HALF_WORLD||tile.minX+TILE_SIZE>HALF_WORLD||tile.minZ< -SOURCE_PRESENTATION_POLE_DISTANCE||
     tile.minZ+TILE_SIZE>SOURCE_PRESENTATION_POLE_DISTANCE)return;
  const exact=tileForPosition(tile.minX+1,tile.minZ+1);
  if(exact.key===tile.key&&exact.x===tile.x&&exact.z===tile.z)return exact;
}
const xyIn=(p:{x:number;z:number},b:Rect)=>p.x>=b.x0&&p.x<b.x1&&p.z>=b.z0&&p.z<b.z1;
const tileBounds=(t:Tile):Rect=>({x0:t.minX,x1:t.minX+TILE_SIZE,z0:t.minZ,z1:t.minZ+TILE_SIZE});

/** Source bounds use the widest inverse metre scale over the entire padded
 * latitude interval. A seam is wrapped by canonical tile identity, not
 * clamped away. Fail closed if the 3 m extent would be unbounded/past a pole. */
export function nativeForestDressingHalo(tile:Tile){
  const t=canonical(tile);
  if(!t)return;
  const m=FOREST_DRESSING_MIN_INPUT_HALO_M,zPad=m*sourceUnitsPerMetreAt(t.minZ).z;
  const z0=t.minZ-zPad,z1=t.minZ+t.size+zPad;
  if(z0< -SOURCE_PRESENTATION_POLE_DISTANCE||z1> SOURCE_PRESENTATION_POLE_DISTANCE)return;
  const xPad=m*Math.max(sourceUnitsPerMetreAt(z0).x,sourceUnitsPerMetreAt(z1).x);
  if(xPad>=TILE_SIZE||zPad>=TILE_SIZE)return;
  const bounds={x0:t.minX-xPad,x1:t.minX+t.size+xPad,z0,z1};
  const tiles:Tile[]=[t];
  for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
    if(i===0&&j===0)continue;
    tiles.push(tileForPosition(wrapSourceX(t.minX+i*TILE_SIZE+1),t.minZ+j*TILE_SIZE+1));
  }
  return {bounds,tiles};
}

/** Same bounded native shrub placement as the billboard worker, without
 * grass palettes or GPU work. Intended for worker/CPU fixtures, not live
 * synchronous render frames; live assembly consumes the prior native reply. */
export function captureNativeForestShrubs(tile:Tile,serial:number):ForestDressingBillboardSnapshot|undefined {
  const t=canonical(tile);
  if(!t||!Number.isSafeInteger(serial)||serial<=0)return;
  const guard=makeBillboardPlacementGuard(t);
  const {plants}=heroGroundCoverForTile(t,undefined,guard.blocked,guard.settlementCoverAt);
  return {seed:WORLD_SEED,tileKey:t.key,serial,roots:plants.slice(0,MAX_SPRITES).filter(p=>p.kind==="shrub")};
}

/** Optional close-tile snap-in: no mesh, cache mutation, global scan, or
 * arbitrary trail assumption. Partial halo or stale worker facts produce no
 * props, so the caller may retry once the next native owner receipt arrives. */
export function planNativeForestThemedDressing(tile:Tile,source:ForestDressingNativeSource,
  density:NonNullable<ForestDressingInput["density"]>="native-stand"):readonly ForestDressingReceipt[]{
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
  const rows=planForestThemedDressing({seed:WORLD_SEED,tile,fineCover:true,halosComplete:true,crowns,vegetation,blockers,density,readSurface(x,z){
    if(++checked>FOREST_DRESSING_SURFACE_CHECK_LIMIT)return;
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
  }});
  return snapshots.every(s=>source.currentSerial(s.tile)===s.serial)?rows:EMPTY;
}
