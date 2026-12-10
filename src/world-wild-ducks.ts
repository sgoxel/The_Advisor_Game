import { climateSampleAt, type TerrainClass } from "./climate.ts";
import { WORLD_FOUNDATION_VERSION, WORLD_SEED } from "./config.ts";
import type { FinalSurface } from "./final-surface.ts";
import { macroLakes, macroSampleAt, type LakeRecipe } from "./macro-geography.ts";
import { CANONICAL_PLANET_RADIUS, greatCircleDistance, lonLatToSource, type LonLat } from "./planet.ts";
import { duckOffset, resolveWildDuckRaft, type DuckShore, type DuckShoreAnchor, type WildDuckRaft } from "./wild-duck-raft.ts";
import { finalSurfaceAt, finalSurfaceLocalSlopeAt, wildlifeLegOutsideIntercityRoad } from "./world-core.ts";

type DuckSurface = Pick<FinalSurface, "water" | "groundHeight" | "reservedUse" |
  "groundMaterialOwnerId" | "deckHeight" | "walkable" | "traversal">;

/** Preserve the world's separate ground and water channels. Wet lake ground
 * is normally marked non-walkable; that veto applies to the bank, not swimming.
 * Other waters, bridges and reserved surfaces are never legal duck terrain. */
export function duckShoreFromSurface(surface: DuckSurface, terrain: TerrainClass,
  lakeCode: string | null, gradient: number): DuckShore {
  const { water } = surface,
    unreserved = surface.deckHeight === null && surface.reservedUse === null && surface.groundMaterialOwnerId === null;
  if (water.kind === "none") {
    return { terrain, gradient, water: null, clearOfReservations: unreserved && surface.walkable &&
      (surface.traversal === "open" || surface.traversal === "difficult") };
  }
  const lake = water.kind === "lake" && lakeCode ? {
    kind: "lake" as const, id: lakeCode, surfaceElevation: water.level, depthM: water.level - surface.groundHeight,
  } : null;
  return { terrain, gradient, water: lake, clearOfReservations: unreserved && lake !== null };
}

/** Actual final SEED surface, not a rendered plane/ray hit or a terrain guess. */
export function worldDuckShoreAt(point: LonLat): DuckShore {
  const { x, z } = lonLatToSource(point.lon, point.lat), macro = macroSampleAt(point),
    final = finalSurfaceAt(x, z), terrain = climateSampleAt(point, undefined, macro).terrainClass,
    lakeCode = macro.domain === "Lake" ? macro.code : null,
    gradient = final.water.kind === "none" && final.walkable && final.deckHeight === null
      ? finalSurfaceLocalSlopeAt(x, z) : 0;
  return duckShoreFromSurface(final, terrain, lakeCode, gradient);
}

/** Authorize a designated anchor against actual world channels. This is not
 * anchor discovery or main-game wiring; absent a registry anchor, spawn none. */
export function worldWildDuckRaftAt(anchor: DuckShoreAnchor) {
  if (!macroLakes.some(lake => lake.code === anchor.lakeId)) return null;
  return resolveWildDuckRaft(anchor, WORLD_SEED, WORLD_FOUNDATION_VERSION, worldDuckShoreAt, (a,b)=>wildlifeLegOutsideIntercityRoad(
    lonLatToSource(a.lon,a.lat),lonLatToSource(b.lon,b.lat),1));
}

const SHORE_DIRECTIONS = 16;
const DRY_MARGIN_M = 4;
const WET_MARGIN_M = 3;
const EDGE_STEPS = 28;

function bearingTo(a: LonLat, b: LonLat) {
  const d = b.lon - a.lon;
  return Math.atan2(Math.sin(d) * Math.cos(b.lat),
    Math.cos(a.lat) * Math.sin(b.lat) - Math.sin(a.lat) * Math.cos(b.lat) * Math.cos(d));
}

/** At most one raft per canonical lake, with a bounded, SEED-addressed radial
 * palette. This builds a world placement, not a query for a nearby animal.
 * Bisection is only to pick candidate shoreline coordinates; final surface
 * checks must still prove every bank and wet lane sample independently. */
export function selectDuckRaftForLake(lake: Pick<LakeRecipe,"center"|"code"|"radiusRad"|"aspect"|"phase">,
  isSameLake: (point: LonLat) => boolean, resolve: (anchor: DuckShoreAnchor) => WildDuckRaft|null) {
  const envelope = lake.radiusRad * Math.max(1,lake.aspect) * 1.8 * CANONICAL_PLANET_RADIUS;
  if (!Number.isFinite(envelope) || envelope <= 2 * DRY_MARGIN_M || !isSameLake(lake.center)) return null;
  for(let i=0;i<SHORE_DIRECTIONS;i++) {
    const outward = lake.phase + i*2*Math.PI/SHORE_DIRECTIONS;
    let wet = 0, dry = envelope;
    if (isSameLake(duckOffset(lake.center,outward,dry))) continue;
    for(let step=0;step<EDGE_STEPS;step++) {
      const m = (wet+dry)/2;
      if(isSameLake(duckOffset(lake.center,outward,m))) wet=m;
      else dry=m;
    }
    const shore=duckOffset(lake.center,outward,dry+DRY_MARGIN_M);
    const raft=resolve({shore,inwardBearing:bearingTo(shore,lake.center),lakeId:lake.code,
      firstWetOffsetM:DRY_MARGIN_M+WET_MARGIN_M});
    if(raft) return raft;
  }
  return null;
}

/** Cached SEED placement for immutable foundation channels. Null is meaningful.
 * The calling view may look up an existing lake's placement but cannot choose
 * the placement, order the shore candidates, or alter the resolved membership. */
const seededRafts = new Map<string, WildDuckRaft|null>();
export function seededWildDuckRaftForLake(lakeCode:string) {
  const cached=seededRafts.get(lakeCode);
  if(cached !== undefined) return cached;
  const lake=macroLakes.find(candidate=>candidate.code===lakeCode);
  if(!lake) return null;
  const result=selectDuckRaftForLake(lake,point=>{
    const sample=macroSampleAt(point);
    return sample.domain==="Lake" && sample.code===lake.code;
  },worldWildDuckRaftAt);
  seededRafts.set(lakeCode,result);
  return result;
}

/** Presentation lookup. Distance only culls an existing SEED placement. A
 * conservative lake envelope avoids resolving every shoreline on each visit. */
export function wildDuckRaftNearFocus(focus: LonLat, halfHeightM:number) {
  if(!Number.isFinite(halfHeightM) || halfHeightM <= 0 || halfHeightM >= 80 ||
    !Number.isFinite(focus.lon) || !Number.isFinite(focus.lat)) return null;
  let distanceLimit=Math.min(110, halfHeightM*1.55+16),best:WildDuckRaft|null=null;
  for(const lake of macroLakes) {
    const bound=lake.radiusRad*Math.max(1,lake.aspect)*1.8*CANONICAL_PLANET_RADIUS;
    if(greatCircleDistance(focus,lake.center)>bound+distanceLimit+4) continue;
    const raft=seededWildDuckRaftForLake(lake.code);
    if(!raft) continue;
    const d=greatCircleDistance(focus,raft.shore);
    if(d<distanceLimit || (d===distanceLimit && best && raft.code<best.code)) {
      best=raft;
      distanceLimit=d;
    }
  }
  return best;
}


// Buffered observation may include rafts outside the normal presentation
// radius. Return canonical candidates only; the scene applies the exact
// rotated footprint to every wet lane rather than changing their placement.
export function wildDuckRaftsInMotionRange(focus: LonLat, distanceM: number): WildDuckRaft[] {
  const result: WildDuckRaft[] = [];
  // Every current certified lane is within 12 + 6 + 2.5 m of its shore.
  const limit = distanceM + 21;
  for (const lake of macroLakes) {
    const bound = lake.radiusRad * Math.max(1, lake.aspect) * 1.8 * CANONICAL_PLANET_RADIUS;
    if (greatCircleDistance(focus, lake.center) > bound + limit + 4) continue;
    const raft = seededWildDuckRaftForLake(lake.code);
    if (raft && greatCircleDistance(focus, raft.shore) <= limit) result.push(raft);
  }
  return result;
}
