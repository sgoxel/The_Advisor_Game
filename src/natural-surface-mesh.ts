import type { Geometry } from "./geometry.ts";
import { riverShoreInwardM } from "./river-shore-edge.ts";
import { riverShoreBedMix, riverShoreSeedPhase, riverShoreWidthM } from "./river-shore-optics.ts";
import { landformAt, nearbyLandforms, wildernessTerrainAt } from './wilderness-terrain.ts';
import { sourceUnitsPerMetreAt } from './physical-scale.ts';
import { terrainTint } from "./geometry.ts";
import { finalSurfaceAt, finalSurfaceGroundMaterialAt, type Tile } from "./world.ts";
import { finalSurfaceRenderChannelsAt } from "./world-core.ts";
import { drainageSegmentsInBounds, naturalSurfaceAt, naturalWaterKindAt, RIVER_BANK_HALF_WIDTH_SOURCE } from "./hydrology.ts";
import { macroSampleAt } from "./macro-geography.ts";
import { climateSampleAt } from "./climate.ts";
import { nearbyPlaces, roads, roadDistanceAt, type Road } from "./geography.ts";
import { siteAccessRoads } from "./sites.ts";
import { roadFragmentsInBounds } from "./continuity-corridor.ts";
import {
  CANONICAL_METRES_PER_SOURCE_UNIT,
  CANONICAL_PLANET_RADIUS,
  lonLatToUnit,
  SOURCE_PRESENTATION_RADIUS,
  SOURCE_PRESENTATION_WIDTH,
  sourceToLonLat,
  wrapSourceX,
} from "./planet.ts";

/** A world-space variation for the visible wet sand and shallows only.
 * The canonical ocean edge (and therefore navigation and collision) stays put. */
export function oceanBeachVariation(lon: number, lat: number): number {
  const [x, y, z] = lonLatToUnit(lon, lat), k = CANONICAL_PLANET_RADIUS;
  const a = k * (.114*x + .207*y + .221*z),
    b = k * (-.195*x + .104*y + .287*z),
    c = k * (.332*x + .141*y - .175*z);
  return .58*Math.sin(a+.66*Math.sin(b)) + .28*Math.sin(b+.45*Math.sin(c)) + .14*Math.sin(c);
}

export function oceanBeachPigment(coastM: number, dry: boolean, variation: number): number {
  const width = dry ? .50 + .18*variation : 1.62 + .55*variation;
  const t = Math.min(1, Math.abs(coastM)/width);
  return 1-t*t*(3-2*t);
}

// Both road registries are immutable SEED foundations; sharing their original
// concatenation avoids rebuilding an identical array for every detail tile.
const canonicalSurfaceRoads = [...roads, ...siteAccessRoads];
// A clipped fragment retains its source's complete immutable centerline.
// Reuse the canonical Road as roadDistanceAt's WeakMap key instead of rebuilding
// the *same full-polyline metric list* for every throwaway tile fragment.
const canonicalDistanceRoadByLine = new Map(canonicalSurfaceRoads
  .filter(road => road.centerline && road.centerline.length > 1)
  .map(road => [road.centerline!, road] as const));

// All canonical roads are immutable. A small detail tile needs only roads
// whose actual short SEED polyline fragments can enter its footprint. The
// old per-tile full-world scan is exact but repeats all road segments for
// every tile. Index segment bounds once, then retain the original fragment
// clipping and roadDistanceAt tests unchanged.
const NATURAL_ROAD_BUCKET_SIZE = 2048;
const NATURAL_ROAD_BUCKET_REACH = 512 / 2 + 12;
let naturalRoadBuckets: Map<string, typeof canonicalSurfaceRoads> | undefined;
export function naturalSurfaceRoadCandidates(tile: Tile): readonly (typeof canonicalSurfaceRoads)[number][] {
  if (tile.size > 512) return canonicalSurfaceRoads;
  if (!naturalRoadBuckets) {
    const buckets = new Map<string, typeof canonicalSurfaceRoads>();
    for (const road of canonicalSurfaceRoads) {
      const points = road.centerline && road.centerline.length > 1
        ? road.centerline
        : [{ x: road.fromX, z: road.fromZ }, { x: road.toX, z: road.toZ }];
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i],
          deltaX = b.x - a.x,
          toX = Math.abs(deltaX) < SOURCE_PRESENTATION_WIDTH / 2
            ? b.x : a.x + wrapSourceX(deltaX),
          lowX = Math.min(a.x, toX), highX = Math.max(a.x, toX),
          lowZ = Math.floor((Math.min(a.z, b.z) - NATURAL_ROAD_BUCKET_REACH) / NATURAL_ROAD_BUCKET_SIZE),
          highZ = Math.floor((Math.max(a.z, b.z) + NATURAL_ROAD_BUCKET_REACH) / NATURAL_ROAD_BUCKET_SIZE);
        for (const shift of [-SOURCE_PRESENTATION_WIDTH, 0, SOURCE_PRESENTATION_WIDTH]) {
          const lowBucketX = Math.floor((lowX + shift - NATURAL_ROAD_BUCKET_REACH) / NATURAL_ROAD_BUCKET_SIZE),
            highBucketX = Math.floor((highX + shift + NATURAL_ROAD_BUCKET_REACH) / NATURAL_ROAD_BUCKET_SIZE);
          for (let bz = lowZ; bz <= highZ; bz++)
            for (let bx = lowBucketX; bx <= highBucketX; bx++) {
              const key = `${bx}/${bz}`,
                list = buckets.get(key) ?? [];
              // A road's fragments are consecutive, so its first insertion
              // per bucket preserves exact global road iteration order.
              if (list[list.length - 1] !== road) list.push(road);
              buckets.set(key, list);
            }
        }
      }
    }
    naturalRoadBuckets = buckets;
  }
  const bx = Math.floor((tile.minX + tile.size / 2) / NATURAL_ROAD_BUCKET_SIZE),
    bz = Math.floor((tile.minZ + tile.size / 2) / NATURAL_ROAD_BUCKET_SIZE);
  return naturalRoadBuckets.get(`${bx}/${bz}`) ?? [];
}


export const NATURAL_MESH_LIMITS = Object.freeze({
  maximumTile: 2048,
  leaves: 16384,
  samples: 65536,
  riverStep: 2,
  shoreStep: 16,
});

/** The centre is already sampled from the composed final surface. Keep that
 * genuine landform height when its quad corners would interpolate a different
 * elevation; do not invent a raised visual-only mesh or resample the SEED. */
export function dryReliefMidpointNeeded(
  a: number, b: number, c: number, d: number, middle: number,
): boolean {
  return Math.abs(middle - (a + b + c + d) / 4) > 0.05;
}

type Sample = {
  x: number;
  z: number;
  y: number;
  /** Computed only when a sampled point becomes a rendered vertex. */
  tint?: readonly number[];
  /** One canonical sample is one top-surface vertex; skirts use separate keys. */
  surfaceVertexIndex?: number;
  wet: string;
  /** Only read on tiles with a real major wet/dry boundary. */
  shoreDistance?: number;
  beachCoverage?: number;
  material: string;
  /** Same canonical composed channels already queried to create this sample. */
  surface: ReturnType<typeof finalSurfaceRenderChannelsAt>;
};

/** Retain actual composed dry relief even without a registered landform at the
 * cell centre. This is a rendering decision on canonical sampled heights:
 * wet banks keep their separately cut water-surface geometry and no SEED
 * height, walkability, or collision result is changed. */
export function dryCellReliefMidpointNeeded(
  a: Pick<Sample, "wet" | "y">,
  b: Pick<Sample, "wet" | "y">,
  c: Pick<Sample, "wet" | "y">,
  d: Pick<Sample, "wet" | "y">,
  middle: Pick<Sample, "wet" | "y">,
): boolean {
  return a.wet === "none" && b.wet === "none" && c.wet === "none" &&
    d.wet === "none" && middle.wet === "none" &&
    dryReliefMidpointNeeded(a.y, b.y, c.y, d.y, middle.y);
}

/** Preserve the original wilderness water classification without evaluating
 * dry elevation/slope for a point that has no local water-changing landform.
 * Every actual landform still executes the original full canonical path.
 * This predicate cannot certify legal traversal or supply a mesh vertex. */
export function sparseNaturalWildernessWaterKindAt(
  x: number, z: number,
): ReturnType<typeof naturalWaterKindAt> {
  const kind = naturalWaterKindAt(x, z);
  return kind === "none" && landformAt(x, z)
    ? wildernessTerrainAt(x, z, naturalSurfaceAt(x, z)).water.kind
    : kind;
}

/** Return the first immutable road meeting the original exact threshold.
 * The first wide witness also proves every preceding road cannot meet a
 * strictly narrower inclusive bridge-bank threshold (12 > 2).
 * Keep original order, SEED roads, seam wrapping and roadDistanceAt semantics.
 */
export function firstRoadWithinReach(
  x: number, z: number, candidates: readonly Road[], reach: number,
  inclusive = false, startIndex = 0,
): number {
  for (let index = startIndex; index < candidates.length; index++) {
    const distance = roadDistanceAt(x, z, candidates[index], reach);
    if (inclusive ? distance <= reach : distance < reach) return index;
  }
  return -1;
}

/**
 * One bounded replacement surface. The old coarse ground cannot occlude canonical
 * water, but adaptive triangles now share canonical vertices and accumulate smooth
 * normals. This keeps river/coast refinement without multiplying upload memory for
 * every triangle. Skirts use a separate vertex group so their vertical normals do
 * not soften the visible top-surface edge.
 */
type NaturalSurfaceMesh = {
  geometry: Geometry;
  replaced: boolean;
  leaves: number;
  samples: number;
  surfaceVertices: number;
  cpuScratchBytesEstimated: number;
  waterBoundary4: boolean | undefined;
};

class NaturalSurfaceBudgetExceeded extends RangeError {}

/** Explicit opt-in for a surveyed natural bank; never selected by a terrain worker. */
export interface RiverShorePigmentProof {
  readonly seed: string;
  readonly isSurveyedNaturalBank: (x: number, z: number) => boolean;
}

export function rebuildNaturalSurface(tile: Tile, original: Geometry, riverProof?: RiverShorePigmentProof): NaturalSurfaceMesh {
  if (tile.size !== 256 && tile.size !== 512 && tile.size !== 1024 && tile.size !== 2048) return buildNaturalSurface(tile, original, false, tile.size <= 16 ? riverProof : undefined);
  try {
    return buildNaturalSurface(tile, original, true);
  } catch (error) {
    // Forest refinement is optional: it cannot displace canonical shoreline,
    // bank or road geometry when the unchanged terrain budget is exhausted.
    if (!(error instanceof NaturalSurfaceBudgetExceeded)) throw error;
    return buildNaturalSurface(tile, original, false);
  }
}

function buildNaturalSurface(tile: Tile, original: Geometry, refineForestPigment: boolean, riverProof?: RiverShorePigmentProof): NaturalSurfaceMesh {
  const unchanged = {
    geometry: original,
    replaced: false,
    leaves: 0,
    samples: 0,
    surfaceVertices: 0,
    cpuScratchBytesEstimated: 0,
    waterBoundary4: undefined as boolean | undefined,
  };
  if (tile.size > NATURAL_MESH_LIMITS.maximumTile) return unchanged;

  const formations=tile.size<=512?nearbyLandforms(tile.minX+tile.size/2,tile.minZ+tile.size/2,tile.size):[];
  const segments =
      tile.size <= 512
        ? drainageSegmentsInBounds(tile.minX, tile.minZ, tile.size)
        : [],
    // Every intersecting segment of one polyline yields a separate fragment,
    // but roadDistanceAt measures that same immutable COMPLETE road each time.
    // Preserve the first canonical occurrence and skip duplicate full-polyline
    // scans in every adaptive cell. No fragment, route or material is redefined.
    preparedRoads = tile.size <= 512 ? [...new Set([...roadFragmentsInBounds(naturalSurfaceRoadCandidates(tile), tile.minX, tile.minZ, tile.size)]
      .filter(r => r.maxZ >= tile.minZ - 12 && r.minZ <= tile.minZ + tile.size + 12 &&
        [-SOURCE_PRESENTATION_WIDTH,0,SOURCE_PRESENTATION_WIDTH].some(shift =>
          r.maxX + shift >= tile.minX - 12 && r.minX + shift <= tile.minX + tile.size + 12))
      .map(r => r.centerline ? canonicalDistanceRoadByLine.get(r.centerline) ?? r : r))] : [],
    // At tile.size <= 512 the largest possible settlement reach is
    // 510 + 512 * sqrt(2)/2 < 873 source units. Geography's immutable
    // seam-aware 2048-unit buckets include every possible positive match
    // in their 3x3 neighbourhood, including after normalizing a shifted
    // source-seam tile centre. Preserve the exact original predicate
    // and SEED result, without scanning every settlement in the world for
    // every ordinary detail tile.
    preparedPlace = tile.size <= 512 && nearbyPlaces(wrapSourceX(tile.minX + tile.size / 2), tile.minZ + tile.size / 2).some(p =>
      Math.hypot(wrapSourceX(p.x - tile.minX - tile.size / 2), p.z - tile.minZ - tile.size / 2) <
        (p.kind === 'city' ? 510 : 170) + tile.size * Math.SQRT2 / 2),
    // x/z are exact canonical numeric coordinates. Two numeric maps avoid
    // repeatedly stringifying the same grid and cut points in adaptive cells.
    sampleRows = new Map<number, Map<number, Sample>>(),
    positions: number[] = [],
    normals: number[] = [],
    colors: number[] = [],
    indices: number[] = [],
    uvs: number[] = [],
    // Copied skirt-bottom samples must still share coordinate-keyed vertices.
    // Surface samples are already interned by x/z in cache, so avoid hashing
    // a string for every top-surface triangle corner.
    skirtVertexIndices = new Map<string, number>();
  let leaves = 0, sampleCount = 0;

  const sample = (x: number, z: number) => {
    let row = sampleRows.get(x);
    const cached = row?.get(z);
    if (cached) return cached;
    if (sampleCount >= NATURAL_MESH_LIMITS.samples)
      throw new NaturalSurfaceBudgetExceeded("Natural mesh sample cap exceeded");
    const surface = finalSurfaceRenderChannelsAt(x, z),
      wet = surface.water.kind,
      value = {
        x,
        z,
        y: wet === "none" ? surface.groundHeight : surface.water.level + 0.0025,
        material: surface.groundMaterial,
        wet,
        surface,
      };
    if (!row) { row = new Map<number, Sample>(); sampleRows.set(x, row); }
    row.set(z, value);
    sampleCount++;
    return value;
  };

  // Computing full macro mountain/coast data is expensive and is only used
  // for adaptive coast subdivision when a tile really straddles major water.
  // A cached sample must still return the identical exact canonical distance
  // when its first lookup happens after the 8x8 boundary probe.
  const shoreDistance = (point: Sample): number =>
    point.shoreDistance ?? (point.shoreDistance =
      macroSampleAt(sourceToLonLat(point.x, point.z)).coastDistanceRad * SOURCE_PRESENTATION_RADIUS);

  // The early 8x8 shoreline probe and unused adaptive samples never emit
  // vertices; defer their identical SEED-derived tint until vertex emission.
  const riverPhase = riverProof ? riverShoreSeedPhase(riverProof.seed) : 0;
  const tint = (point: Sample): readonly number[] => {
    if (point.tint) return point.tint;
    const natural = terrainTint(point.x, point.z,32,undefined,0,false,point.surface);
    if (tile.size>16) return point.tint=natural;
    if (point.wet==="ocean" || (point.wet==="none" && point.surface.groundMaterial==="Sandy beach")) {
      const coastM = shoreDistance(point)*CANONICAL_METRES_PER_SOURCE_UNIT;
      if (Math.abs(coastM) < 2.2) {
        const { lon, lat } = sourceToLonLat(point.x, point.z),
          visibility = oceanBeachPigment(coastM, point.wet === "none", oceanBeachVariation(lon, lat)),
          shorelineSand = [160, 161, 125];
        point.beachCoverage = visibility;
        return point.tint = natural.map((value,i)=>value+(shorelineSand[i]-value)*visibility);
      }
    }
    if (riverProof && point.wet === "river" && point.surface.groundMaterial === "River" &&
        riverProof.isSurveyedNaturalBank(point.x, point.z)) {
      const distance = riverShoreInwardM(point.x, point.z, point.wet, true, segments);
      if (distance !== null && distance < 1.56) {
        const depth = point.surface.water.level - point.surface.groundHeight;
        const mix = riverShoreBedMix(distance, depth, riverShoreWidthM(point.x, point.z, riverPhase), true);
        if (mix > 0) {
          // Pigment-only proof. The material/actual bed blend is a separate verification.
          const bedPigment = [110, 126, 102];
          return point.tint = natural.map((value, i) => value + (bedPigment[i] - value) * mix);
        }
      }
      return point.tint = natural;
    }
    if (point.wet !== "lake") return point.tint=natural;
    const depth = Math.abs(shoreDistance(point));
    const broad = Math.sin(point.x * 1.27 + point.z * 0.53),
      small = Math.sin(point.x * 3.8 - point.z * 2.1 + broad * 0.8);
    // Varied, short curves in the shallow band's outer edge, not a straight
    // artificial border. Coverage stays on the already canonical wet side.
    const width = .43 + .14 * broad + .06 * small;
    const t = Math.min(1,Math.max(0,depth/width));
    const seabedVisibility = .70 * (1 - t*t*(3 - 2*t));
    const bedsilt = [94, 132, 127];
    return point.tint=natural.map((value,i)=>value + (bedsilt[i]-value)*seabedVisibility);
  };

  // For <=512-unit detail tiles, nearbyLandforms uses the original
  // conservative tile-radius + 80 reach. An empty set proves no local
  // wilderness feature can alter any 8x8 sample's water. Larger tiles
  // deliberately skip that formation scan, so they keep the full probe.
  const noLocalLandforms = tile.size <= 512 && formations.length === 0;
  // A 2048 parent probes on a wider grid than its 1024 children.
  // A small inland lake can fall between those samples, making part of
  // the forest switch from the adaptive mesh to the ordinary mesh.
  let inheritsSmallLake = false;
  const findChildLake = () => {
    const centre = sourceToLonLat(tile.minX + 1024, tile.minZ + 1024);
    if (!climateSampleAt(centre).forestFamily) return false;
    for (let j = 0; j <= 16; j++) for (let i = 0; i <= 16; i++) {
      // Both-even coordinates were already proved free of major water.
      if (((i | j) & 1) !== 0 &&
          sparseNaturalWildernessWaterKindAt(tile.minX + i * 128, tile.minZ + j * 128) === "lake")
        return true;
    }
    return false;
  };
  // Most tiles contain no local roads, settlement or relief and cannot
  // replace the original mesh unless real SEED water changes across them.
  // The canonical composer preserves base.water verbatim: use the identical
  // hydrology+wilderness water channel for this negative-only proof before
  // doing 81 costly road/site/final-surface compositions. Any actual
  // coastline or feature still uses the full original composed sampling.
  if (!formations.length && !segments.length && !preparedRoads.length && !preparedPlace) {
    let firstMajor: string | undefined, mixedMajor = false;
    let wet4 = false, dry4 = false;
    for (let z = 0; z <= 8; z++)
      for (let x = 0; x <= 8; x++) {
        const sx = tile.minX + tile.size * x / 8,
          sz = tile.minZ + tile.size * z / 8,
          wet = noLocalLandforms ? naturalWaterKindAt(sx, sz) : sparseNaturalWildernessWaterKindAt(sx, sz),
          major = wet === "lake" || wet === "ocean" ? "wet" : "dry";
        if (firstMajor === undefined) firstMajor = major;
        else if (major !== firstMajor) mixedMajor = true;
        if (!mixedMajor && tile.size<=16 && (wet==="ocean" || wet==="none") && (x%4===0 && z%4===0)) {
          const m=macroSampleAt(sourceToLonLat(sx,sz)),
            edgeM=Math.abs(m.coastDistanceRad)*SOURCE_PRESENTATION_RADIUS*CANONICAL_METRES_PER_SOURCE_UNIT;
          if ((wet==="ocean" && edgeM<2.45) || (wet==="none" && m.land && edgeM<.75)) mixedMajor=true;
        }
        if ((x & 1) === 0 && (z & 1) === 0) {
          if (wet === "none") dry4 = true;
          else wet4 = true;
        }
      }
    if (!mixedMajor && tile.size === 2048 && firstMajor === "dry")
      inheritsSmallLake = findChildLake();
    if (!mixedMajor && !inheritsSmallLake)
      return { ...unchanged, waterBoundary4: wet4 && dry4 };
  }

  let oceanShallowTile = false,
    oceanPresent = false,
    majorBoundary = false,
    initialWet: string | undefined,
    waterProbeWet = false,
    waterProbeDry = false;
  for (let z = 0; z <= 8; z++)
    for (let x = 0; x <= 8; x++) {
      const s = sample(
          tile.minX + (tile.size * x) / 8,
          tile.minZ + (tile.size * z) / 8,
        ),
        major = s.wet === "lake" || s.wet === "ocean" ? "wet" : "dry";
      // The 4x4 water-boundary probe used by fine-tile refinement is the
      // even-coordinate subset of these same 8x8 canonical samples.
      oceanPresent ||= s.wet==="ocean";
      if (tile.size<=16 && (s.wet==="ocean" || (s.wet==="none" && s.surface.groundMaterial==="Sandy beach")) &&
          Math.abs(shoreDistance(s))*CANONICAL_METRES_PER_SOURCE_UNIT < (s.wet==="ocean"?2.45:.75))
        oceanShallowTile=true;
      if ((x & 1) === 0 && (z & 1) === 0) {
        if (s.wet === "none") waterProbeDry = true;
        else waterProbeWet = true;
      }
      if (initialWet === undefined) initialWet = major;
      else if (major !== initialWet) majorBoundary = true;
    }
  const waterBoundary4 = waterProbeWet && waterProbeDry;
  oceanShallowTile ||= tile.size<=16 && majorBoundary && oceanPresent;
  if (!formations.length && !segments.length && !majorBoundary && !inheritsSmallLake && !oceanShallowTile && !preparedRoads.length && !preparedPlace)
    return { ...unchanged, waterBoundary4 };
  // These canonical feature descriptors are fixed for this tile. Adaptive
  // recursion may visit thousands of cells; avoid repeating unchanged
  // metre-scale conversion and segment vector lengths at every visit.
  const formationMetres = formations.map(f => ({ f, metres: sourceUnitsPerMetreAt(f.z) })),
    segmentVectors = segments.map(s => {
      const dx = wrapSourceX(s.bx - s.ax), dz = s.bz - s.az;
      return { s, dx, dz, lengthSquared: dx * dx + dz * dz || 1,
        minDx: Math.min(0, dx), maxDx: Math.max(0, dx),
        minDz: Math.min(0, dz), maxDz: Math.max(0, dz) };
    });

  const originX = tile.minX + tile.size / 2,
    originZ = tile.minZ + tile.size / 2;
  const dryPigmentVertex: boolean[] | undefined = tile.size === 512 && refineForestPigment ? [] : undefined;
  const vertex = (p: Sample, group: "surface" | "skirt") => {
    const skirtKey = group === "skirt" ? `${p.x}/${p.z}/${p.y}` : "",
      cached = group === "surface" ? p.surfaceVertexIndex : skirtVertexIndices.get(skirtKey);
    if (cached !== undefined) return cached;
    const index = positions.length / 3;
    if (group === "surface") p.surfaceVertexIndex = index;
    else skirtVertexIndices.set(skirtKey, index);
    positions.push(p.x - originX, p.y, p.z - originZ);
    normals.push(0, 0, 0);
    const rgb = tint(p);
    // Road uses 255. Values <= 140 belong to shallow/wet-sand detail only;
    // the existing road mask starts at 0.68 (174/255).
    const detail = p.material === "Road" && p.wet === "none" ? 255 :
      Math.round(140 * (p.beachCoverage ?? 0));
    colors.push(...rgb, detail);
    if (dryPigmentVertex && group === "surface")
      dryPigmentVertex[index] = p.wet === "none" && p.material !== "Road" && detail === 0;
    uvs.push(
      p.x / SOURCE_PRESENTATION_WIDTH + 0.5,
      Math.max(0, Math.min(1, 0.5 + (2 * p.z) / SOURCE_PRESENTATION_WIDTH)),
    );
    return index;
  };
  const emitTriangle = (
    a: Sample,
    b: Sample,
    c: Sample,
    group: "surface" | "skirt" = "surface",
  ) => {
    const ux = b.x - a.x,
      uy = b.y - a.y,
      uz = b.z - a.z,
      vx = c.x - a.x,
      vy = c.y - a.y,
      vz = c.z - a.z,
      nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx,
      area = Math.hypot(nx,ny,nz);
    if(area<1e-14)return;
    const ia = vertex(a, group), ib = vertex(b, group), ic = vertex(c, group);
    // Preserve ordered indexed-normal sums without allocating a fresh
    // three-element array for every emitted adaptive triangle.
    normals[ia * 3] += nx;
    normals[ia * 3 + 1] += ny;
    normals[ia * 3 + 2] += nz;
    normals[ib * 3] += nx;
    normals[ib * 3 + 1] += ny;
    normals[ib * 3 + 2] += nz;
    normals[ic * 3] += nx;
    normals[ic * 3 + 1] += ny;
    normals[ic * 3 + 2] += nz;
    indices.push(ia, ib, ic);
  };
  // Both shoreline and road-cut caches use default-sort lexicographic keys.
  // Compare the two exact strings without allocating and sorting a pair per cut.
  const cutEdgeKey = (a: Sample, b: Sample) => {
    const first = `${a.x}/${a.z}`, second = `${b.x}/${b.z}`;
    return first <= second ? `${first}|${second}` : `${second}|${first}`;
  };
  const cuts = new Map<string, { wet: Sample; dry: Sample }>();
  const wet = (p: Sample) => p.wet !== "none";
  const cut = (a: Sample, b: Sample) => {
    const key = cutEdgeKey(a, b);
    let result = cuts.get(key);
    if (result) return result;
    if (cuts.size >= 8192) throw new RangeError("Natural shoreline cut cap exceeded");
    let lo = 0, hi = 1;
    for (let i = 0; i < 10; i++) {
      const t = (lo + hi) / 2;
      const inside = naturalWaterKindAt(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t) !== "none";
      if (inside === wet(a)) lo = t; else hi = t;
    }
    const before = sample(a.x + (b.x - a.x) * lo, a.z + (b.z - a.z) * lo);
    const after = sample(a.x + (b.x - a.x) * hi, a.z + (b.z - a.z) * hi);
    result = wet(before) ? { wet: before, dry: after } : { wet: after, dry: before };
    cuts.set(key, result);
    return result;
  };
  const bankFaces: Array<[{wet:Sample;dry:Sample},{wet:Sample;dry:Sample}]> = [];
  const roadCuts = new Map<string, { road: Sample; ground: Sample }>();
  const onRoad = (p: Sample) => p.wet === "none" && p.material === "Road";
  const roadCut = (a: Sample, b: Sample) => {
    const key = cutEdgeKey(a, b);
    const cached = roadCuts.get(key);
    if (cached) return cached;
    if (roadCuts.size >= 8192)
      throw new RangeError("Natural road material cut cap exceeded");
    // Locate the canonical road/material boundary instead of interpolating a
    // binary vertex tint over the full adaptive triangle (a jagged shoulder).
    // Always bisect from the same end, even when adjacent triangles or
    // tiles encounter this edge in opposite winding.
    if (a.x > b.x || (a.x === b.x && a.z > b.z)) [a, b] = [b, a];
    const wasRoad = onRoad(a);
    let lo = 0, hi = 1;
    for (let i = 0; i < 5; i++) {
      const t = (lo + hi) / 2;
      const x = a.x + (b.x - a.x) * t;
      const z = a.z + (b.z - a.z) * t;
      const midRoad = finalSurfaceGroundMaterialAt(x, z) === "Road";
      if (midRoad === wasRoad) lo = t;
      else hi = t;
    }
    const before = sample(a.x + (b.x - a.x) * lo, a.z + (b.z - a.z) * lo);
    const after = sample(a.x + (b.x - a.x) * hi, a.z + (b.z - a.z) * hi);
    // Distinct pigment vertices, one exact physical edge. Keeping the
    // bracket endpoints as geometry left open strips between the two meshes
    // (a visible crack and a missing floor sample for FPS). Do not bridge
    // wet banks; roadTriangle only calls this on dry triangles.
    const join = {x:(before.x + after.x) / 2, y:(before.y + after.y) / 2,
      z:(before.z + after.z) / 2};
    const copy = (side: Sample): Sample => ({...join, material:side.material,
      wet:side.wet, surface:side.surface, tint:tint(side)});
    const result = onRoad(before)
      ? { road: copy(before), ground: copy(after) }
      : { road: copy(after), ground: copy(before) };
    roadCuts.set(key, result);
    return result;
  };
  const roadTriangle = (a: Sample, b: Sample, c: Sample) => {
    // Most triangles have a single material. Avoid three-element scratch arrays
    // and predicate callbacks until the exact mixed-material split needs them.
    const firstRoad = onRoad(a);
    if (wet(a) || wet(b) || wet(c) ||
        (onRoad(b) === firstRoad && onRoad(c) === firstRoad))
      return emitTriangle(a, b, c);
    const corners = [a, b, c];
    // Separate road and soil triangles at the same canonical boundary.
    // No triangle may blend road alpha over an unrelated shoulder.
    for (const road of [false, true]) {
      const polygon: Sample[] = [];
      for (let i = 0; i < 3; i++) {
        const p = corners[i], q = corners[(i + 1) % 3];
        if (onRoad(p) === road) polygon.push(p);
        if (onRoad(p) !== onRoad(q))
          polygon.push(road ? roadCut(p, q).road : roadCut(p, q).ground);
      }
      for (let i = 1; i < polygon.length - 1; i++)
        emitTriangle(polygon[0], polygon[i], polygon[i + 1]);
    }
  };
  const triangle = (a: Sample, b: Sample, c: Sample, group: "surface" | "skirt"="surface") => {
    if(group==="skirt")return emitTriangle(a,b,c,group);
    if (wet(a) === wet(b) && wet(b) === wet(c)) return roadTriangle(a,b,c);
    const corners = [a,b,c];
    if (tile.size <= 32 && corners.some(p=>p.wet==="lake") && corners.every(p=>p.wet==="none" || p.wet==="lake")) {
      const ends: Array<{wet:Sample;dry:Sample}> = [];
      for(let i=0;i<3;i++) {
        const p=corners[i],q=corners[(i+1)%3];
        if(wet(p)!==wet(q)) ends.push(cut(p,q));
      }
      if(ends.length===2 && ends.every(q=>q.wet.wet==="lake" && !wet(q.dry)))
        bankFaces.push([ends[0],ends[1]]);
    }
    for (const water of [false,true]) {
      const polygon: Sample[] = [];
      for (let i=0;i<3;i++) {
        const p=corners[i],q=corners[(i+1)%3];
        if (wet(p) === water) polygon.push(p);
        if (wet(p) !== wet(q)) polygon.push(water ? cut(p,q).wet : cut(p,q).dry);
      }
      for (let i=1;i<polygon.length-1;i++) roadTriangle(polygon[0],polygon[i],polygon[i+1]);
    }
  };
  const quad = (
    a: Sample,
    b: Sample,
    c: Sample,
    d: Sample,
    group: "surface" | "skirt" = "surface",
  ) => {
    triangle(a, b, c, group);
    triangle(a, c, d, group);
  };

  const nearRiver = (x: number, z: number, size: number) => {
    // Visit the identical segment order and keep the exact closest-point
    // predicate; avoid allocating a fresh .some callback for every adaptive cell.
    for (const { s, dx, dz, lengthSquared, minDx, maxDx, minDz, maxDz } of segmentVectors) {
      const reach = (size * Math.SQRT2) / 2 + s.width + RIVER_BANK_HALF_WIDTH_SOURCE,
        qz = z - s.az;
      // A point outside the segment's reach-expanded box cannot pass the
      // original exact closest-point distance test. Reject it before wrap and
      // projection work, retaining exact math for every possible river cell.
      if (qz < minDz - reach || qz > maxDz + reach) continue;
      const qx = wrapSourceX(x - s.ax);
      if (qx < minDx - reach || qx > maxDx + reach) continue;
      const t = Math.max(0, Math.min(1, (qx * dx + qz * dz) / lengthSquared));
      if (Math.hypot(qx - dx * t, qz - dz * t) <= reach) return true;
    }
    return false;
  };

  // Adaptive cells reuse one ordered formation scan rather than allocating
  // a new .find predicate on every visit; preserve the first matching SEED
  // formation, the exact wrap conversion and the strict radial boundary.
  const formationAt = (point: Sample, size: number) => {
    for (const { f, metres: m } of formationMetres) {
      const east = wrapSourceX(point.x-f.x)/m.x,
        north = (point.z-f.z)/m.z,
        reach = f.radiusM+size/m.z;
      // A point outside either reach extent cannot pass the original exact
      // radial threshold. Keep Math.hypot for every possible landform cell.
      if (east >= -reach && east <= reach && north >= -reach && north <= reach &&
          Math.hypot(east,north)<reach) return f;
    }
    return undefined;
  };

  const majorWet = (s: Sample) => s.wet === "ocean" || s.wet === "lake";
  // Reuse a single predicate across adaptive cells; do not create an array
  // and callback closure for every short-circuit coast probe.
  const nearCoastPoint = (s: Sample, reach: number) =>
    s.wet === "none" && Math.abs(shoreDistance(s)) <= reach;
  // The 2048 feature mesh can span a dry 1024 child that used the
  // ordinary (64-unit) grid plus another child that was already adaptive.
  // On dry forest cells only, preserve the sampling used by the underlying
  // child instead of letting the coastline switch the whole forest grid.
  const childHasMajorWaterEdge = new Map<number, boolean>();
  const childForestStride = (x: number, z: number) => {
    if (tile.size !== 2048) return 32;
    const dx = x >= tile.minX + 1024 ? 1 : 0, dz = z >= tile.minZ + 1024 ? 1 : 0,
      child = dx + dz * 2;
    const cached = childHasMajorWaterEdge.get(child);
    if (cached !== undefined) return cached ? 32 : 64;
    const x0 = tile.minX + dx * 1024, z0 = tile.minZ + dz * 1024;
    let dry = false, wet = false;
    for (let j = 0; j <= 8 && !(dry && wet); j++)
      for (let i = 0; i <= 8 && !(dry && wet); i++) {
        const water = sparseNaturalWildernessWaterKindAt(x0 + i * 128, z0 + j * 128);
        if (water === "ocean" || water === "lake") wet = true;
        else dry = true;
      }
    childHasMajorWaterEdge.set(child, dry && wet);
    return dry && wet ? 32 : 64;
  };
  // Track the triangles the 512 tier would originally have drawn before
  // optional refinements. Their interpolated tint is the far end of the fade.
  const coarseDryCells = new Map<number, Map<number, readonly Sample[]>>();
  const middleForest = tile.size === 512 && refineForestPigment;
  const visit = (x: number, z: number, size: number, refiningDry = false) => {
    const half = size / 2,
      a = sample(x, z),
      b = sample(x, z + size),
      c = sample(x + size, z + size),
      d = sample(x + size, z),
      middle = sample(x + half, z + half),
      river = nearRiver(middle.x, middle.z, size),
      majorClass = majorWet(a),
      major = majorWet(b) !== majorClass || majorWet(c) !== majorClass ||
        majorWet(d) !== majorClass || majorWet(middle) !== majorClass,
      coastReach = size * Math.SQRT2 + 8,
      nearCoast = majorBoundary && (
        nearCoastPoint(a, coastReach) || nearCoastPoint(b, coastReach) ||
        nearCoastPoint(c, coastReach) || nearCoastPoint(d, coastReach) ||
        nearCoastPoint(middle, coastReach)
      ),
      // Threshold-limited road distance retains the identical yes/no geometry
      // decision while skipping far immutable polyline segments in every cell.
      roadReach = size * Math.SQRT2 / 2 + 12,
      // Save the first strictly-near road witness; all earlier canonical roads
      // were outside the wider reach and cannot satisfy the narrower bank test.
      roadWitness = firstRoadWithinReach(middle.x, middle.z, preparedRoads, roadReach),
      road = roadWitness >= 0,
      // The worker uses this mesh instead of the coarse ground refinement at
      // real river crossings. Tighten only road-adjacent mixed wet/dry landing
      // cells, not entire river strips or unrelated tiles.
      bridgeReach = size * Math.SQRT2 / 2 + 2,
      // A road within the smaller inclusive bridge reach must also be inside
      // the wider strict road reach (12 > 2). A failed wide probe already
      // proves this expensive second canonical road-distance search is false.
      bridgeBank = river && road && (wet(a) !== wet(middle) || wet(b) !== wet(middle) ||
        wet(c) !== wet(middle) || wet(d) !== wet(middle)) &&
        firstRoadWithinReach(middle.x, middle.z, preparedRoads, bridgeReach, true, roadWitness) >= 0,
      materialBoundary = a.material !== middle.material || b.material !== middle.material ||
        c.material !== middle.material || d.material !== middle.material,
      prepared = road || (preparedPlace && materialBoundary),
      formation = formationAt(middle, size),
      lakeLip = tile.size<=16 && (a.wet==="lake" || b.wet==="lake" || c.wet==="lake" || d.wet==="lake" || middle.wet==="lake") &&
        (major || (middle.wet==="lake" && Math.abs(shoreDistance(middle))<size*.78+.32)),
      oceanLip = tile.size<=16 && oceanShallowTile &&
        (major || ((middle.wet==="ocean" || middle.surface.groundMaterial==="Sandy beach") &&
          Math.abs(shoreDistance(middle))*CANONICAL_METRES_PER_SOURCE_UNIT<2.25+size*3)),
      target = lakeLip && !formation && !river && !prepared ? .25 : oceanLip && !formation && !river && !prepared ? .25 : formation ? Math.max(tile.size/128,formation.kind==='waterfall'?.125:formation.kind==='hill'?1:.5) : bridgeBank ? Math.max(0.25, tile.size / 256) : river
        ? Math.max(tile.size / 128, Math.min(
            tile.size >= 256 ? 2 : tile.size >= 128 ? 1 : 0.5,
            tile.size / 32,
          ))
        : prepared ? Math.max(0.5, tile.size / 64) : Math.max(2, (inheritsSmallLake && major ? 1024 : tile.size) / 128);
    // The ordinary 128- and 256-unit detail meshes have a four-unit
    // pigment grid. A 256-unit adaptive tile must not stretch the same dry
    // forest pigment over a feature-free 16-unit polygon next to a river or road.
    const dryForest = refineForestPigment && size > (tile.size > 512 ? 32 : 4) &&
      !formation && !river && !major && !nearCoast && !prepared &&
      middle.surface.vegetationDensityScale > 0.35 &&
      a.wet === "none" && b.wet === "none" && c.wet === "none" && d.wet === "none" && middle.wet === "none" &&
      (middleForest
        ? climateSampleAt(sourceToLonLat(middle.x, middle.z)).forestFamily === "conifer-boreal"
        : !!climateSampleAt(sourceToLonLat(middle.x, middle.z)).forestFamily);
    const pigmentStride = dryForest && tile.size > 512 ? childForestStride(middle.x, middle.z) : 4,
      inheritOrdinaryGrid = dryForest && size === 64 && pigmentStride === 64;
    const required = size > target && (formation || river || major || nearCoast || prepared || lakeLip || oceanLip);
    const optional = dryForest && size > pigmentStride;
    const needsCentre = () => river || major || materialBoundary || middle.wet !== a.wet ||
      (!inheritOrdinaryGrid && dryCellReliefMidpointNeeded(a, b, c, d, middle));
    if (required || optional) {
      let marked = refiningDry;
      if (middleForest && !required && optional && !refiningDry) {
        let cells = coarseDryCells.get(size);
        if (!cells) coarseDryCells.set(size, cells = new Map());
        const count = tile.size / size;
        cells.set(((z - tile.minZ) / size) * count + (x - tile.minX) / size,
          needsCentre() ? [a, b, c, d, middle] : [a, b, c, d]);
        marked = true;
      }
      visit(x, z, half, marked);
      visit(x, z + half, half, marked);
      visit(x + half, z + half, half, marked);
      visit(x + half, z, half, marked);
      return;
    }
    if (++leaves > NATURAL_MESH_LIMITS.leaves)
      throw new NaturalSurfaceBudgetExceeded("Natural mesh leaf cap exceeded");

    const centreNeeded = needsCentre();
    if (centreNeeded) {
      triangle(a, b, middle);
      triangle(b, c, middle);
      triangle(c, d, middle);
      triangle(d, a, middle);
    } else quad(a, b, c, d);
  };

  const base = tile.size / 16;
  for (let z = 0; z < 16; z++)
    for (let x = 0; x < 16; x++)
      visit(tile.minX + x * base, tile.minZ + z * base, base);

  // Surface vertices are uniquely indexed before skirts append their separately
  // normalled edge vertices. Tests can validate canonical top heights directly.
  const surfaceVertices = positions.length / 3;
  // The two clipped tops can differ in elevation by many metres. Connect
  // their exact boundary points, without shifting either authoritative top.
  for (const [a,b] of bankFaces) {
    const base = (q:{wet:Sample;dry:Sample}):Sample => ({
      ...q.dry, x:q.wet.x,z:q.wet.z,y:q.wet.y,
      tint:tint(q.dry).map((component,i)=>component*(i===2?.70:.58)),
    });
    const ta=base(a), tb=base(b);
    emitTriangle(a.dry,b.dry,tb,"skirt");
    emitTriangle(a.dry,tb,ta,"skirt");
  }

  // A close lake bank already has its own connecting face. Use the same
  // fine edge samples for skirts so a long border chord cannot emerge through it.
  const borderStep = oceanShallowTile && tile.size <= 16 ? .25 : bankFaces.length && tile.size <= 16 ? .25 : formations.length ? Math.max(tile.size/128,.125) : segments.length
    ? Math.max(tile.size / 128, Math.min(tile.size >= 256 ? 2 : tile.size >= 128 ? 1 : 0.5, tile.size / 32))
    : Math.max(4, tile.size / 128);
  for (let edge = 0; edge < 4; edge++)
    for (let offset = 0; offset < tile.size; offset += borderStep) {
      const next = Math.min(tile.size, offset + borderStep),
        point = (t: number) =>
          edge === 0
            ? sample(tile.minX + t, tile.minZ)
            : edge === 1
              ? sample(tile.minX + tile.size, tile.minZ + t)
              : edge === 2
                ? sample(tile.minX + tile.size - t, tile.minZ + tile.size)
                : sample(tile.minX, tile.minZ + tile.size - t),
        a = point(offset), b = point(next);
      const skirt = (a: Sample,b: Sample) => quad(a,b,{...b,y:b.y-12},{...a,y:a.y-12},"skirt");
      // A coarse dry-to-water chord can put the skirt's top above the real
      // channel. Split it at the same exact shoreline used by the top surface.
      if(wet(a)!==wet(b)) {
        const boundary=cut(a,b);
        skirt(a,wet(a)?boundary.wet:boundary.dry);
        skirt(wet(b)?boundary.wet:boundary.dry,b);
      } else skirt(a,b);
    }

  for (let index = 0; index < positions.length / 3; index++) {
    const x = normals[index * 3],
      y = normals[index * 3 + 1],
      z = normals[index * 3 + 2],
      length = Math.hypot(x, y, z) || 1;
    normals[index * 3] = x / length;
    normals[index * 3 + 1] = y / length;
    normals[index * 3 + 2] = z / length;
  }

  let forestCoarseTint: Uint8Array | undefined;
  if (coarseDryCells.size) {
    forestCoarseTint = new Uint8Array(colors);
    const linear = Array.from({ length: 256 }, (_, i) => Math.pow(i / 255, 2.2));
    const linearTint = new Map<Sample, number[]>();
    const rgb = (p: Sample) => {
      let value = linearTint.get(p);
      if (!value) {
        value = tint(p).map(v => linear[Math.max(0, Math.min(255, Math.trunc(v)))]);
        linearTint.set(p, value);
      }
      return value;
    };
    for (let i = 0; i < surfaceVertices; i++) {
      const x = positions[i * 3] + originX, z = positions[i * 3 + 2] + originZ;
      // Never rewrite the original road mask or the clipped water triangles.
      if (!dryPigmentVertex?.[i]) continue;
      for (const [size, cells] of coarseDryCells) {
        const count = tile.size / size;
        const u0 = (x - tile.minX) / size, v0 = (z - tile.minZ) / size;
        const ix = Math.min(count - 1, Math.floor(u0)), iz = Math.min(count - 1, Math.floor(v0));
        const corners = cells.get(iz * count + ix);
        if (!corners) continue;
        const u = u0 - ix, v = v0 - iz;
        const [a, b, c, d, middle] = corners;
        let first: Sample = a, second: Sample = u <= v ? b : d, third: Sample = c;
        let wa = 1 - Math.max(u, v), wb = Math.abs(u - v), wc = Math.min(u, v);
        if (middle) {
          third = middle;
          if (u <= v && u + v <= 1) { first = a; second = b; wa = 1-u-v; wb = v-u; wc = 2*u; }
          else if (u <= v) { first = b; second = c; wa = v-u; wb = u+v-1; wc = 2*(1-v); }
          else if (u + v >= 1) { first = c; second = d; wa = u+v-1; wb = u-v; wc = 2*(1-u); }
          else { first = d; second = a; wa = u-v; wb = 1-u-v; wc = 2*v; }
        }
        const ca = rgb(first), cb = rgb(second), cc = rgb(third);
        for (let channel = 0; channel < 3; channel++)
          forestCoarseTint[i * 4 + channel] = Math.round(255 * Math.pow(
            Math.max(0, wa * ca[channel] + wb * cb[channel] + wc * cc[channel]), 1/2.2));
        break;
      }
    }
  }

  const geometry = {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    colors: new Uint8Array(colors),
    indices: new Uint32Array(indices),
    uvs: new Float32Array(uvs),
    ...(forestCoarseTint ? { forestCoarseTint } : {}),
  };
  return {
    geometry,
    replaced: true,
    leaves,
    samples: sampleCount,
    surfaceVertices,
    waterBoundary4,
    cpuScratchBytesEstimated:
      (positions.length + normals.length + colors.length + indices.length + uvs.length) *
        8 +
      (forestCoarseTint?.byteLength ?? 0) + (dryPigmentVertex?.length ?? 0) * 8 +
      sampleCount * 200 + sampleRows.size * 128 +
      skirtVertexIndices.size * 96 + cuts.size * 256 + roadCuts.size * 512 + bankFaces.length * 64,
  };
}
