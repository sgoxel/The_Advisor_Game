import {matchFailedResidentialFrontages,roadFrontageSearchWindows,type FrontageEvidence} from "./residential-frontage-repair.ts";
import {frontDoorReservedAcross,frontBenchAcrossCandidates,FRONT_BENCH_WIDTH_M,FRONT_BENCH_DEPTH_M} from "./front-yard-door-clearance.ts";
import { gateToLocal, SETTLEMENT_GATE_WIDTH_M, settlementGateWallLayout, type GateWallTerminal } from "./settlement-gate-geometry.ts";
import { mainStreetLampAnchors } from "./street-lighting.ts";
import { serviceEntranceOnFacade, type ServiceEntrance } from "./settlement-service-entrance.ts";
import { lampEntranceRectBlocked, lampDoorLandingBlocked, lampGateCorridorBlocked } from "./streetlamp-entrance-clearance.ts";
import { genericKeepDoorProjection } from "./keep-native-plan.ts";
import { residenceEntranceWidthM } from "./residence-dimensions.ts";
import { roadWidthM } from "./road-dimensions.ts";
export * from "./world-core.ts";
import { buildingName, familyName, gateName, streetNames, wallName, type BuildingKind } from "./names.ts";

import {
  featuresFor as coreFeaturesFor,
  finalSurfaceAt,
  digest,
  WORLD_SEED,
  WORLD_SIZE,
  GENERATOR_VERSION,
  type Feature as CoreFeature,
  type Tile,
} from "./world-core.ts";
import { nearbyPlaces, roadDistanceAt, roads, type Place } from "./geography.ts";
import { settlementHomeIndicesNear, settlementLotCount, settlementLotFor, SETTLEMENT_POPULATION } from "./settlement-exterior-core.ts";
import { settlementExteriorFor, settlementHomeFor, settlementHomeAnchorFor, settlementSpareHomeFor, settlementShopFor, visibleSettlementStreetSegments, GUARD_POST_BUILDING_WIDTH_M, type SettlementExteriorPlan, type SettlementPlotPlan } from "./settlement-exterior.ts";
import { naturalSurfaceAt } from "./hydrology.ts";
import { wrapSourceX } from "./planet.ts";
import { canonicalRoadBucketCells, canonicalRoadBucketX } from "./road-spatial-index.ts";
import { metresToSource, sourceUnitsPerMetreAt, physicalFootprintRadius, type HouseDimensions } from "./physical-scale.ts";

type MorphologyKind = CoreFeature["kind"] | "residence" | "service" | "street" | "street-joint" | "border" | "gate" | "guard-post" | "garden" | "path" | "roadside-tree" | "street-lamp" | "bench" | "planter" | "notice-board" | "trough" | "park" | "yard-prop";
type MorphologyFeature = {
  /** A coarse-LOD home omitted only from the normal map mesh. */
  fpsSupplement?: true;
  kind: MorphologyKind;
  x: number;
  z: number;
  y: number;
  code: string;
  variant: number;
  service?: string;
  ownerId?: string;
  /** Street and street-joint only: pavement width on each side (source units). */
  pavementWidth?: number;
  /** Café or restaurant run from a resident home (residence features only). */
  shop?: "cafe" | "restaurant";
  capacity?: number;
  residents?: number;
  label?: string;
  entranceX?: number;
  entranceZ?: number;
  serviceEntrance?: ServiceEntrance;
  serviceEntrancePath?: true;
  gateGeometry?: { inward: -1 | 1; leafSwing: number; enclosure: number; widthM: number; wallEnds: readonly GateWallTerminal[] };
  yawRad?: number;
  footprintWidth?: number;
  footprintDepth?: number;
  length?: number;
  fieldForm?: string;
  urban?: boolean;
  widthM?: number;
  depthM?: number;
  /** Park only: seeded outline ("rect" | "cut" | "octagon" | "round"); the footprint stays the widthM × depthM rectangle. */
  parkShape?: string;
  house?: HouseDimensions;
  /** Seeded proper name (names.ts): "The Gilded Boar", "Tanner's Lane", "Ashford House"… */
  name?: string;
};
type StreetHit = { id: string; width: number; distance: number; x: number; z: number };
type Resolved = { x: number; z: number } | null;
type Occupant = { x: number; z: number; radius: number };
type ResolvedSettlement = { staticAnchors: Map<string, Resolved>; staticOccupants: Occupant[]; homes: Map<string, Resolved>; homePlots?: Map<number, SettlementPlotPlan>; guardsReady?: boolean; frontageRepair?: NativeFrontageRepair };

export const SETTLEMENT_PRESENTATION_CACHE_LIMIT = 12;
const MAX_CACHED_HOME_ANCHORS = 2560;
const resolvedSettlements = new Map<string, ResolvedSettlement>();
const ROAD_BUCKET_SIZE = 2048;
const ROAD_CLEARANCE_SUPPORT = 64;
/** A bend turns a street joint on only beyond this angle (2 degrees). */
const JOINT_TURN = Math.PI / 90;
/** Street furniture repeats every 28 m along the main street and the first city ring. */
const FURNITURE_SPACING_M = 28;
/** Street furniture cycle: bench, planter, notice board, horse trough. [across, depth, label] */
const STREET_FURNITURE: Record<"bench" | "planter" | "notice-board" | "trough", readonly [number, number, string]> = {
  bench: [1.8, .6, "Bench"],
  planter: [1.4, .7, "Flower planter"],
  "notice-board": [2.2, .38, "Notice board"],
  trough: [1.7, .7, "Horse trough"],
};
/** Pavement on each side of city streets and village main streets, drawn as part of the street. */
const PAVEMENT_WIDTH_M = 1.8;
/** Household yard objects (metres, width across × depth along the object's own +z). Drawn by geometry.ts addYardProp. */
const YARD_PROP_SIZES = {
  woodpile: [1.9, 1.1], barrels: [1.3, .9], cart: [1.5, 2.4], washline: [3.2, .5], coop: [2.6, 2.2], "door-bench": [2.6, .6],
  beehives: [1.7, 1.0], trough: [1.9, .8], hayrack: [2.2, 1.1], pottery: [1.5, .9],
} as const;
type YardPropKind = keyof typeof YARD_PROP_SIZES;
const YARD_PROP_NAMES: Record<YardPropKind, string> = {
  woodpile: "Woodpile and chopping block", barrels: "Barrels", cart: "Hand cart", washline: "Washing line", coop: "Chicken coop", "door-bench": "Bench by the door",
  beehives: "Row of straw beehives", trough: "Stone water trough", hayrack: "Timber hay rack", pottery: "Stacked pots and jars",
};
/** Seeded yard choices per slot: [probability that the slot is used, weighted kinds]. Villages are busier than cities. */
const YARD_SLOTS: Record<"city" | "village", Record<"front" | "side" | "back", [number, [YardPropKind, number][]]>> = {
  village: {
    front: [.35, [["door-bench", 1]]],
    side: [.78, [["woodpile", .33], ["barrels", .22], ["cart", .16], ["trough", .17], ["hayrack", .12]]],
    back: [.74, [["washline", .30], ["coop", .24], ["cart", .13], ["beehives", .20], ["pottery", .13]]],
  },
  city: {
    front: [.2, [["door-bench", 1]]],
    side: [.55, [["barrels", .40], ["woodpile", .20], ["cart", .14], ["trough", .16], ["pottery", .10]]],
    back: [.55, [["washline", .54], ["cart", .14], ["coop", .10], ["beehives", .12], ["pottery", .10]]],
  },
};
const externalRoadBuckets = new Map<string, (typeof roads)[number][]>();
const roadBucketKey = (bx: number, bz: number) => `${bx}/${bz}`;
for (const road of roads) {
  // Settlement clearance uses the same canonical, shortest-seam path as transport queries.
  // Index actual supported segments, never the empty middle of a long bounding rectangle.
  for (const [bx, bz] of canonicalRoadBucketCells(road, ROAD_BUCKET_SIZE, ROAD_CLEARANCE_SUPPORT, WORLD_SIZE)) {
    const key = roadBucketKey(bx, bz), bucket = externalRoadBuckets.get(key) || [];
    bucket.push(road); externalRoadBuckets.set(key, bucket);
  }
}

function closestPointOnSegment(x: number, z: number, ax: number, az: number, bx: number, bz: number) {
  const dx = wrapSourceX(bx - ax), dz = bz - az, qx = wrapSourceX(x - ax), qz = z - az,
    denominator = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, (qx * dx + qz * dz) / denominator));
  return { x: wrapSourceX(ax + dx * t), z: az + dz * t, distance: Math.hypot(qx - dx * t, qz - dz * t) };
}
/**
 * Nearest settlement street. Searches the plan's 16 m street grid outward ring by ring and stops once
 * the covered radius exceeds the best distance; falls back to a full scan beyond four rings.
 */
function settlementStreetAt(plan: SettlementExteriorPlan, x: number, z: number): StreetHit | undefined {
  const grid = streetSegmentGrid(plan), rx = wrapSourceX(x - plan.centre.x), rz = z - plan.centre.z,
    cx = Math.floor(rx / STREET_CELL), cz = Math.floor(rz / STREET_CELL);
  let best: (StreetHit & { rx: number; rz: number }) | undefined;
  for (let ring = 0; ring <= 4; ring++) {
    for (let dx = -ring; dx <= ring; dx++) for (let dz = -ring; dz <= ring; dz++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
      for (const entry of grid.get(streetCellKey(cx + dx, cz + dz)) || []) {
        const point = closestPointOnSegment(rx, rz, entry.ax, entry.az, entry.bx, entry.bz);
        if (!best || point.distance < best.distance || (point.distance === best.distance && entry.id < best.id))
          best = { id: entry.id, width: entry.reach * 2, distance: point.distance, x: 0, z: 0, rx: point.x, rz: point.z };
      }
    }
    // Every point closer than `ring` whole cells has been searched.
    if (best && best.distance <= ring * STREET_CELL) break;
  }
  if (!best || best.distance > 4 * STREET_CELL) return settlementStreetAtFull(plan, x, z);
  return { id: best.id, width: best.width, distance: best.distance, x: wrapSourceX(plan.centre.x + best.rx), z: plan.centre.z + best.rz };
}
function settlementStreetAtFull(plan: SettlementExteriorPlan, x: number, z: number): StreetHit | undefined {
  let best: StreetHit | undefined;
  for (const street of plan.streets) for (let index = 1; index < street.points.length; index++) {
    const a = street.points[index - 1], b = street.points[index], point = closestPointOnSegment(x, z, a.x, a.z, b.x, b.z);
    if (!best || point.distance < best.distance || (point.distance === best.distance && street.id < best.id)) best = { id: street.id, width: street.width, ...point };
  }
  return best;
}
function externalRoadCandidates(x:number,z:number,radius:number){
  const wrappedX = wrapSourceX(x), bx = Math.floor(wrappedX / ROAD_BUCKET_SIZE), bz = Math.floor(z / ROAD_BUCKET_SIZE),
    reach = Math.max(0, Math.ceil(radius / ROAD_BUCKET_SIZE)), candidates = new Set<(typeof roads)[number]>();
  for (let dz = -reach; dz <= reach; dz++) for (let dx = -reach; dx <= reach; dx++)
    for (const road of externalRoadBuckets.get(roadBucketKey(canonicalRoadBucketX(bx + dx, ROAD_BUCKET_SIZE, WORLD_SIZE), bz + dz)) || []) candidates.add(road);
  return [...candidates];
}
function externalRoadClear(x:number,z:number,radius:number,includeCarriageway=false){
  const wrappedX=wrapSourceX(x);
  return externalRoadCandidates(x,z,radius).every(road=>roadDistanceAt(wrappedX,z,road)>radius+(includeCarriageway?metresToSource(roadWidthM(road)/2):0));
}
function roadsideClear(plan:SettlementExteriorPlan,x:number,z:number,radiusM:number){
  const radius=metresToSource(radiusM),street=settlementStreetAt(plan,x,z);
  return (!street||street.distance>street.width/2+radius)&&externalRoadClear(x,z,radius,true);
}
function borderClearance(place: Place, plan: SettlementExteriorPlan, x: number, z: number) {
  const qx = wrapSourceX(x - place.x), qz = z - place.z, polygon = plan.border.map((point) => ({ x: wrapSourceX(point.x - place.x), z: point.z - place.z }));
  let inside = false, distance = Infinity;
  for (let index = 0; index < polygon.length; index++) {
    const a = polygon[index], b = polygon[(index + 1) % polygon.length], dx = b.x - a.x, dz = b.z - a.z,
      denominator = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((qx - a.x) * dx + (qz - a.z) * dz) / denominator));
    distance = Math.min(distance, Math.hypot(qx - (a.x + dx * t), qz - (a.z + dz * t)));
    if ((a.z > qz) !== (b.z > qz)) {
      const crossingX = a.x + (qz - a.z) * dx / (b.z - a.z);
      if (qx < crossingX) inside = !inside;
    }
  }
  return inside ? distance : -distance;
}
/** A park's whole outline (every ~3 m plus the corners) must keep its street, a 1.8 m pavement and a 0.5 m margin away. */
function parkPerimeterClear(plan: SettlementExteriorPlan, widthM: number, depthM: number, yawRad: number, centre: { x: number; z: number }) {
  const metric = sourceUnitsPerMetreAt(centre.z), c = Math.cos(yawRad), s = Math.sin(yawRad), pavement = metresToSource(PAVEMENT_WIDTH_M + .5),
    clear = (u: number, v: number) => {
      // Local width coordinate u and depth coordinate v (metres) back to source units, the inverse of insideYawedRect.
      const street = settlementStreetAt(plan, wrapSourceX(centre.x + (u * c + v * s) * metric.x), centre.z + (-u * s + v * c) * metric.z);
      return !street || street.distance >= street.width * .5 + pavement;
    }, hw = widthM / 2, hd = depthM / 2, stepsU = Math.max(1, Math.ceil(widthM / 3)), stepsV = Math.max(1, Math.ceil(depthM / 3));
  for (let i = 0; i <= stepsU; i++) {
    const u = -hw + widthM * i / stepsU;
    if (!clear(u, -hd) || !clear(u, hd)) return false;
  }
  for (let i = 1; i < stepsV; i++) {
    const v = -hd + depthM * i / stepsV;
    if (!clear(-hw, v) || !clear(hw, v)) return false;
  }
  return true;
}
function candidateLegal(place: Place, plan: SettlementExteriorPlan, plot: SettlementPlotPlan, candidate: { x: number; z: number }) {
  const surface = finalSurfaceAt(candidate.x, candidate.z);
  if (surface.groundHeight < .2 || surface.water.kind !== "none" || !surface.walkable) return false;
  const radius = plot.clearanceRadius,
    // A park is a flat footprint: its reach from roads and streets is half its depth, not the circumscribed circle.
    reach = plot.kind === "park" && plot.depthM !== undefined ? metresToSource(plot.depthM * .5) : radius,
    roadReserve = reach + metresToSource(plot.kind === "house" ? 2 : 6);
  if (!externalRoadClear(candidate.x, candidate.z, roadReserve)) return false;
  const street = settlementStreetAt(plan, candidate.x, candidate.z);
  if (street && street.distance < street.width * .5 + (plot.kind === "park" ? reach : radius * .78)) return false;
  if (plot.kind === "park" && plot.widthM !== undefined && plot.depthM !== undefined && !parkPerimeterClear(plan, plot.widthM, plot.depthM, plot.yawRad, candidate)) return false;
  if (plot.kind !== "field" && plan.gates.some((gate) => Math.hypot(wrapSourceX(candidate.x - gate.x), candidate.z - gate.z) < radius + metresToSource(12))) return false;
  if (plot.kind !== "field" && borderClearance(place, plan, candidate.x, candidate.z) < radius + metresToSource(3)) return false;
  const sampleRadius = plot.kind === "house" ? Math.max(.24, Math.min(.58, radius * .62)) : plot.kind === "field" ? metresToSource(14) : Math.min(metresToSource(20), Math.max(metresToSource(4), radius * .55)),
    samples = plot.kind === "house" ? [[0, 0], [-sampleRadius, -sampleRadius], [sampleRadius, sampleRadius]] : [[0,0],[-sampleRadius,-sampleRadius],[-sampleRadius,sampleRadius],[sampleRadius,-sampleRadius],[sampleRadius,sampleRadius]];
  for (const [dx, dz] of samples) {
    const point = finalSurfaceAt(candidate.x + dx, candidate.z + dz);
    if (point.water.kind !== "none" || !point.walkable || Math.abs(point.groundHeight - surface.groundHeight) > (plot.kind === "field" ? .1 : .28)) return false;
  }
  if ((plot.kind === "house" || plot.kind === "service" || plot.kind === "park" || plot.kind === "keep") && street) {
    const midpoint = { x: wrapSourceX((candidate.x + street.x) * .5), z: (candidate.z + street.z) * .5 }, point = finalSurfaceAt(midpoint.x, midpoint.z);
    if (point.water.kind !== "none" || !point.walkable) return false;
  }
  return true;
}
function overlaps(occupants: readonly Occupant[], x: number, z: number, radius: number) {
  return occupants.some((other) => Math.hypot(wrapSourceX(x - other.x), z - other.z) < radius + other.radius);
}
type StreetSegmentEntry = { id: string; reach: number; ax: number; az: number; bx: number; bz: number };
const STREET_CELL = metresToSource(16);
const streetSegmentGrids = new WeakMap<SettlementExteriorPlan, Map<number, StreetSegmentEntry[]>>();
const streetCellKey = (cx: number, cz: number) => (cx + 1_000_000) * 2_000_003 + cz + 1_000_000;
/** Every street segment of a plan bucketed in 16 m cells, relative to the settlement centre. Cached per plan. */
function streetSegmentGrid(plan: SettlementExteriorPlan) {
  const cached = streetSegmentGrids.get(plan);
  if (cached) return cached;
  const grid = new Map<number, StreetSegmentEntry[]>();
  for (const street of plan.streets) for (let index = 1; index < street.points.length; index++) {
    const a = street.points[index - 1], b = street.points[index],
      ax = wrapSourceX(a.x - plan.centre.x), az = a.z - plan.centre.z, bx = ax + wrapSourceX(b.x - a.x), bz = b.z - plan.centre.z,
      entry: StreetSegmentEntry = { id: street.id, reach: street.width * .5, ax, az, bx, bz };
    for (let cx = Math.floor(Math.min(ax, bx) / STREET_CELL); cx <= Math.floor(Math.max(ax, bx) / STREET_CELL); cx++)
      for (let cz = Math.floor(Math.min(az, bz) / STREET_CELL); cz <= Math.floor(Math.max(az, bz) / STREET_CELL); cz++) {
        const key = streetCellKey(cx, cz), bucket = grid.get(key) || [];
        bucket.push(entry);
        grid.set(key, bucket);
      }
  }
  streetSegmentGrids.set(plan, grid);
  return grid;
}
/** True when a point is closer than a street's half-width plus `slack` to any street of the plan other than `ownId`. */
function nearOtherStreet(plan: SettlementExteriorPlan, ownId: string, x: number, z: number, slack: number) {
  const grid = streetSegmentGrid(plan), rx = wrapSourceX(x - plan.centre.x), rz = z - plan.centre.z,
    cx = Math.floor(rx / STREET_CELL), cz = Math.floor(rz / STREET_CELL);
  // Reach (under 0.4 source units) is far below one cell, so the 3x3 neighbourhood holds every candidate segment.
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++)
    for (const entry of grid.get(streetCellKey(cx + dx, cz + dz)) || []) {
      if (entry.id !== ownId && closestPointOnSegment(rx, rz, entry.ax, entry.az, entry.bx, entry.bz).distance < entry.reach + slack) return true;
    }
  return false;
}
/** Metre containment in a rectangle yawed by `yawRad` (depth along the yaw, width across it), as the lamp and house tests use. */
function insideYawedRect(x: number, z: number, cx: number, cz: number, yawRad: number, widthM: number, depthM: number, marginM: number) {
  const metric = sourceUnitsPerMetreAt(cz), dx = wrapSourceX(x - cx) / metric.x, dz = (z - cz) / metric.z, c = Math.cos(yawRad), s = Math.sin(yawRad);
  return Math.abs(dx * c - dz * s) < widthM / 2 + marginM && Math.abs(dx * s + dz * c) < depthM / 2 + marginM;
}
/** True when a point lies within `marginM` of a resident house footprint. Only homes near the point are resolved. */
function homeFootprintHit(place: Place, plan: SettlementExteriorPlan, resolution: ResolvedSettlement, x: number, z: number, marginM: number) {
  const metric = sourceUnitsPerMetreAt(z), reachX = 16 * metric.x, reachZ = 16 * metric.z;
  for (const index of effectiveHomeIndicesNear(place,plan,resolution,x - reachX, x + reachX, z - reachZ, z + reachZ)) {
    const plot = resolveHome(place, plan, resolution, index), home = resolution.homes.get(plot.id);
    if (home && plot.widthM !== undefined && plot.depthM !== undefined && insideYawedRect(x, z, home.x, home.z, plot.yawRad, plot.widthM, plot.depthM, marginM)) return true;
  }
  return false;
}
function rememberResolution(placeCode: string, resolution: ResolvedSettlement) {
  resolvedSettlements.delete(placeCode);
  resolvedSettlements.set(placeCode, resolution);
  while (resolvedSettlements.size > SETTLEMENT_PRESENTATION_CACHE_LIMIT) resolvedSettlements.delete(resolvedSettlements.keys().next().value!);
  return resolution;
}
function resolveStaticPlan(place: Place, plan: SettlementExteriorPlan) {
  const cached = resolvedSettlements.get(place.code);
  if (cached) return rememberResolution(place.code, cached);
  const staticAnchors = new Map<string, Resolved>(), staticOccupants: Occupant[] = [];
  for (const plot of plan.plots) {
    let chosen: Resolved = null;
    for (const candidate of plot.candidates) {
      if (!candidateLegal(place, plan, plot, candidate) || overlaps(staticOccupants, candidate.x, candidate.z, plot.clearanceRadius)) continue;
      chosen = candidate; staticOccupants.push({ x: candidate.x, z: candidate.z, radius: plot.clearanceRadius }); break;
    }
    staticAnchors.set(plot.id, chosen);
  }
  return rememberResolution(place.code, { staticAnchors, staticOccupants, homes: new Map() });
}
/** Extra frontage options must not extend through a different resident's
 * original owned house. Only nearby SEED lots are examined. */
function conflictsWithAssignedHome(place: Place, plan: SettlementExteriorPlan,
  index: number, candidate: { x: number; z: number }, radius: number) {
  const reach = radius + metresToSource(12);
  return settlementHomeIndicesNear(place, candidate.x - reach, candidate.x + reach,
    candidate.z - reach, candidate.z + reach).some(other => {
    if (other === index) return false;
    const home = settlementHomeFor(place, other, plan), point = home.candidates[0];
    return Math.hypot(wrapSourceX(candidate.x - point.x), candidate.z - point.z) <
      radius + home.clearanceRadius;
  });
}
function guardHomeCount(plan: SettlementExteriorPlan) {
  return plan.gates.reduce((sum, gate) => sum + gate.guardPosts.length * 2, 0);
}
/** Reserve mandatory guard homes in fixed SEED order so direct resident lookup,
 * LOD, tile emission, and unload/revisit cannot change which guard receives
 * the finite vacant frontage. Every chosen house keeps its unique owner ID. */
function resolveGuardHomes(place: Place, plan: SettlementExteriorPlan, resolution: ResolvedSettlement) {
  if (resolution.guardsReady) return;
  const plots = resolution.homePlots || (resolution.homePlots = new Map<number, SettlementPlotPlan>()),
    reserved: Occupant[] = [], usedSpare = new Set<number>(),
    count = guardHomeCount(plan);
  for (let index = 6; index < 6 + count; index++) {
    let plot = settlementHomeFor(place, index, plan), chosen: Resolved = null;
    for (const [attempt, candidate] of plot.candidates.entries()) {
      if (overlaps(resolution.staticOccupants, candidate.x, candidate.z, plot.clearanceRadius) ||
          overlaps(reserved, candidate.x, candidate.z, plot.clearanceRadius) ||
          !candidateLegal(place, plan, plot, candidate) ||
          (attempt >= 11 && conflictsWithAssignedHome(place, plan, index, candidate, plot.clearanceRadius))) continue;
      chosen = candidate; break;
    }
    if (!chosen) for (let ordinal = 0,
      vacant = Math.max(0, settlementLotCount(place) - SETTLEMENT_POPULATION[place.kind]);
      ordinal < vacant; ordinal++) {
      if (usedSpare.has(ordinal)) continue;
      const spare = settlementSpareHomeFor(place, index, ordinal, plan);
      if (!spare) continue;
      const point = spare.candidates.find(candidate =>
        !overlaps(resolution.staticOccupants, candidate.x, candidate.z, spare.clearanceRadius) &&
        !overlaps(reserved, candidate.x, candidate.z, spare.clearanceRadius) &&
        !conflictsWithAssignedHome(place, plan, index, candidate, spare.clearanceRadius) &&
        candidateLegal(place, plan, spare, candidate));
      if (!point) continue;
      plot = spare; chosen = point; usedSpare.add(ordinal); break;
    }
    plots.set(index, plot);
    resolution.homes.set(plot.id, chosen);
    if (chosen) reserved.push({ ...chosen, radius: plot.clearanceRadius });
  }
  resolution.guardsReady = true;
}
/** Resolve a unique owned frontage lazily while protecting required guard
 * reservations and exact street/water/wall/building placement constraints. */
function resolveLegacyHome(place: Place, plan: SettlementExteriorPlan, resolution: ResolvedSettlement, index: number) {
  const plots = resolution.homePlots || (resolution.homePlots = new Map<number, SettlementPlotPlan>());
  if (index >= 6 && index < 6 + guardHomeCount(plan)) resolveGuardHomes(place, plan, resolution);
  let plot = plots.get(index);
  if (plot) return plot;
  plot = settlementHomeFor(place, index, plan);
  let chosen: Resolved = null;
  for (const [attempt, candidate] of plot.candidates.entries()) {
    if (overlaps(resolution.staticOccupants, candidate.x, candidate.z, plot.clearanceRadius) ||
        !candidateLegal(place, plan, plot, candidate) ||
        (attempt >= 11 && conflictsWithAssignedHome(place, plan, index, candidate, plot.clearanceRadius))) continue;
    chosen = candidate; break;
  }
  plots.set(index, plot);
  resolution.homes.set(plot.id, chosen);
  return plot;
}
/** Front-wall centre in the same physical local frame used by geometry.ts
 * for the house's painted door (local +Z after yaw). Nearest-street rays can
 * choose a crossing side street instead of the lot's assigned frontage; that
 * made the Simulation entrance disagree with the rendered wall. */
export function settlementFrontWallDoor(
  point: { x: number; z: number }, plot: Pick<SettlementPlotPlan, "depthM" | "depth" | "yawRad">,
): { x: number; z: number } {
  const halfDepthM = (plot.depthM ?? plot.depth / metresToSource(1)) * .5;
  const metric = sourceUnitsPerMetreAt(point.z);
  return {
    x: wrapSourceX(point.x + Math.sin(plot.yawRad) * metric.x * halfDepthM),
    z: point.z + Math.cos(plot.yawRad) * metric.z * halfDepthM,
  };
}

/** Draw a house's approach only OUTSIDE its actual rendered front wall.
 * A closer junction side-street must not create a fake walkway through a
 * building. Returning null is safer than depicting an impossible connector. */
export function settlementFrontDoorWalkway(
  door: { x: number; z: number }, yawRad: number,
  street?: { x: number; z: number; width: number },
): { x: number; z: number; yawRad: number; length: number } | null {
  if (!street) return null;
  const dx = wrapSourceX(street.x - door.x), dz = street.z - door.z,
    metric = sourceUnitsPerMetreAt(door.z),
    eastM = dx / metric.x, northM = dz / metric.z,
    distanceM = Math.hypot(eastM, northM);
  if (distanceM < 1e-6) return null;
  // Use the canonical physical metric (east and north differ with latitude);
  // source-space angles would choose the wrong frontage at high latitude.
  const ux = eastM / distanceM, uz = northM / distanceM;
  if (ux * Math.sin(yawRad) + uz * Math.cos(yawRad) < .65) return null;
  const streetEdgeFraction = 1 - street.width / (2 * Math.hypot(dx, dz));
  const lengthM = distanceM * streetEdgeFraction;
  if (lengthM <= 1.2 || lengthM >= 40) return null;
  const midpoint = streetEdgeFraction / 2;
  return { x: wrapSourceX(door.x + dx * midpoint), z: door.z + dz * midpoint,
    yawRad: Math.atan2(ux, uz), length: metresToSource(lengthM) };
}

/** Shared real facade/path derivation: emission and lamp clearance cannot diverge. */
function settlementPlotFacade(plan:SettlementExteriorPlan,plot:SettlementPlotPlan,point:{x:number;z:number}){
  const kind: MorphologyKind = plot.kind === "house" ? "residence" : plot.kind === "service" ? "service" : plot.kind,
    street = settlementStreetAt(plan, point.x, point.z), dx = street ? wrapSourceX(street.x - point.x) : 0, dz = street ? street.z - point.z : 0,
      distance = Math.hypot(dx, dz),
      // Open trading areas have no solid facade to receive a door.
      serviceEntry = kind === "service" && plot.service !== "market" && plot.service !== "merchant"
        ? serviceEntranceOnFacade(point, plot, street, plot.service) : null,
      // The door sits on the front wall (half the depth towards the street), never inside the footprint.
      edgeOffset = Math.min(distance * .9, plot.kind === "field" ? Math.max(metresToSource(2), Math.min(plot.width, plot.depth) * .42) : plot.depth * .5),
      door = plot.kind === "house" ? settlementFrontWallDoor(point, plot)
        : serviceEntry ? serviceEntry.door : street && distance > 0 ? { x: wrapSourceX(point.x + dx / distance * edgeOffset), z: point.z + dz / distance * edgeOffset } : point;
  const keepEntry=kind==="keep"?genericKeepDoorProjection(WORLD_SEED,{kind,code:`${WORLD_SEED}/${GENERATOR_VERSION}/F/${plan.placeId}/${plot.id}`,x:point.x,z:point.z,yawRad:plot.yawRad,widthM:plot.widthM,depthM:plot.depthM,entranceX:door.x,entranceZ:door.z,ownerId:plot.ownerId}):undefined;
  return {kind,street,dx,dz,distance,edgeOffset,door,serviceEntry,keepEntry};
}
function settlementPlotApproach(plan:SettlementExteriorPlan,plot:SettlementPlotPlan,facade:ReturnType<typeof settlementPlotFacade>){
 const {kind,street,dx,dz,distance,edgeOffset,door,serviceEntry,keepEntry}=facade;
    // The home path starts at the real front-wall door, not a nearest-road
    // ray from the house centre. Reject perpendicular/rear streets at junctions.
    const houseApproach = kind === "residence"
      ? settlementFrontDoorWalkway(door, plot.yawRad, settlementStreetAt(plan, door.x, door.z)) : null;
    const pathLength = street ? distance - edgeOffset - street.width * .5 : 0;
    const serviceApproach = serviceEntry && street
      ? settlementFrontDoorWalkway(door, plot.yawRad + serviceEntry.entrance.wallYaw, street) : null;
    const keepApproach=keepEntry&&street?settlementFrontDoorWalkway(keepEntry,plot.yawRad,street):null;
    const ordinaryApproach = !serviceEntry && !keepEntry && kind !== "residence" && street && distance > 0 &&
      pathLength > metresToSource(1.2) && pathLength < metresToSource(40)
      ? { x: wrapSourceX(door.x + dx / distance * pathLength * .5),
        z: door.z + dz / distance * pathLength * .5,
        yawRad: Math.atan2(dx, dz), length: pathLength } : null;
    const approach = houseApproach ?? serviceApproach ?? keepApproach ?? ordinaryApproach;
 return {approach,serviceApproach};
}
type LampEntranceReservation={plot:SettlementPlotPlan;facade:ReturnType<typeof settlementPlotFacade>;approach:ReturnType<typeof settlementPlotApproach>["approach"]};
/** A bounded lot query per lamp anchor, including displaced guard homes.
 * 40m maximum native path + 5m maximum home half-depth + 6m candidate
 * fallback + generous margin for nominal-depth shifts and lamp offsets. */
function lampEntranceReservations(place:Place,plan:SettlementExteriorPlan,resolution:ResolvedSettlement,candidates:readonly {x:number;z:number}[],cached:Map<string,LampEntranceReservation>){
 const result:LampEntranceReservation[]=[];
 const add=(plot:SettlementPlotPlan,point:{x:number;z:number})=>{
   let entry=cached.get(plot.id);
   if(!entry){
     const facade=settlementPlotFacade(plan,plot,point),{approach}=settlementPlotApproach(plan,plot,facade);
     entry={plot,facade,approach};cached.set(plot.id,entry);
   }
   result.push(entry);
 };
 // Static service/keep paths are authored by the same bounded plan, not
 // inferred from an arbitrary road. Open trading plots retain their real path.
 for(const plot of plan.plots){
   if(plot.kind!=="service"&&plot.kind!=="keep")continue;
   const point=resolution.staticAnchors.get(plot.id);if(point)add(plot,point);
 }
 const origin=candidates[0];if(!origin)return result;
 const metric=sourceUnitsPerMetreAt(origin.z),reach=64,
   dx=candidates.map(p=>wrapSourceX(p.x-origin.x)),zs=candidates.map(p=>p.z),
   indices=new Set(effectiveHomeIndicesNear(place,plan,resolution,origin.x+Math.min(...dx)-reach*metric.x,
     origin.x+Math.max(...dx)+reach*metric.x,Math.min(...zs)-reach*metric.z,Math.max(...zs)+reach*metric.z));
 for(let i=6;i<6+guardHomeCount(plan);i++)indices.add(i);
 for(const index of indices){
   const plot=resolveHome(place,plan,resolution,index),home=resolution.homes.get(plot.id);
   if(home)add(plot,home);
 }
 return result;
}
function lampEntranceBlocked(point:{x:number;z:number},entry:LampEntranceReservation){
 const {plot,facade,approach}=entry;
 if(approach&&lampEntranceRectBlocked(point,approach,1.2,approach.length/metresToSource(1)))return true;
 if(facade.kind==="residence"&&plot.widthM!==undefined&&plot.depthM!==undefined)
   return lampDoorLandingBlocked(point,facade.door,plot.yawRad,residenceEntranceWidthM(plot.widthM,plot.depthM,plot.house));
 if(facade.keepEntry)return lampDoorLandingBlocked(point,facade.keepEntry,plot.yawRad,1.74);
 if(facade.serviceEntry)
   return lampDoorLandingBlocked(point,facade.door,plot.yawRad+facade.serviceEntry.entrance.wallYaw,facade.serviceEntry.entrance.width);
 return false;
}

type NativeFrontageRepair={
  centres:Map<number,{x:number;z:number}>;
  grid:Map<string,number[]>;
  candidates:number;
  unresolved:number;
  roadCandidates:number;
  roadUnresolved:number;
  roadPassEvaluated:boolean;
};
const REPAIR_CELL=metresToSource(64);
/** Stage A only: discover existing ordinary addresses whose nominal candidate
 * intersects actual resolved public reservations, then preserve all homes
 * accepted by the old native resolver. No population-wide pass, no rebuild
 * of SEED lot permutation. One cached sparse result per current settlement
 * resolution; if capacity is exhausted, no fabricated house or door. */
type RetainedFrontage=Readonly<{ordinal:number;plot:SettlementPlotPlan;point:{x:number;z:number}}>;
/** Bounded actual road segment windows in the same local wrapped frame as
 * native parcel buckets. Max house depth10m, nominal shift<=3.3m, existing
 * fallback <=6m and clearance+2m<=7.35m. A conservative 20m metric halo
 * covers the nominal lot of any candidate with this reserve hit. */
function externalRoadFrontageHomeIndices(place:Place,plan:SettlementExteriorPlan):number[]{
 const xs=plan.border.map(p=>wrapSourceX(p.x-place.x)),zs=plan.border.map(p=>p.z-place.z);
 const metre=metresToSource(1),metric=sourceUnitsPerMetreAt(place.z),
  pad=20*Math.max(metre,metric.x,metric.z),
  bounds={minX:Math.min(...xs)-pad,maxX:Math.max(...xs)+pad,minZ:Math.min(...zs)-pad,maxZ:Math.max(...zs)+pad};
 const reach=Math.max(Math.abs(bounds.minX),Math.abs(bounds.maxX),Math.abs(bounds.minZ),Math.abs(bounds.maxZ));
 const found=new Set<number>(),queriedCells=new Set<string>();
 for(const road of externalRoadCandidates(place.x,place.z,reach)){
   const points=road.centerline&&road.centerline.length>1?road.centerline:[{x:road.fromX,z:road.fromZ},{x:road.toX,z:road.toZ}];
   for(let j=1;j<points.length;j++){
     const a=points[j-1],b=points[j],am=sourceUnitsPerMetreAt(a.z),bm=sourceUnitsPerMetreAt(b.z),
       halo=20*Math.max(metre,metric.x,metric.z,am.x,am.z,bm.x,bm.z);
     const ax=wrapSourceX(a.x-place.x),bx=ax+wrapSourceX(b.x-a.x),az=a.z-place.z,bz=b.z-place.z;
     // Shortest source seam; local envelope never spans a whole planet.
     for(const shift of [-WORLD_SIZE,0,WORLD_SIZE]){
       for(const w of roadFrontageSearchWindows({x:ax+shift,z:az},{x:bx+shift,z:bz},bounds,halo,REPAIR_CELL)){
         // Query each native-size local cell once even where adjacent
         // segments/halo windows overlap. No repeated whole-area scan.
         for(let cx=Math.floor(w.minX/REPAIR_CELL);cx<=Math.floor(w.maxX/REPAIR_CELL);cx++)
           for(let cz=Math.floor(w.minZ/REPAIR_CELL);cz<=Math.floor(w.maxZ/REPAIR_CELL);cz++){
             const key=cx+"/"+cz;if(queriedCells.has(key))continue;queriedCells.add(key);
             const x0=Math.max(bounds.minX,cx*REPAIR_CELL),x1=Math.min(bounds.maxX,(cx+1)*REPAIR_CELL),
                   z0=Math.max(bounds.minZ,cz*REPAIR_CELL),z1=Math.min(bounds.maxZ,(cz+1)*REPAIR_CELL);
             if(x0>=x1||z0>=z1)continue;
             for(const index of settlementHomeIndicesNear(place,place.x+x0,place.x+x1,place.z+z0,place.z+z1))found.add(index);
           }
       }
     }
   }
 }
 return [...found].sort((a,b)=>a-b);
}
function nativeFrontageRepair(place:Place,plan:SettlementExteriorPlan,resolution:ResolvedSettlement):NativeFrontageRepair{
 const cached=resolution.frontageRepair;if(cached)return cached;
 const empty:NativeFrontageRepair={centres:new Map(),grid:new Map(),candidates:0,unresolved:0,roadCandidates:0,roadUnresolved:0,roadPassEvaluated:false};
 // Existing guard reservations are resolved before any spare matching,
 // only if a failed owner actually asks for a spare.
 const publicOccupants=plan.plots.flatMap(plot=>{
   if(plot.kind!=="service"&&plot.kind!=="park"&&plot.kind!=="keep"&&plot.kind!=="well")return [];
   const point=resolution.staticAnchors.get(plot.id);
   return point?[{...point,radius:plot.clearanceRadius}]:[];
 });
 const population=SETTLEMENT_POPULATION[place.kind],guardEnd=6+guardHomeCount(plan);
 const possible=new Set<number>();
 for(const p of publicOccupants){
   const metric=sourceUnitsPerMetreAt(p.z);
   // All native house depths <=10m, nominal depth offset <=3.3m,
   // clearance max <=5.35m; a conservative 16m halo covers candidate0.
   const reach=p.radius+16*Math.max(metric.x,metric.z,metresToSource(1));
   for(const index of settlementHomeIndicesNear(place,p.x-reach,p.x+reach,p.z-reach,p.z+reach))
     if(!(index>=6&&index<guardEnd))possible.add(index);
 }
 const failed:number[]=[];
 for(const index of [...possible].sort((a,b)=>a-b)){
   const plot=settlementHomeFor(place,index,plan),point=plot.candidates[0];
   if(!overlaps(publicOccupants,point.x,point.z,plot.clearanceRadius))continue;
   const baseline=resolveLegacyHome(place,plan,resolution,index);
   if(!resolution.homes.get(baseline.id))failed.push(index);
 }
 empty.candidates=possible.size;
 const retained:RetainedFrontage[]=[];
 function apply(proposed:ReturnType<typeof proposeNativeSpareFrontageRepairs>,pass:"public"|"road"){
   for(const entry of proposed.results){
     if(entry.kind!=="admitted"){if(pass==="public")empty.unresolved++;else empty.roadUnresolved++;continue;}
     const p=proposed.proposals.get(entry.owner.ownerId);
     if(!p||resolution.homes.get(entry.owner.homeId))throw new Error("frontage baseline changed during reservation");
     resolution.homePlots!.set(entry.owner.index,p.plot);
     resolution.homes.set(p.plot.id,p.point);
     retained.push({ordinal:entry.parcel.ordinal,plot:p.plot,point:p.point});
     empty.centres.set(entry.owner.index,p.point);
     const key=Math.floor(wrapSourceX(p.point.x-place.x)/REPAIR_CELL)+"/"+Math.floor((p.point.z-place.z)/REPAIR_CELL);
     const bucket=empty.grid.get(key)??[];bucket.push(entry.owner.index);empty.grid.set(key,bucket);
   }
 }
 const spareCount=Math.max(0,settlementLotCount(place)-population);
 if(failed.length&&spareCount){
   // Canonical generation cannot depend on mutable player save/profile state.
   // Protected save/history compatibility remains an explicit release gate.
   apply(proposeNativeSpareFrontageRepairs(place,failed,new Set()),"public");
 }else empty.unresolved=failed.length;
 // Separate second pass, preserving the already accepted public allocations.
 // Local macro segments query existing parcel buckets; only genuine absent
 // owners with at least one actual external-road first refusal are eligible.
 // No new street, extra placement offsets, or lowered road reserve.
 if(retained.length<spareCount){
   empty.roadPassEvaluated=true;
   const excluded=new Set(failed),roadPossible=externalRoadFrontageHomeIndices(place,plan);
   const roadFailed:number[]=[];
   for(const index of roadPossible){
     if(index>=6&&index<guardEnd||excluded.has(index)||empty.centres.has(index))continue;
     const plot=settlementHomeFor(place,index,plan);
     // The road distance (each segment's scaled metric, min over segments)
     // cannot decrease by more than the source displacement. One conservative
     // reserve query excludes the whole original candidate envelope cheaply;
     // exact legacy resolver and exact first-refusal prefix still decide.
     const first=plot.candidates[0],travel=Math.max(...plot.candidates.map(p=>Math.hypot(wrapSourceX(p.x-first.x),p.z-first.z)));
     if(externalRoadClear(first.x,first.z,plot.clearanceRadius+metresToSource(2)+travel))continue;
     const baseline=resolveLegacyHome(place,plan,resolution,index);
     if(resolution.homes.get(baseline.id))continue;
     if(!plot.candidates.some(p=>{
       if(overlaps(resolution.staticOccupants,p.x,p.z,plot.clearanceRadius))return false;
       const surface=finalSurfaceAt(p.x,p.z);
       return surface.groundHeight>=.2&&surface.water.kind==="none"&&surface.walkable&&
          !externalRoadClear(p.x,p.z,plot.clearanceRadius+metresToSource(2));
     }))continue;
     roadFailed.push(index);
   }
   empty.roadCandidates=roadPossible.length;
   if(roadFailed.length)apply(proposeNativeSpareFrontageRepairs(place,roadFailed,new Set(),retained),"road");
 }
 resolution.frontageRepair=empty;return empty;
}
function resolveHome(place:Place,plan:SettlementExteriorPlan,resolution:ResolvedSettlement,index:number){
 nativeFrontageRepair(place,plan,resolution);
 return resolveLegacyHome(place,plan,resolution,index);
}
/** Effective index includes only sparse relocated centres in this rectangle;
 * old nominal lots for repaired owners are not returned. The unchanged
 * baseline index remains authoritative for unaffected houses. */
function effectiveHomeIndicesNear(place:Place,plan:SettlementExteriorPlan,resolution:ResolvedSettlement,minX:number,maxX:number,minZ:number,maxZ:number){
 const repair=nativeFrontageRepair(place,plan,resolution);
 const baseline=settlementHomeIndicesNear(place,minX,maxX,minZ,maxZ);
 if(!repair.centres.size)return baseline;
 const indices=new Set(baseline.filter(i=>!repair.centres.has(i)));
 const rx0=wrapSourceX(minX-place.x),rx1=rx0+(maxX-minX),rz0=minZ-place.z,rz1=maxZ-place.z;
 for(let cx=Math.floor(rx0/REPAIR_CELL);cx<=Math.floor(rx1/REPAIR_CELL);cx++)for(let cz=Math.floor(rz0/REPAIR_CELL);cz<=Math.floor(rz1/REPAIR_CELL);cz++)
   for(const index of repair.grid.get(cx+"/"+cz)??[]){
     const p=repair.centres.get(index)!;
     const dx=wrapSourceX(p.x-minX);
     if(dx>=0&&dx<maxX-minX&&p.z>=minZ&&p.z<maxZ)indices.add(index);
   }
 return [...indices].sort((a,b)=>a-b);
}
/** Preserve all existing nominal spatial facts; repaired owners alone use
 * their one actual native centre for home and derived work/schedule facts. */
export function effectiveSettlementHomeAnchorFor(place:Place,index:number,plan=settlementExteriorFor(place)){
 const resolution=resolveStaticPlan(place,plan);
 return nativeFrontageRepair(place,plan,resolution).centres.get(index)??settlementHomeAnchorFor(place,index,plan);
}
/** Read-only acceptance evidence, not a new mutable ownership store. */
export function settlementFrontageRepairEvidence(place:Place){
 const plan=settlementExteriorFor(place),resolution=resolveStaticPlan(place,plan),r=nativeFrontageRepair(place,plan,resolution);
 return {candidateOwners:r.candidates,unresolved:r.unresolved,roadCandidateOwners:r.roadCandidates,roadUnresolved:r.roadUnresolved,roadPassEvaluated:r.roadPassEvaluated,centres:[...r.centres].map(([index,centre])=>({index,centre}))};
}
export function effectiveSettlementHomeIndicesNear(place:Place,minX:number,maxX:number,minZ:number,maxZ:number){
 const plan=settlementExteriorFor(place),resolution=resolveStaticPlan(place,plan);
 return effectiveHomeIndicesNear(place,plan,resolution,minX,maxX,minZ,maxZ);
}

/** Resolve one canonical home against the same legal lot and street frontage as
 * the rendered building. Unlike candidate[0], this may be absent or shifted. */
export function resolvedSettlementHomeDoorFor(place: Place, index: number): { x: number; z: number } | undefined {
  const plan = settlementExteriorFor(place),
    resolution = resolveStaticPlan(place, plan),
    plot = resolveHome(place, plan, resolution, index),
    point = resolution.homes.get(plot.id);
  if (!point) return undefined;
  return settlementFrontWallDoor(point, plot);
}

/** Exact Stage A matcher; read existing legacy resolution only. The one-time
 * candidate allocator invokes this before committing its sparse result. No
 * mutable player/save input, no automatic save compatibility claim. */
export function proposeNativeSpareFrontageRepairs(place:Place,failedIndices:readonly number[],
    protectedIndices:ReadonlySet<number>,retained:readonly RetainedFrontage[]=[]){
 const plan=settlementExteriorFor(place),resolution=resolveStaticPlan(place,plan),
   population=SETTLEMENT_POPULATION[place.kind],guardEnd=6+guardHomeCount(plan);
 resolveGuardHomes(place,plan,resolution);
 const owners=failedIndices.map(index=>{
   if(index<0||index>=population||index>=6&&index<guardEnd)throw new Error("ordinary native owner required");
   const home=resolveLegacyHome(place,plan,resolution,index),chosen=resolution.homes.get(home.id);
   return {index,homeId:home.id,ownerId:home.ownerId!,status:chosen?"lawful":"native-refused",
      protected:protectedIndices.has(index),gardenResolved:!!resolution.staticAnchors.get(place.code+"/GARDEN/"+index)} as const;
 });
 const spareCount=Math.max(0,settlementLotCount(place)-population);
 const guardRows=Array.from({length:guardEnd-6},(_,offset)=>{
   const index=6+offset,plot=resolveLegacyHome(place,plan,resolution,index),point=resolution.homes.get(plot.id);
   return {index,plot,point};
 });
 const retainedOrdinals=new Set(retained.map(p=>p.ordinal));
 const parcels=Array.from({length:spareCount},(_,ordinal)=>{
   const reserved=retainedOrdinals.has(ordinal)||guardRows.some(g=>{
     const candidate=settlementSpareHomeFor(place,g.index,ordinal,plan)?.candidates[0];
     const actual=g.plot.candidates[0];
     return !!g.point&&!!candidate&&candidate.x===actual.x&&candidate.z===actual.z;
   });
   return {ordinal,id:place.code+"/SPARE-FRONTAGE/"+ordinal,reserved};
 });
 const proposals=new Map<string,{plot:SettlementPlotPlan;point:{x:number;z:number}}>();
 const refusals:{ownerIndex:number;ordinal:number;reason:string}[]=[];
 const results=matchFailedResidentialFrontages(owners,parcels,(owner,parcel,prior)=>{
   const reject=(reason:string)=>{refusals.push({ownerIndex:owner.index,ordinal:parcel.ordinal,reason});return undefined;};
   const original=settlementSpareHomeFor(place,owner.index,parcel.ordinal,plan);
   if(!original||!original.widthM||!original.depthM)return reject("missing-dimensions");
   const point=original.candidates[0],lot=settlementLotFor(place,population+parcel.ordinal),metric=sourceUnitsPerMetreAt(point.z);
   const expectedStreet=plan.streets[lot.street],nearest=settlementStreetAt(plan,point.x,point.z);
   if(!expectedStreet||!nearest||nearest.id!==expectedStreet.id)return reject("wrong-frontage");
   // Re-derive road tangent from final aligned native street, never an
   // arbitrary bearing or historical nominal straight lot.
   let best:{distance:number;dx:number;dz:number}|undefined;
   for(let j=1;j<expectedStreet.points.length;j++){
     const a=expectedStreet.points[j-1],b=expectedStreet.points[j],
        hit=closestPointOnSegment(point.x,point.z,a.x,a.z,b.x,b.z);
     if(!best||hit.distance<best.distance)best={distance:hit.distance,dx:wrapSourceX(b.x-a.x)/metric.x,dz:(b.z-a.z)/metric.z};
   }
   if(!best||Math.hypot(best.dx,best.dz)<1e-9)return reject("invalid-tangent");
   const length=Math.hypot(best.dx,best.dz);
   let east=-best.dz/length,north=best.dx/length;
   if(east*wrapSourceX(nearest.x-point.x)/metric.x+north*(nearest.z-point.z)/metric.z<0){east=-east;north=-north;}
   const yawRad=Math.atan2(east,north),plot={...original,yawRad,candidates:[point]};
   if(overlaps(resolution.staticOccupants,point.x,point.z,plot.clearanceRadius))return reject("actual-static-overlap");
   if(!candidateLegal(place,plan,plot,point))return reject("native-candidate-illegal");
   if(conflictsWithAssignedHome(place,plan,owner.index,point,plot.clearanceRadius))return reject("nominal-home-conflict");
   const door=settlementFrontWallDoor(point,plot),doorStreet=settlementStreetAt(plan,door.x,door.z);
   if(!doorStreet||doorStreet.id!==expectedStreet.id)return reject("wrong-door-street");
   const approach=settlementFrontDoorWalkway(door,yawRad,doorStreet);
   if(!approach)return reject("invalid-approach");
   // Actual already-selected baseline centers (not only nominal lots):
   // conservative spatial halo covers the existing fallback displacement
   // and both physical footprints, along the full proposed approach.
   const endpoint={x:wrapSourceX(door.x+2*wrapSourceX(approach.x-door.x)),z:door.z+2*(approach.z-door.z)};
   const reach=24*Math.max(metric.x,metric.z,metresToSource(1)),ex=wrapSourceX(endpoint.x-point.x);
   const indices=new Set(settlementHomeIndicesNear(place,point.x+Math.min(0,ex)-reach,point.x+Math.max(0,ex)+reach,
      Math.min(point.z,endpoint.z)-reach,Math.max(point.z,endpoint.z)+reach));
   for(const g of guardRows)indices.add(g.index);
   const occupied=[...resolution.staticOccupants,...retained.map(r=>({...r.point,radius:r.plot.clearanceRadius}))];
   for(const index of indices){
     if(index===owner.index)continue;
     const peer=resolveLegacyHome(place,plan,resolution,index),p=resolution.homes.get(peer.id);
     if(p)occupied.push({...p,radius:peer.clearanceRadius});
   }
   for(const earlier of prior){
     const p=proposals.get(earlier.ownerId);
     if(!p)return reject("missing-prior-proof");
     occupied.push({...p.point,radius:p.plot.clearanceRadius});
   }
   if(overlaps(occupied,point.x,point.z,plot.clearanceRadius))return reject("actual-building-overlap");
   // Exact source ground samples at centre, edges and corners, plus the
   // real outward approach corridor, not a claim of installed native mesh.
   const ground=finalSurfaceAt(point.x,point.z),check=(x:number,z:number)=>{
     const g=finalSurfaceAt(x,z);
     return g.walkable&&g.water.kind==="none"&&g.groundHeight>=.2&&Math.abs(g.groundHeight-ground.groundHeight)<=.28;
   };
   const c=Math.cos(yawRad),s=Math.sin(yawRad);
   for(const u of [-original.widthM/2,0,original.widthM/2])for(const v of [-original.depthM/2,0,original.depthM/2]){
     if(!check(wrapSourceX(point.x+(u*c+v*s)*metric.x),point.z+(-u*s+v*c)*metric.z))return reject("footprint-surface");
   }
   const dx=2*wrapSourceX(approach.x-door.x),dz=2*(approach.z-door.z),meters=Math.hypot(dx/metric.x,dz/metric.z);
   if(meters<1.2)return reject("short-approach");
   const steps=Math.ceil(meters/.6),acrossX=(dz/metric.z)/meters*metric.x*.6,acrossZ=-(dx/metric.x)/meters*metric.z*.6;
   for(let k=0;k<=steps;k++)for(const side of [-1,0,1]){
     const x=wrapSourceX(door.x+dx*k/steps+acrossX*side),z=door.z+dz*k/steps+acrossZ*side;
     if(!check(x,z))return reject("approach-surface");
     if(overlaps(occupied,x,z,metresToSource(.1)))return reject("approach-occupied");
   }
   const proof:FrontageEvidence={ownerId:owner.ownerId,homeId:owner.homeId,parcelId:parcel.id,centre:point,yaw:yawRad,door,
      publicClear:true,guardClear:true,baselineClear:true,footprintClear:true,groundClear:true,localTangent:true,approachClear:true};
   proposals.set(owner.ownerId,{plot,point});
   return proof;
 });
 return {seed:WORLD_SEED,place:place.code,spareCount,parcels,results,refusals,proposals};
}

/** Camera-only house inspection faces the exact rendered front-wall yaw.
 * Read the same resolved SEED home as the door; guard replacement lots may
 * have a different yaw from the originally assigned frontage. */
export function resolvedSettlementHomeFacingFor(place: Place, index: number): number | undefined {
  const plan = settlementExteriorFor(place),
    resolution = resolveStaticPlan(place, plan),
    plot = resolveHome(place, plan, resolution, index);
  return resolution.homes.get(plot.id) ? plot.yawRad : undefined;
}

export function settlementPresentationCacheState() {
  let homeAnchors = 0;
  for (const resolution of resolvedSettlements.values()) homeAnchors += resolution.homes.size;
  return { settlements: resolvedSettlements.size, homeAnchors, maxSettlements: SETTLEMENT_PRESENTATION_CACHE_LIMIT, maxHomeAnchorsPerSettlement: MAX_CACHED_HOME_ANCHORS } as const;
}
function enclosureStyleFor(place: Place, plan: SettlementExteriorPlan) {
  if (place.kind === "city") return { variant: 1, width: 1.6, label: "Stone city wall" };
  if (plan.archetype === "green" || plan.archetype === "dispersed-farming") return { variant: 2, width: 1.5, label: "Hedge enclosure" };
  if (plan.archetype === "roadside" || plan.archetype === "fortified-frontier") return { variant: 3, width: 1, label: "Palisade enclosure" };
  return { variant: 4, width: 1.3, label: "Stone and timber enclosure" };
}
const HOME_STRIDES = { city: [1, 2, 4], village: [1, 1, 2] } as const;
function homeStride(place: Place, tileSize: number) {
  return HOME_STRIDES[place.kind][tileSize <= 32 ? 0 : tileSize <= 64 ? 1 : 2];
}
function nearTile(tile: Tile, point: { x: number; z: number }, padding = 5) {
  return point.x >= tile.minX - padding && point.x < tile.minX + tile.size + padding && point.z >= tile.minZ - padding && point.z < tile.minZ + tile.size + padding;
}

/** S004 morphology overlay. Canonical homes are analytical; a bounded displayed subset is resolved per focused settlement. */
export function featuresFor(tile: Tile, includeFpsHomes = false): MorphologyFeature[] {
  const tileCentreX = tile.minX + tile.size * .5, tileCentreZ = tile.minZ + tile.size * .5, localPlaces = nearbyPlaces(tileCentreX, tileCentreZ),
    markers = localPlaces.map((place) => `/F/${place.id}/`), features = coreFeaturesFor(tile).filter((feature) => !markers.some((marker) => feature.code.includes(marker))) as MorphologyFeature[];
  const add = (kind: MorphologyKind, x: number, z: number, variant: number, id: string, metadata: Partial<MorphologyFeature> = {}) => {
    if (x < tile.minX || x >= tile.minX + tile.size || z < tile.minZ || z >= tile.minZ + tile.size) return;
    const surface = finalSurfaceAt(x, z);
    if (surface.water.kind !== "none" || !surface.walkable) return;
    features.push({ kind, x, z, y: surface.groundHeight, variant, code: `${WORLD_SEED}/${GENERATOR_VERSION}/F/${id}`, ...metadata });
  };
  const emitPlot = (place: Place, plan: SettlementExteriorPlan, plot: SettlementPlotPlan, point: { x: number; z: number }, homeIndex?: number, fpsSupplement?: true) => {
    const {kind,street,dx,dz,distance,edgeOffset,door,serviceEntry,keepEntry}=settlementPlotFacade(plan,plot,point),
      shop = homeIndex === undefined ? undefined : settlementShopFor(place, homeIndex);
    const owner = plot.ownerId ? familyName(plot.ownerId, place.continent) : undefined,
      buildingKind = (plot.kind === "service" ? plot.service : plot.kind === "park" ? plot.park : plot.kind) as BuildingKind,
      name = buildingName(shop ?? buildingKind, plot.id, place.name, place.continent, owner, place.kind === "city"),
      label = shop ? (shop === "cafe" ? "Café" : "Restaurant") : plot.service || plot.park || plot.house?.houseType || plot.kind;
    add(kind, point.x, point.z, digest(`${plot.id}/FEATURE`), `${place.id}/${plot.id}`, { name, shop, service: plot.service, ownerId: plot.ownerId, capacity: plot.capacity, residents: plot.residents, label, entranceX: door.x, entranceZ: door.z, ...(serviceEntry ? { serviceEntrance: serviceEntry.entrance } : {}), yawRad: plot.yawRad, footprintWidth: plot.width, footprintDepth: plot.depth, widthM: plot.widthM, depthM: plot.depthM, parkShape: plot.parkShape, house: plot.house, fieldForm: plot.fieldForm, ...(fpsSupplement ? {fpsSupplement} : {}), urban: place.kind === "city" && kind === "residence" });
    if (fpsSupplement) return;
    const {approach,serviceApproach}=settlementPlotApproach(plan,plot,{kind,street,dx,dz,distance,edgeOffset,door,serviceEntry,keepEntry});
    if ((kind === "residence" || kind === "service" || kind === "keep") && approach)
      add("path", approach.x, approach.z, digest(`${plot.id}/PATH`), `${place.id}/path/${plot.id}`,
        { ownerId: plot.ownerId, label: "Access path", yawRad: approach.yawRad,
          footprintWidth: metresToSource(1.2), footprintDepth: approach.length, length: approach.length,
          ...(serviceApproach || keepEntry ? { serviceEntrancePath: true, widthM: 1.2 } : {}) });
  };
  for (const place of localPlaces) {
    const extent = place.kind === "city" ? 76 : 36;
    if (Math.abs(wrapSourceX(place.x - tileCentreX)) > tile.size * .5 + extent || Math.abs(place.z - tileCentreZ) > tile.size * .5 + extent) continue;
    const plan = settlementExteriorFor(place), resolution = resolveStaticPlan(place, plan), enclosure = enclosureStyleFor(place, plan),
      streetNameList = streetNames(place.code, plan.streets.length, place.kind === "city"), wall = wallName(place.name, place.kind === "city");
    // Street detail. Streets (with their pavements) and bend joints at every scale; benches and planters close-up only (tile size 8 or finer).
    const small = tile.size <= 8, city = place.kind === "city", ringIndex = plan.streets.findIndex((street) => /\/RING-0$/.test(street.id)),
      lamps = small ? mainStreetLampAnchors(plan) : [],
      parkRects = plan.plots.flatMap((plot) => {
        const anchor = plot.kind === "park" ? resolution.staticAnchors.get(plot.id) : null;
        return anchor && plot.widthM !== undefined && plot.depthM !== undefined ? [{ x: anchor.x, z: anchor.z, yawRad: plot.yawRad, widthM: plot.widthM, depthM: plot.depthM }] : [];
      }),
      inPark = (x: number, z: number, margin: number) => parkRects.some((park) => insideYawedRect(x, z, park.x, park.z, park.yawRad, park.widthM, park.depthM, margin)),
      onStaticPlot = (x: number, z: number, margin: number) => plan.plots.some((plot) => {
        const anchor = resolution.staticAnchors.get(plot.id);
        // The inn's front terrace reaches about 5 m beyond its footprint.
        return anchor && plot.widthM !== undefined && plot.depthM !== undefined && insideYawedRect(x, z, anchor.x, anchor.z, plot.yawRad, plot.widthM, plot.depthM, plot.service === "inn" ? margin + 3 : margin);
      }),
      // A tree or rock needs the street and its 1.8 m pavement plus a 1.5 m verge, and `margin` metres around parks, plots and houses.
      plantingBlocked = (x: number, z: number, margin: number) => {
        const hit = settlementStreetAt(plan, x, z);
        return (hit !== undefined && hit.distance < hit.width * .5 + metresToSource(PAVEMENT_WIDTH_M + 1.5)) || inPark(x, z, margin) || onStaticPlot(x, z, margin) || homeFootprintHit(place, plan, resolution, x, z, margin);
      },
      nearGate = (x: number, z: number, reach: number) => plan.gates.some((gate) => Math.hypot(wrapSourceX(gate.x - x), gate.z - z) < reach),
      /**
       * Household yard life (close-up tiles only): up to three seeded objects per home — a bench by the
       * door, something on the house's right-hand side (the same side for every house, so neighbours never
       * share a gap) and something behind it. Every footprint corner must stay off streets and pavements,
       * parks, fixed plots and every house; the choice depends only on the home's ID, so it is the same
       * from any tile.
       */
      emitYard = (yardPlace: Place, yardPlan: SettlementExteriorPlan, plot: SettlementPlotPlan, home: { x: number; z: number }, shop: boolean) => {
        if (plot.widthM === undefined || plot.depthM === undefined) return;
        const w = plot.widthM, d = plot.depthM, metric = sourceUnitsPerMetreAt(home.z), c = Math.cos(plot.yawRad), s = Math.sin(plot.yawRad),
          toSource = (lx: number, lz: number) => ({ x: wrapSourceX(home.x + (lx * c + lz * s) * metric.x), z: home.z + (-lx * s + lz * c) * metric.z }),
          slots = YARD_SLOTS[yardPlace.kind === "city" ? "city" : "village"];
        const planSlot = (slot: "front" | "side" | "back") => {
          const [chance, kinds] = slots[slot], roll = (digest(`${plot.id}/YARD/${slot}`) % 10_000) / 10_000;
          if (roll >= chance || (slot === "front" && shop)) return;
          let pickRoll = (digest(`${plot.id}/YARD/${slot}/KIND`) % 10_000) / 10_000, kind = kinds[kinds.length - 1][0];
          for (const [candidate, weight] of kinds) { if (pickRoll < weight) { kind = candidate; break; } pickRoll -= weight; }
          const [pw, pd] = YARD_PROP_SIZES[kind], gap = .45;
          const along = (digest(`${plot.id}/YARD/${slot}/ALONG`) % 1000) / 1000 - .5,
            [lx, lz, turn] = slot === "front" ? [(along < 0 ? -1 : 1) * (w / 2 - pw / 2 - .3), d / 2 + pd / 2 + .35, 0]
              : slot === "side" ? [w / 2 + pd / 2 + gap, along * Math.max(0, d - pw), Math.PI / 2]
                : [along * Math.max(0, w - pw), -(d / 2 + pd / 2 + gap + .4), 0];
          return {slot,kind,pw,pd,lx,lz,turn};
        };
        type Yard=NonNullable<ReturnType<typeof planSlot>>;
        const placement=(q:Yard)=>{
          const {lx,lz,pw,pd,turn}=q,cos=Math.cos(turn),sin=Math.sin(turn),
            corners=[[0,0],[-pw/2,-pd/2],[pw/2,-pd/2],[pw/2,pd/2],[-pw/2,pd/2]]
              .map(([a,b])=>toSource(lx+a*cos+b*sin,lz-a*sin+b*cos));
          for(const p of corners){
            const street=settlementStreetAt(yardPlan,p.x,p.z);
            if(street&&street.distance<street.width*.5+metresToSource(PAVEMENT_WIDTH_M+.3))return;
            if(inPark(p.x,p.z,.3)||onStaticPlot(p.x,p.z,.3)||homeFootprintHit(yardPlace,yardPlan,resolution,p.x,p.z,.25)||nearGate(p.x,p.z,metresToSource(8)))return;
          }
          return {q,corners};
        };
        const side=planSlot("side"),back=planSlot("back"),plannedPeers=[side&&placement(side),back&&placement(back)].filter(r=>r!==undefined);
        const front=planSlot("front");
        let chosenFront:ReturnType<typeof placement>;
        if(front&&front.kind==="door-bench"){
          // Exact native house door and its real path, not permission/debug state.
          const door=settlementFrontWallDoor(home,plot),path=settlementFrontDoorWalkway(door,plot.yawRad,settlementStreetAt(yardPlan,door.x,door.z)),
            local=(p:{x:number;z:number})=>{const dx=wrapSourceX(p.x-door.x)/metric.x,dz=(p.z-door.z)/metric.z;return {across:dx*c-dz*s,outside:dx*s+dz*c};},
            approach=path?local({x:path.x,z:path.z}):undefined,
            route=frontDoorReservedAcross(w,d,plot.house,FRONT_BENCH_DEPTH_M,front.lz-d/2,approach?{across:approach.across*2,outside:approach.outside*2}:undefined);
          for(const lx of frontBenchAcrossCandidates(front.lx,FRONT_BENCH_WIDTH_M/2,route)){
            // Keep a bounded facade-adjacent location and both exact original
            // side/back props. Do not create a new obstruction to another home.
            if(Math.abs(lx)+FRONT_BENCH_WIDTH_M/2>w/2+.85)continue;
            const q={...front,lx},candidate=placement(q);if(!candidate)continue;
            if(plannedPeers.some(({q:r})=>{
              const hx=Math.abs(Math.cos(r.turn))*r.pw/2+Math.abs(Math.sin(r.turn))*r.pd/2,
                hz=Math.abs(Math.sin(r.turn))*r.pw/2+Math.abs(Math.cos(r.turn))*r.pd/2;
              return Math.abs(lx-r.lx)<FRONT_BENCH_WIDTH_M/2+hx+.1&&Math.abs(q.lz-r.lz)<FRONT_BENCH_DEPTH_M/2+hz+.1;
            }))continue;
            const centre=candidate.corners[0],anchor=finalSurfaceAt(centre.x,centre.z);
            if(!anchor.walkable||anchor.water.kind!=="none"||candidate.corners.some(p=>{const v=finalSurfaceAt(p.x,p.z);return !v.walkable||v.water.kind!=="none"||Math.abs(v.groundHeight-anchor.groundHeight)>.12;}))continue;
            // A nearby canonical home's own door corridor must remain free.
            const scale=sourceUnitsPerMetreAt(centre.z),rx=16*scale.x,rz=16*scale.z,indices=effectiveHomeIndicesNear(yardPlace,yardPlan,resolution,centre.x-rx,centre.x+rx,centre.z-rz,centre.z+rz);
            let foreign=false;
            for(const index of indices){const peer=resolveHome(yardPlace,yardPlan,resolution,index),at=resolution.homes.get(peer.id);
              if(!at||peer.id===plot.id||peer.widthM===undefined||peer.depthM===undefined)continue;
              const origin=settlementFrontWallDoor(at,peer),pm=sourceUnitsPerMetreAt(at.z),pc=Math.cos(peer.yawRad),ps=Math.sin(peer.yawRad),
                coords=candidate.corners.map(p=>{const dx=wrapSourceX(p.x-origin.x)/pm.x,dz=(p.z-origin.z)/pm.z;return {x:dx*pc-dz*ps,z:dx*ps+dz*pc};}),
                lowZ=Math.min(...coords.map(p=>p.z)),highZ=Math.max(...coords.map(p=>p.z));
              if(highZ<=0||lowZ>=2.9)continue;
              const peerPath=settlementFrontDoorWalkway(origin,peer.yawRad,settlementStreetAt(yardPlan,origin.x,origin.z)),
                px=peerPath?wrapSourceX(peerPath.x-origin.x)/pm.x:0,pz=peerPath?(peerPath.z-origin.z)/pm.z:0,
                peerRoute=frontDoorReservedAcross(peer.widthM,peer.depthM,peer.house,highZ-lowZ,(highZ+lowZ)/2,peerPath?{across:2*(px*pc-pz*ps),outside:2*(px*ps+pz*pc)}:undefined);
              if(Math.min(...coords.map(p=>p.x))<peerRoute.max&&Math.max(...coords.map(p=>p.x))>peerRoute.min){foreign=true;break;}
            }
            if(foreign)continue;
            chosenFront=candidate;break;
          }
        }else if(front)chosenFront=placement(front);
        // Retain original decoration ordering and unchanged side/back identity.
        for(const r of [chosenFront,...plannedPeers])if(r){const {q,corners}=r,centre=corners[0],id=`${yardPlace.id}/yard/${plot.id}/${q.slot}`;
          add("yard-prop",centre.x,centre.z,digest(id),id,{label:q.kind,name:YARD_PROP_NAMES[q.kind],ownerId:plot.ownerId,yawRad:plot.yawRad+q.turn,widthM:q.pw,depthM:q.pd});
        }

      },
      within = (x: number, z: number) => x >= tile.minX && x < tile.minX + tile.size && z >= tile.minZ && z < tile.minZ + tile.size;
    // Natural trees and rocks of the core vegetation never stand on a street or its pavement, in a park or plaza, or on a fixed plot or house.
    const reachSource = metresToSource(plan.radiusM + 30);
    for (let i = features.length - 1; i >= 0; i--) {
      const feature = features[i];
      if ((feature.kind !== "tree" && feature.kind !== "rock") || feature.code.includes("/F/site/")) continue;
      if (Math.abs(wrapSourceX(feature.x - plan.centre.x)) > reachSource || Math.abs(feature.z - plan.centre.z) > reachSource) continue;
      if (plantingBlocked(feature.x, feature.z, 2)) features.splice(i, 1);
    }
    for (let streetIndex = 0; streetIndex < plan.streets.length; streetIndex++) {
      const street = plan.streets[streetIndex],
        // Pavements are part of the street itself: city streets and a village's main street carry one on each side.
        pavementWidth = city || streetIndex === 0 ? metresToSource(PAVEMENT_WIDTH_M) : undefined,
        furniture = small && (streetIndex === 0 || (city && streetIndex === ringIndex));
      let arc = 0, nextSlot = metresToSource(FURNITURE_SPACING_M), slot = 1;
      for (let index = 1; index < street.points.length; index++) {
        // Town streets that run along a main road are drawn by the road itself (street-road-merge).
        if (street.sharedSegments?.includes(index)) continue;
        const segments = visibleSettlementStreetSegments(place, plan, street.points[index - 1], street.points[index]);
        for (let part = 0; part < segments.length; part++) {
          const [a, b] = segments[part], dx = wrapSourceX(b.x - a.x), dz = b.z - a.z, length = Math.hypot(dx, dz);
          if (!length) continue;
          add("street", wrapSourceX(a.x + dx * .5), a.z + dz * .5, Math.round(street.width * 10), `${place.id}/street/${index}/${street.id}${segments.length > 1 ? `/part/${part}` : ""}`, { name: streetNameList[streetIndex], yawRad: Math.atan2(dx, dz), footprintWidth: street.width, footprintDepth: length, length, label: "Street", pavementWidth });
          const partStart = arc, ux = dx / length, uz = dz / length;
          arc += length;
          if (furniture) {
            // Every 28 m along the visible street: bench, planter, notice board and trough in turn. Each slot is numbered even when skipped.
            const offset = street.width * .5 + metresToSource(1.6);
            while (nextSlot <= arc) {
              const t = (nextSlot - partStart) / length, px = a.x + dx * t, pz = a.z + dz * t, n = slot,
                side: -1 | 1 = Math.floor((n - 1) / 2) % 2 === 0 ? 1 : -1;
              nextSlot += metresToSource(FURNITURE_SPACING_M);
              slot++;
              const x = wrapSourceX(px - uz * side * offset), z = pz + ux * side * offset;
              if (!within(x, z) || nearGate(x, z, metresToSource(8)) || lamps.some((lamp) => lamp.candidates.some((c) => Math.hypot(wrapSourceX(c.x - x), c.z - z) < metresToSource(2)))
                || inPark(x, z, .5) || nearOtherStreet(plan, street.id, x, z, metresToSource(1)) || overlaps(resolution.staticOccupants, x, z, metresToSource(.8))
                || homeFootprintHit(place, plan, resolution, x, z, .6)) continue;
              const kind = (["bench", "planter", "notice-board", "trough"] as const)[(n - 1) % 4],
                [widthM, depthM, label] = STREET_FURNITURE[kind], id = `${place.id}/${kind}/${street.id}/${n}`;
              // The front (depth axis) looks back at the street.
              add(kind, x, z, digest(id), id, { yawRad: Math.atan2(uz * side, -ux * side), widthM, depthM, label });
            }
          }
        }
        // A street that ends inside the town (a dead end or a junction; no gate within 12 m) gets a round end.
        for (const end of (index === 1 ? [0] : []).concat(index === street.points.length - 1 ? [street.points.length - 1] : [])) {
          const vertex = street.points[end], neighbour = street.points[end === 0 ? 1 : end - 1];
          if (end === street.points.length - 1 && street.points.length > 1 && Math.hypot(wrapSourceX(street.points[0].x - vertex.x), street.points[0].z - vertex.z) < metresToSource(3)) continue;
          // Ends at a gate run into the gateway. Ends that join another street keep a round joint too, so the
          // junction corner is closed (mergeStreetJunctions ends them on the other street's centreline).
          if (nearGate(vertex.x, vertex.z, metresToSource(12))) continue;
          const onVisible = segments.some(([p, q]) => (Math.abs(wrapSourceX(p.x - vertex.x)) < 1e-9 && Math.abs(p.z - vertex.z) < 1e-9) || (Math.abs(wrapSourceX(q.x - vertex.x)) < 1e-9 && Math.abs(q.z - vertex.z) < 1e-9));
          if (onVisible) add("street-joint", vertex.x, vertex.z, Math.round(street.width * 10), `${place.id}/street-joint/${streetIndex}/${end}/${street.id}`, { name: streetNameList[streetIndex], yawRad: Math.atan2(wrapSourceX(end === 0 ? neighbour.x - vertex.x : vertex.x - neighbour.x), end === 0 ? neighbour.z - vertex.z : vertex.z - neighbour.z), footprintWidth: street.width, label: "Street", pavementWidth });
        }
        // A joint at each interior vertex where the street bends by more than 2 degrees and the vertex is on visible street.
        if (index <= street.points.length - 2) {
          const before = street.points[index - 1], vertex = street.points[index], after = street.points[index + 1],
            inX = wrapSourceX(vertex.x - before.x), inZ = vertex.z - before.z, outX = wrapSourceX(after.x - vertex.x), outZ = after.z - vertex.z,
            scale = sourceUnitsPerMetreAt(vertex.z), ix = inX / scale.x, iz = inZ / scale.z, ox = outX / scale.x, oz = outZ / scale.z,
            turn = Math.abs(Math.atan2(ix * oz - iz * ox, ix * ox + iz * oz));
          const onVisible = segments.some(([p, q]) => (Math.abs(wrapSourceX(p.x - vertex.x)) < 1e-9 && Math.abs(p.z - vertex.z) < 1e-9) || (Math.abs(wrapSourceX(q.x - vertex.x)) < 1e-9 && Math.abs(q.z - vertex.z) < 1e-9));
          if (turn > JOINT_TURN && onVisible) add("street-joint", vertex.x, vertex.z, Math.round(street.width * 10), `${place.id}/street-joint/${streetIndex}/${index}/${street.id}`, { name: streetNameList[streetIndex], yawRad: Math.atan2(inX, inZ), footprintWidth: street.width, label: "Street", pavementWidth });
        }
      }
    }
    const wallLayout = settlementGateWallLayout(plan);
    for (const wallPiece of wallLayout.pieces) {
      if (wallPiece.omitFor) continue;
      const {x,z,segment,piece,yawRad} = wallPiece, length = wallPiece.length + metresToSource(.4);
      add("border",x,z,enclosure.variant,`${place.id}/border/${segment}/${piece}`,
        { yawRad, footprintWidth: metresToSource(enclosure.width), footprintDepth: length, length, label: enclosure.label, name: wall });
    }
    for (const plot of plan.plots) {
      const point = resolution.staticAnchors.get(plot.id);
      if (point) emitPlot(place, plan, plot, point);
    }
    const stride = homeStride(place, tile.size), pad = metresToSource(20),
      nearbyHomes = new Set(effectiveHomeIndicesNear(place,plan,resolution,tile.minX - pad, tile.minX + tile.size + pad,
        tile.minZ - pad, tile.minZ + tile.size + pad)),
      guardEnd = 6 + guardHomeCount(plan);
    // A watchman's vacant replacement lot can be away from their former slot.
    // Preserve every resolved guard's SEED-owned house at intermediate LODs:
    // filtering their IDs by ordinary residence stride made legal doors visible
    // in Simulation but hid their corresponding actual building.
    for (let index = 6; index < guardEnd; index++) nearbyHomes.add(index);
    for (const index of nearbyHomes) {
      const skippedByCoarseLod = index % stride !== 0 && (index < 6 || index >= guardEnd);
      if (skippedByCoarseLod && !includeFpsHomes) continue;
      const plot = resolveHome(place, plan, resolution, index), point = resolution.homes.get(plot.id);
      if (point && nearTile(tile, point, 12)) {
        emitPlot(place, plan, plot, point, index, skippedByCoarseLod ? true : undefined);
        if (small) emitYard(place, plan, plot, point, settlementShopFor(place, index) !== undefined);
      }
    }
    for (const gate of plan.gates) {
      const gateYaw = Math.PI / 2 - gate.bearingRad;
      const gateLabel = gateName(gate.bearingRad, place.name, gate.id),
        inward = gateToLocal(plan.centre,gate,gateYaw).z < 0 ? -1 : 1,
        // Follow any real inward street which terminates at this gate. A
        // sharply oblique road needs leaves folded farther onto the verges
        // than a road meeting the aperture square-on.
        converging = plan.streets.flatMap(({points}) => points.length<2?[]:[0,points.length-1].flatMap((end) => {
          const match = gateToLocal(points[end],gate,gateYaw);
          if(Math.hypot(match.x,match.z)>.04)return [];
          const d=gateToLocal(points[end===0?1:end-1],gate,gateYaw);
          return d.z*inward>0 ? [Math.atan2(Math.abs(d.x),Math.abs(d.z))] : [];
        })),
        leafSwing = Math.min(78*Math.PI/180, Math.max(13*Math.PI/180, ...converging.map(turn=>turn+4*Math.PI/180))),
        wallEnds = (enclosure.variant >= 2 ? (wallLayout.terminals.get(gate.id) ?? []) : []).filter(end => {
          // Connect only to a retained wall segment that is actually emitted.
          const ground = finalSurfaceAt(end.pieceX, end.pieceZ);
          return ground.water.kind === "none" && ground.walkable;
        });
      add("gate", gate.x, gate.z, digest(gate.id), `${place.id}/gate/${gate.id}`, { name: gateLabel, label: `${place.name} gate`, entranceX: plan.centre.x, entranceZ: plan.centre.z, yawRad: gateYaw, footprintWidth: metresToSource(SETTLEMENT_GATE_WIDTH_M), footprintDepth: metresToSource(2), widthM: SETTLEMENT_GATE_WIDTH_M, depthM: 2,
        gateGeometry: { inward, leafSwing, enclosure: enclosure.variant, widthM: enclosure.width, wallEnds } });
      for (let index = 0; index < gate.guardPosts.length; index++) {
        const post = gate.guardPosts[index];
        add("guard-post", post.x, post.z, digest(`${gate.id}/${index}`), `${place.id}/guard-post/${gate.id}/${index}`, { name: `${gateLabel} guard post`, service: "guard-office", capacity: 2, residents: 1, label: "Guard post", entranceX: gate.x, entranceZ: gate.z, yawRad: gateYaw, footprintWidth: metresToSource(GUARD_POST_BUILDING_WIDTH_M), footprintDepth: metresToSource(GUARD_POST_BUILDING_WIDTH_M), widthM: GUARD_POST_BUILDING_WIDTH_M, depthM: GUARD_POST_BUILDING_WIDTH_M });
      }
    }
    const lampEntranceCache=new Map<string,LampEntranceReservation>();
    if(tile.size<=8)for(const lamp of lamps){
      if(!lamp.candidates.some(p=>nearTile(tile,p,metresToSource(1))))continue;
      const entrances=lampEntranceReservations(place,plan,resolution,lamp.candidates,lampEntranceCache);
      const point=lamp.candidates.find(p=>{
        if(!roadsideClear(plan,p.x,p.z,.65))return false;
        if(overlaps(resolution.staticOccupants,p.x,p.z,metresToSource(.3)))return false;
        const metric=sourceUnitsPerMetreAt(p.z),range=metresToSource(16);
        for(const index of effectiveHomeIndicesNear(place,plan,resolution,p.x-range*metric.x/metric.z,p.x+range*metric.x/metric.z,p.z-range,p.z+range)){
          const plot=resolveHome(place,plan,resolution,index),home=resolution.homes.get(plot.id);if(!home)continue;
          const dx=wrapSourceX(p.x-home.x)/metric.x,dz=(p.z-home.z)/metric.z,c=Math.cos(plot.yawRad),s=Math.sin(plot.yawRad);
          if(Math.abs(dx*c-dz*s)<plot.widthM!/2+.6&&Math.abs(dx*s+dz*c)<plot.depthM!/2+.6)return false;
        }
        if(entrances.some(entry=>lampEntranceBlocked(p,entry)))return false;
        const ground=finalSurfaceAt(p.x,p.z);
        return ground.water.kind==='none'&&ground.walkable&&!plan.gates.some(g=>
          Math.hypot(wrapSourceX(g.x-p.x),g.z-p.z)<metresToSource(3)||lampGateCorridorBlocked(p,g,Math.PI/2-g.bearingRad));
      });
      if(point)add("street-lamp",point.x,point.z,digest(lamp.id),lamp.id,{yawRad:lamp.yaw,widthM:.6,depthM:.6,label:"Street lantern"});
    }
    const mainStreet = plan.streets[0];
    for (let index = 2; index < mainStreet.points.length - 1; index += 4) {
      const value = digest(`${place.code}/ROADSIDE-TREE/${index}`), anchor = mainStreet.points[index], previous = mainStreet.points[index - 1], next = mainStreet.points[index + 1],
        dx = wrapSourceX(next.x - previous.x), dz = next.z - previous.z, length = Math.hypot(dx, dz) || 1, side = (value & 1) === 0 ? -1 : 1,
        offset = mainStreet.width * .5 + metresToSource(4 + ((value >>> 3) % 4)), x = wrapSourceX(anchor.x - dz / length * offset * side), z = anchor.z + dx / length * offset * side;
      if (!roadsideClear(plan, x, z, 3.2) || plan.gates.some((gate) => Math.hypot(wrapSourceX(x - gate.x), z - gate.z) < metresToSource(20)) || naturalSurfaceAt(x, z).freshwaterDistanceSource < metresToSource(6)) continue;
      // Not on a street or its pavement, not on a park or plaza (3.5 m of canopy clear of its terraces), not on a house, café frontage or other fixed plot.
      if (plantingBlocked(x, z, 3.5) || overlaps(resolution.staticOccupants, x, z, metresToSource(2))) continue;
      add("roadside-tree", x, z, value, `${place.id}/roadside-tree/${index}`, { label: "Roadside tree" });
    }
  }
  return features;
}
