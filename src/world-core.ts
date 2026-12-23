import { roadWidthM, ROAD_SHOULDER_M, MAX_ROAD_SUPPORT_M } from "./road-dimensions.ts";
import { transportResourceBytesEstimated } from "./transport-network.ts";
import { wildernessTerrainAt, wildernessTerrainCacheState } from './wilderness-terrain.ts';
import { nearestCriticalSiteAt, nearbyCriticalSites, siteAccessRoads, siteSurfaceSample, siteRegistryBytesEstimated } from "./sites.ts";
/** World authority. Pure coordinate functions; no RNG, mutable sequence or wall clock. */
import { WORLD_FOUNDATION_VERSION, WORLD_SEED, COARSE_GEOGRAPHY_VERSION } from "./config.ts";
import {
  CANONICAL_METRES_PER_SOURCE_UNIT,
  canonicalCellId,
  SOURCE_PRESENTATION_POLE_DISTANCE,
  SOURCE_PRESENTATION_RADIUS,
  sourceToLonLat,
  wrapSourceX,
} from "./planet.ts";
import { canonicalRoadBucketCells, canonicalRoadBucketX } from "./road-spatial-index.ts";
import { streamingBudgetForViewport } from "./streaming.ts";
import { nearestSurfacePlace, places, roadDistanceAt, roads, type Place, type Road } from "./geography.ts";
import { macroSampleAt } from "./macro-geography.ts";
import { freshwaterCrossingAt, drainageCoarseSegments, naturalSurfaceAt } from "./hydrology.ts";
import {
  WORLD_BUILDING_PRIORITIES,
  compareSurfaceModifiers,
  composeFinalSurface,
  type FinalSurface,
  type SurfaceBase,
  type SurfaceMaterial,
  type SurfaceModifier,
} from "./final-surface.ts";
export { WORLD_SEED } from "./config.ts";
export const GENERATOR_VERSION = WORLD_FOUNDATION_VERSION;
export const WORLD_SIZE = 262144;
export const WORLD_MIN = -WORLD_SIZE / 2;
export const CELL_SIZE = 2;
export const MAX_LEVEL = 17; // Finest render tile and logical cell are both 2 × 2 source units.
export type Tile = {
  level: number;
  x: number;
  z: number;
  key: string;
  size: number;
  minX: number;
  minZ: number;
};
export type Feature = {
  kind: "house" | "keep" | "tree" | "rock" | "field" | "well";
  x: number;
  z: number;
  y: number;
  code: string;
  variant: number;
};
export type Cell = {
  code: string;
  x: number;
  z: number;
  elevation: number;
  biome: string;
  walkable: boolean;
  tile: string;
};
export type ProvinceSeed = {
  code: string;
  x: number;
  z: number;
  domain: "Mainland" | "Archipelago";
  elevationLimit: number;
};
export type RegionSeed = {
  code: string;
  x: number;
  z: number;
  landform: "Mainland" | "Island" | "Ocean" | "Lake";
  radius: number;
  elevationLimit: number;
  parent: ProvinceSeed;
};
export type DistrictSeed = {
  code: string;
  x: number;
  z: number;
  parent: RegionSeed;
  coastOffset: number;
  beachWidth: number;
};
export type PatchSeed = {
  code: string;
  x: number;
  z: number;
  parent: DistrictSeed;
  grain: number;
};

/** Stable integer coordinate digest. A content lookup, never a pseudorandom stream.
 * Digests can collide; coordinate-containing canonical codes are the actual identities. */
export function digest(text: string): number {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++)
    value = Math.imul(value ^ text.charCodeAt(i), 16777619);
  return value >>> 0;
}
export const SEED_VALUE = digest(`${WORLD_SEED}/${GENERATOR_VERSION}`);
const COORDINATE_LAYOUT_SEED_VALUE = digest(`${WORLD_SEED}/${COARSE_GEOGRAPHY_VERSION}`);
/** Five nested source-detail levels. Macro landform authority lives above them. */
export function provinceSeed(cx: number, cz: number): ProvinceSeed {
  const x = Math.floor(cx / 1000),
    z = Math.floor(cz / 1000),
    code = `${WORLD_SEED}/${GENERATOR_VERSION}/L1/${x}/${z}`,
    macro = macroSampleAt(sourceToLonLat(x * 2000 + 1000, z * 2000 + 1000));
  return {
    code,
    x,
    z,
    domain: macro.domain === "Mainland" ? "Mainland" : "Archipelago",
    elevationLimit: 620,
  };
}
// Neighbouring samples almost always share a region: remember the last one built.
let lastRegion: RegionSeed | undefined;
export function regionSeed(cx: number, cz: number): RegionSeed {
  const x = Math.floor(cx / 100),
    z = Math.floor(cz / 100);
  if (lastRegion && lastRegion.x === x && lastRegion.z === z) return lastRegion;
  const parent = provinceSeed(cx, cz),
    code = `${parent.code}/L2/${x - parent.x * 10}/${z - parent.z * 10}`,
    macro = macroSampleAt(sourceToLonLat(x * 200 + 100, z * 200 + 100));
  return (lastRegion = {
    code,
    x,
    z,
    landform: macro.domain,
    // Retained only as source-detail metadata; it no longer controls island geometry.
    radius: 64 + (digest(code) % 12),
    elevationLimit:
      macro.domain === "Mainland" ? 620 : macro.domain === "Island" ? 180 : 0,
    parent,
  });
}
export function districtSeed(cx: number, cz: number): DistrictSeed {
  const parent = regionSeed(cx, cz),
    x = Math.floor(cx / 10) - parent.x * 10,
    z = Math.floor(cz / 10) - parent.z * 10;
  const code = `${parent.code}/L3/${x}/${z}`,
    value = digest(code);
  return {
    code,
    x,
    z,
    parent,
    coastOffset: (value % 13) - 6,
    beachWidth: 3 + ((value >>> 8) % 4),
  };
}
export function patchSeed(cx: number, cz: number): PatchSeed {
  const parent = districtSeed(cx, cz),
    x = Math.floor(cx / 2) - (parent.parent.x * 50 + parent.x * 5),
    z = Math.floor(cz / 2) - (parent.parent.z * 50 + parent.z * 5);
  const code = `${parent.code}/L4/${x}/${z}`;
  return { code, x, z, parent, grain: digest(code) % 5 };
}
export function cellSeed(cx: number, cz: number) {
  const parent = patchSeed(cx, cz),
    x = cx - Math.floor(cx / 2) * 2,
    z = cz - Math.floor(cz / 2) * 2;
  const code = `${parent.code}/L5/${x}/${z}`;
  return {
    code,
    x,
    z,
    parent,
    surface: (parent.grain + (digest(code) % 3)) % 5,
  };
}
/** Signed macro coast margin in source/render units. Positive is dry land. */
export function islandCoast(x: number, z: number, _region?: RegionSeed) {
  return macroSampleAt(sourceToLonLat(x, z)).coastDistanceRad * SOURCE_PRESENTATION_RADIUS;
}
export function coordinateValue(x: number, z: number, layer: number): number {
  let n =
    COORDINATE_LAYOUT_SEED_VALUE ^
    Math.imul(x, 374761393) ^
    Math.imul(z, 668265263) ^
    Math.imul(layer, 1274126177);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return (n ^ (n >>> 16)) >>> 0;
}
const smooth = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
export function field(
  x: number,
  z: number,
  spacing: number,
  layer: number,
): number {
  const gx = Math.floor(x / spacing),
    gz = Math.floor(z / spacing);
  const tx = smooth(x / spacing - gx),
    tz = smooth(z / spacing - gz);
  const at = (a: number, b: number) =>
    (coordinateValue(a, b, layer) % 10001) / 10000;
  return lerp(
    lerp(at(gx, gz), at(gx + 1, gz), tx),
    lerp(at(gx, gz + 1), at(gx + 1, gz + 1), tx),
    tz,
  );
}
export function settlement(
  sx: number,
  sz: number,
): { x: number; z: number; name: string } {
  const v = coordinateValue(sx, sz, 10);
  return {
    x: sx * 512,
    z: sz * 512,
    name:
      sx === 0 && sz === 0
        ? "Alderwick"
        : [
            "Briarford",
            "Greyhaven",
            "Oakmere",
            "Westwatch",
            "Ashbourne",
            "Thornfield",
          ][v % 6],
  };
}

/** Explicit crossings use existing priority-4 water, never water invented for roads. */
export const RURAL_BRIDGE_MAX_LENGTH_M = 120;
let evidenceAnchors: {bridge:{x:number;z:number};bridgeTangent:{x:number;z:number};road:{x:number;z:number};terrace:{x:number;z:number};vegetationBoundary:{x:number;z:number};roadCode:string;villageCode:string;bridgeSpanM:number}|undefined;
export function finalSurfaceEvidenceAnchors() {
  if(evidenceAnchors)return evidenceAnchors;
  const village=places.find(p=>p.kind==='village')!;
  for(const road of roads){
    const path=road.centerline || [{x:road.fromX,z:road.fromZ},{x:road.toX,z:road.toZ}];
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i],rx=wrapSourceX(b.x-a.x),rz=b.z-a.z;
      for(const stream of drainageCoarseSegments){
        const sx=wrapSourceX(stream.bx-stream.ax),sz=stream.bz-stream.az,qx=wrapSourceX(stream.ax-a.x),qz=stream.az-a.z,den=rx*sz-rz*sx;
        if(Math.abs(den)<1e-9)continue;
        const t=(qx*sz-qz*sx)/den,u=(qx*rz-qz*rx)/den;
        if(t<0||t>1||u<0||u>1)continue;
        const bridge={x:wrapSourceX(a.x+rx*t),z:a.z+rz*t},surface=finalSurfaceAt(bridge.x,bridge.z),crossing=freshwaterCrossingAt(bridge.x,bridge.z,rx,rz);
        if(surface.water.kind!=='river'||surface.deckHeight===null||!crossing||crossing.spanM>RURAL_BRIDGE_MAX_LENGTH_M)continue;
        const length=Math.hypot(rx,rz)||1;
        evidenceAnchors={bridge,bridgeTangent:{x:rx/length,z:rz/length},road:{x:bridge.x+rx/length*40,z:bridge.z+rz/length*40},terrace:{x:village.x,z:village.z},vegetationBoundary:{x:village.x+102,z:village.z},roadCode:road.code,villageCode:village.code,bridgeSpanM:crossing.spanM};
        return evidenceAnchors;
      }
    }
  }
  throw new Error('No legal existing natural river crossing available for evidence');
}
function naturalSurfaceBaseAt(x:number,z:number,heightOnly=false):SurfaceBase {
  const natural=wildernessTerrainAt(x,z,naturalSurfaceAt(x,z,heightOnly));
  return {groundHeight:natural.groundHeight,material:natural.material,water:natural.water,walkable:natural.walkable,vegetationDensityScale:natural.vegetationDensityScale,reservedUse:null};
}

// Road cross-sections are physical dimensions. Source units are presentation
// coordinates (~15.27 canonical metres each) and must never be treated as metres.
const ROAD_SUPPORT_RADIUS = MAX_ROAD_SUPPORT_M / CANONICAL_METRES_PER_SOURCE_UNIT;
// Keep local walking samples from scanning roads across an entire province.
const ROAD_BUCKET_SIZE = 128;
const surfaceRoadBuckets = new Map<string, Road[]>();
const intercityRoads = new Set(roads);
const roadBucketKey = (bx: number, bz: number) => `${canonicalRoadBucketX(bx,ROAD_BUCKET_SIZE,WORLD_SIZE)}/${bz}`;
let surfaceRoadReferences=0, minimumIntercityRoadScale=1;
for (const road of [...roads, ...siteAccessRoads]) {
    // Physical width spans more source-X units towards the poles. The spatial
    // index must conservatively include that support, not silently drop roads
    // near a bucket boundary when their metre-based footprint reaches across.
    const path = road.centerline || [{ x: road.fromX, z: road.fromZ }, { x: road.toX, z: road.toZ }],
      rawLatitudeScale = Math.min(...path.map(point => Math.abs(Math.cos(sourceToLonLat(point.x, point.z).lat)))),
      latitudeScale = Math.max(0.01, rawLatitudeScale);
    if(intercityRoads.has(road))minimumIntercityRoadScale=Math.min(minimumIntercityRoadScale,rawLatitudeScale);
    for(const [bx,bz] of canonicalRoadBucketCells(road,ROAD_BUCKET_SIZE,ROAD_SUPPORT_RADIUS/latitudeScale,WORLD_SIZE)){
      const key=roadBucketKey(bx,bz),bucket=surfaceRoadBuckets.get(key)||[];
      bucket.push(road);surfaceRoadReferences++;
      surfaceRoadBuckets.set(key,bucket);
    }
}
// Conservative allowance for each map key/bucket and each array reference.
const surfaceRoadIndexBytesEstimated=(surfaceRoadBuckets.size+surfaceRoadReferences)*256;
for (const bucket of surfaceRoadBuckets.values())
  bucket.sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));

/** Width-aware footprint veto using the existing seam-aware terrain road index.
 * No closest-road shortcut: a farther trunk may overlap where a narrow trail
 * does not. In the wrapped source chart, point-to-segment support is at most
 * maxLimit/minimumIntercityRoadScale in X and maxLimit in Z. Fail closed if
 * that proof cannot fit inside the query cell and its eight neighbours. */
export function intercityRoadFootprintClearance(x:number,z:number,paddingM:number){
  const maxLimit=(4+paddingM)/CANONICAL_METRES_PER_SOURCE_UNIT;
  if(![x,z,paddingM,minimumIntercityRoadScale].every(Number.isFinite)||
     Math.abs(z)>=WORLD_SIZE/4||paddingM<0||paddingM>5||
     minimumIntercityRoadScale<=0||maxLimit/minimumIntercityRoadScale>=ROAD_BUCKET_SIZE)
    return {clear:false,candidateCount:0,valid:false};
  const qx=wrapSourceX(x),bx=Math.floor(qx/ROAD_BUCKET_SIZE),bz=Math.floor(z/ROAD_BUCKET_SIZE),
    candidates=new Set<Road>();
  for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++)
    for(const road of surfaceRoadBuckets.get(roadBucketKey(bx+dx,bz+dz))??[])
      if(intercityRoads.has(road))candidates.add(road);
  const zWindow=20/CANONICAL_METRES_PER_SOURCE_UNIT;
  for(const road of candidates){
    if(road.maxZ<z-zWindow||road.minZ>z+zWindow)continue;
    const limit=(roadWidthM(road)/2+paddingM)/CANONICAL_METRES_PER_SOURCE_UNIT;
    if(roadDistanceAt(qx,z,road,limit)<limit)return {clear:false,candidateCount:candidates.size,valid:true};
  }
  return {clear:true,candidateCount:candidates.size,valid:true};
}

function surfaceRoadAt(x: number, z: number, clearance = ROAD_SUPPORT_RADIUS, intercityOnly = false) {
  const wrappedX = wrapSourceX(x),
    bx = Math.floor(wrappedX / ROAD_BUCKET_SIZE),
    bz = Math.floor(z / ROAD_BUCKET_SIZE),
    reach = clearance > ROAD_SUPPORT_RADIUS ? Math.ceil(clearance / ROAD_BUCKET_SIZE) : 0;
  let bucket = surfaceRoadBuckets.get(roadBucketKey(bx, bz)) || [];
  if (reach) {
    const candidates = new Set<Road>();
    for (let dz = -reach; dz <= reach; dz++)
      for (let dx = -reach; dx <= reach; dx++)
        for (const road of surfaceRoadBuckets.get(roadBucketKey(bx + dx, bz + dz)) || [])
          candidates.add(road);
    bucket = [...candidates];
  }
  let road: Road | undefined,
    distance = clearance;
  for (const candidate of bucket) {
    if (intercityOnly && !intercityRoads.has(candidate)) continue;
    // Once a nearer road wins, no more-distant candidate can replace it.
    // Preserve the original 1e-8 tie window (including endpoint priority),
    // but let the road-segment Z/X bounds reject irrelevant long polylines.
    const candidateDistance = roadDistanceAt(wrappedX, z, candidate, distance + 1e-8);
    const endpointAtQuery = (r: Road) => Math.min(
      Math.hypot(wrapSourceX(wrappedX-r.fromX),z-r.fromZ),
      Math.hypot(wrapSourceX(wrappedX-r.toX),z-r.toZ)) < 1e-8,
      tied = Math.abs(candidateDistance-distance) < 1e-8;
    if (
      candidateDistance < distance-1e-8 ||
      (tied && (!road || (endpointAtQuery(candidate) && !endpointAtQuery(road)) ||
        (endpointAtQuery(candidate)===endpointAtQuery(road) && candidate.code < road.code)))
    ) {
      road = candidate;
      distance = candidateDistance;
    }
  }
  // A search bound is not a measured distance to a road. Returning the bound
  // here rejected every house/field whose clearance was >= that bound.
  return { road, distance: road ? distance : Infinity, candidateCount: bucket.length };
}

/** Default habitat exclusion from both the road and a conservative verge.
 * Units are metres from the maximum existing road/shoulder edge. This is a
 * provisional world-design margin, not a presentation or spawn radius. */
export const WILD_INTERCITY_VERGE_M = 30;

function wildlifeSafeRoadProbe(x:number,z:number,paddingM:number){
  return !surfaceRoadAt(x,z,ROAD_SUPPORT_RADIUS +
    (WILD_INTERCITY_VERGE_M + paddingM) / CANONICAL_METRES_PER_SOURCE_UNIT, true).road;
}

export function outsideIntercityWildlifeExclusion(x:number,z:number,footprintM=0){
  return [x,z,footprintM].every(Number.isFinite) && Math.abs(z)<WORLD_SIZE/4 &&
    footprintM>=0 && footprintM<=5 && wildlifeSafeRoadProbe(x,z,footprintM);
}

/** Covers the entire small source-space leg, including between samples and
 * across the longitude seam. Because the road metric cannot exceed source
 * displacement times M, expanding every sample by half a sample interval
 * covers any possible point on the leg. Long/unknown legs fail closed. */
export function wildlifeLegOutsideIntercityRoad(
  a: Readonly<{x:number;z:number}>, b: Readonly<{x:number;z:number}>, footprintM=0,
){
  if (![a.x,a.z,b.x,b.z,footprintM].every(Number.isFinite)
    || Math.max(Math.abs(a.z),Math.abs(b.z))>=WORLD_SIZE/4 || footprintM<0 || footprintM>5) return false;
  const dx=wrapSourceX(b.x-a.x), dz=b.z-a.z, lengthM=Math.hypot(dx,dz)*CANONICAL_METRES_PER_SOURCE_UNIT;
  if (lengthM>250) return false;
  const steps=Math.max(1,Math.ceil(lengthM/5)), margin=lengthM/(steps*2)+footprintM+1e-6;
  for(let n=0;n<=steps;n++)
    if(!wildlifeSafeRoadProbe(wrapSourceX(a.x+dx*n/steps),a.z+dz*n/steps,margin))return false;
  return true;
}

const settlementTerraceHeights = new Map<string, number>();
function settlementTerraceHeight(place: Place) {
  let value = settlementTerraceHeights.get(place.code);
  if (value === undefined) {
    value = naturalSurfaceBaseAt(place.x, place.z).groundHeight;
    settlementTerraceHeights.set(place.code, value);
  }
  return value;
}

// Segment latitude and east-vector projections are immutable canonical SEED
// constants. The surface composer can request the same road tangent thousands
// of times; never re-run sourceToLonLat + cosine for each segment on each point.
// Do not cache query coordinates, round results or change nearest-segment ties.
type RoadTangentSegment = {
  ax: number; az: number; dx: number; dz: number;
  latitudeScale: number; east: number; denominator: number;
};
const roadTangentSegments = new WeakMap<Road, readonly RoadTangentSegment[]>();
let roadTangentSegmentBytesEstimated = 0;
function tangentSegmentsFor(road: Road): readonly RoadTangentSegment[] {
  const cached = roadTangentSegments.get(road);
  if (cached) return cached;
  const path=road.centerline || [{x:road.fromX,z:road.fromZ},{x:road.toX,z:road.toZ}],
    segments: RoadTangentSegment[] = [];
  for(let i=1;i<path.length;i++) {
    const a=path[i-1],b=path[i],dx=wrapSourceX(b.x-a.x),dz=b.z-a.z,
      latitudeScale=Math.cos(sourceToLonLat(a.x,a.z).lat),
      east=dx*latitudeScale;
    segments.push({ax:a.x,az:a.z,dx,dz,latitudeScale,east,denominator:east*east+dz*dz||1});
  }
  roadTangentSegments.set(road,segments);
  roadTangentSegmentBytesEstimated += segments.length * 64;
  return segments;
}
/** The final road profile must select the same physical segment as S005 crossing inspection. */
export function roadTangentAt(x:number,z:number,road:Road) {
  const segments=tangentSegmentsFor(road);
  let best=Infinity,result={x:wrapSourceX(road.toX-road.fromX),z:road.toZ-road.fromZ,cx:x,cz:z,segment:0,t:0};
  for(let i=0;i<segments.length;i++){
    const {ax,az,dx,dz,latitudeScale,east,denominator}=segments[i],
      qx=wrapSourceX(x-ax),qz=z-az,queryEast=qx*latitudeScale,
      t=Math.max(0,Math.min(1,(queryEast*east+qz*dz)/denominator)),
      distance=Math.hypot(queryEast-east*t,qz-dz*t);
    if(distance<best){best=distance;result={x:dx,z:dz,cx:wrapSourceX(ax+dx*t),cz:az+dz*t,segment:i,t};}
  }
  return result;
}
const roadProfileHeights = new Map<string, readonly [number, number]>();
function roadProfileHeightAt(x: number, z: number, road: Road, nearest = roadTangentAt(x,z,road)) {
  const path=road.centerline||[{x:road.fromX,z:road.fromZ},{x:road.toX,z:road.toZ}],
    a=path[nearest.segment],b=path[nearest.segment+1],key=`${road.code}/PROFILE/${nearest.segment}`;
  let profile=roadProfileHeights.get(key);
  if(!profile){
    profile=[naturalSurfaceBaseAt(a.x,a.z).groundHeight,naturalSurfaceBaseAt(b.x,b.z).groundHeight];
    roadProfileHeights.set(key,profile);
    if(roadProfileHeights.size>2048)roadProfileHeights.delete(roadProfileHeights.keys().next().value!);
  }
  return lerp(profile[0],profile[1],nearest.t);
}

const boundedEarthwork = (
  desired: number,
  existing: number,
  maxCut: number,
  maxFill: number,
) => Math.max(existing - maxCut, Math.min(existing + maxFill, desired));

function surfaceModifiersAt(x: number, z: number, base: SurfaceBase) {
  let dryBridgeLandingOwner: string | undefined;
  const modifiers: SurfaceModifier[] = [],
    place = nearestSurfacePlace(x, z),
    roadMatch = surfaceRoadAt(x, z);
  if (place) {
    const dx = wrapSourceX(x - place.x),
      dz = z - place.z,
      // Settlement dimensions are metres, not legacy source units (~15 m each).
      // Keep a conservative inhabited envelope, rather than clearing kilometres of countryside.
      distance = Math.hypot(dx * Math.cos(place.canonicalPosition.lat), dz) * CANONICAL_METRES_PER_SOURCE_UNIT,
      radius = place.kind === "city" ? 1400 : 420,
      weight = 1 - smooth(clamp01((distance - radius) / 180)),
      terraceHeight = boundedEarthwork(
        settlementTerraceHeight(place),
        base.groundHeight,
        3,
        3,
      );
    if (weight > 0)
      modifiers.push({
        id: `${place.code}/PAD`,
        priority:
          place.kind === "city"
            ? WORLD_BUILDING_PRIORITIES.city
            : WORLD_BUILDING_PRIORITIES.village,
        weight,
        targetGroundHeight: terraceHeight,
        material: "Settlement",
        walkable: true,
        vegetationDensityScale: 0,
        reservedUse: place.code,
      });

    // The existing seeded keep is the representative priority-9 critical site.
    // It has its own small pad/reservation and therefore proves that sites can
    // deterministically override city/village/road ownership without a second
    // height/material authority.
    const siteX = place.x - 30,
      siteZ = place.z - 28,
      siteDistance = Math.hypot(wrapSourceX(x - siteX), z - siteZ),
      siteWeight = 1 - smooth(clamp01((siteDistance - 10) / 6));
    if (siteWeight > 0)
      modifiers.push({
        id: `${place.code}/SITE/KEEP`,
        priority: WORLD_BUILDING_PRIORITIES.site,
        weight: siteWeight,
        targetGroundHeight: terraceHeight,
        material: "Settlement",
        walkable: true,
        vegetationDensityScale: 0,
        reservedUse: `${place.code}/SITE/KEEP`,
      });
  }

  let siteCandidateCount = 0;
  // Priority-9 site pads can never modify wet canonical ground. In the cold
  // resident metre route, a wet point otherwise pays for a site-index lookup
  // and pad sample even though the original modifier is always discarded.
  // Bridge decks remain owned and checked by their original road modifier.
  if (base.water.kind === "none") {
    const site = nearestCriticalSiteAt(x, z, 16),
      siteSample = site ? siteSurfaceSample(site, x, z, base.groundHeight) : undefined;
    siteCandidateCount = site ? 1 : 0;
    if (site && siteSample && siteSample.influence > 0)
      modifiers.push({
        id: `${site.code}/PAD`,
        priority: WORLD_BUILDING_PRIORITIES.site,
        weight: siteSample.influence,
        targetGroundHeight: siteSample.height,
        material: "Settlement",
        walkable: siteSample.walkable,
        vegetationDensityScale: 0,
        reservedUse: site.code,
      });
  }

  const road = roadMatch.road;
  if (road) {
    const distance = roadMatch.distance,
      carriagewayRadius = roadWidthM(road) / (2 * CANONICAL_METRES_PER_SOURCE_UNIT),
      weight = 1 - smooth(clamp01((distance - carriagewayRadius) / (ROAD_SHOULDER_M / CANONICAL_METRES_PER_SOURCE_UNIT)));
    // Zero influence contributes no modifier or bridge deck. Do not resolve
    // a road profile, crossing, or natural support for a discarded candidate.
    if (weight > 0) {
      // A road profile and crossing use the identical nearest segment/t;
      // resolve that pure SEED tangent once instead of scanning the same
      // canonical polyline twice at every composed surface coordinate.
      const tangent = roadTangentAt(x,z,road),
      initialRoadHeight = boundedEarthwork(
        roadProfileHeightAt(x, z, road, tangent),
        base.groundHeight,
        4,
        3,
      ),
      // Keep the existing owned crossing available throughout its dry 80 m approach.
      // Without this reach the earthwork transition was disabled past the river bank.
      crossing = freshwaterCrossingAt(tangent.cx,tangent.cz,tangent.x,tangent.z,80),
      pierM = crossing ? Math.min(5,(RURAL_BRIDGE_MAX_LENGTH_M-crossing.spanM)/2) : 0;
    let roadHeight=initialRoadHeight,deckHeight:number|undefined;
    if(crossing&&distance<=5){
      const left=crossing.lo-pierM/crossing.metresPerUnit,right=crossing.hi+pierM/crossing.metresPerUnit,
        support=(t:number)=>{const px=tangent.cx+crossing.ux*t,pz=tangent.cz+crossing.uz*t,surface=naturalSurfaceBaseAt(px,pz);return {surface,height:Math.max(crossing.waterLevel+1,boundedEarthwork(roadProfileHeightAt(px,pz,road),surface.groundHeight,4,3))};},
        a=support(left),b=support(right),legal=a.surface.water.kind==='none'&&b.surface.water.kind==='none'&&a.height<=a.surface.groundHeight+3&&b.height<=b.surface.groundHeight+3&&Math.abs(b.height-a.height)/((right-left)*crossing.metresPerUnit)<=.08;
      if(legal){
        if(left<=0&&right>=0){
          deckHeight=lerp(a.height,b.height,-left/(right-left));
          // A dry-bank landing is a physical continuation of the same deck.
          // Cut/fill the existing roadbed to its walking top rather than leave
          // the pre-bridge road profile buried beneath or floating above it.
          // The pre-existing 4 m cut / 3 m fill bounds still fail closed.
          if(base.water.kind==='none')roadHeight=boundedEarthwork(deckHeight,base.groundHeight,4,3);
        }
        else if(base.water.kind==='none'){
          const gapM=Math.max(left,-right)*crossing.metresPerUnit;
          // Keep a bounded certificate for the generated *carriageway* immediately
          // beyond a legal deck. A bank-spanning grade stencil can reject an
          // otherwise gently graded strip here. This is metadata, not a terrain edit.
          if(gapM<=2 && distance<=carriagewayRadius)dryBridgeLandingOwner=road.code;
          // A 24 m smoothstep can exceed an 8% walkable approach grade even with a legal deck.
          // Use a longer linear, cut/fill-bounded roadbed transition on the SAME canonical route.
          if(gapM<80){const supportHeight=left>0?a.height:b.height;roadHeight=boundedEarthwork(lerp(supportHeight,roadHeight,clamp01(gapM/80)),base.groundHeight,4,3);}
        }
      }
    }
      modifiers.push({
        id: road.code,
        priority: WORLD_BUILDING_PRIORITIES.road,
        weight,
        targetGroundHeight: roadHeight,
        material: distance <= carriagewayRadius ? "Road" : undefined,
        walkable: true,
        vegetationDensityScale: 0,
        reservedUse: road.code,
        deckHeight: distance <= carriagewayRadius && deckHeight !== undefined &&
          deckHeight >= (base.water.kind==='none' ? roadHeight : base.groundHeight)
          ? deckHeight : undefined,
      });
    }
  }
  return {
    modifiers,
    candidateCount: roadMatch.candidateCount + (place ? 2 : 0) + siteCandidateCount,
    dryBridgeLandingOwner,
  };
}

// The canonical SEED/geometry composition is immutable for an exact source
// coordinate. A walking-grade probe, render vertex, and later route sample
// should not re-run the same road, hydrology, site and modifier composition.
// Cache the FULL pre-slope composition only; finalSurfaceAt still performs its
// original independent metre-grade/walkability checks on every uncached point.
const COMPOSED_POINT_CACHE_LIMIT = 4096;
const composedPointCache = new Map<string, ReturnType<typeof uncachedComposePointAt>>();
let composedPointCacheHits = 0;
function uncachedComposePointAt(x: number, z: number) {
  const base = naturalSurfaceBaseAt(x, z),
    modifierQuery = surfaceModifiersAt(x, z, base);
  return {
    base,
    modifiers: modifierQuery.modifiers,
    candidateCount: modifierQuery.candidateCount,
    dryBridgeLandingOwner: modifierQuery.dryBridgeLandingOwner,
    final: composeFinalSurface(base, modifierQuery.modifiers),
  };
}
function composePointAt(x: number, z: number) {
  const key = surfaceCacheKey(x, z),
    cached = composedPointCache.get(key);
  if (cached) {
    composedPointCacheHits++;
    return cached;
  }
  const composed = uncachedComposePointAt(x, z);
  if (composedPointCache.size >= COMPOSED_POINT_CACHE_LIMIT)
    composedPointCache.delete(composedPointCache.keys().next().value!);
  composedPointCache.set(key, composed);
  return composed;
}

const FINAL_SURFACE_CACHE_LIMIT = 4096;
const finalSurfaceCache = new Map<string, FinalSurface>();
let finalSurfaceQueries = 0,
  finalSurfaceCacheHits = 0,
  finalSurfaceCacheMisses = 0,
  finalSurfaceModifierCandidates = 0,
  finalSurfaceWorstCandidates = 0;

function surfaceCacheKey(x: number, z: number) {
  return `${GENERATOR_VERSION}/${x}/${z}`;
}

/** A gradient reads only composed heights, not the four neighbours' legal
 * walkability/cliff/material verdicts. The central full finalSurfaceAt remains
 * authoritative. Never put a partial neighbour into the full-point cache. */
function slopeNeighbourGroundHeightAt(x: number, z: number) {
  const full = composedPointCache.get(surfaceCacheKey(x, z));
  if (full) return full.final.groundHeight;
  const base = naturalSurfaceBaseAt(x, z, true);
  // Natural water owns groundHeight even when an adjacent road has a deck.
  // A metre-grade neighbour cannot use a bridge's independent deck channel;
  // skip the road/site modifier query entirely for that immutable wet ground.
  if (base.water.kind !== "none") return base.groundHeight;
  const modifiers = surfaceModifiersAt(x, z, base).modifiers;
  // The gradient reads only ground height. With zero or one modifier, the
  // canonical composer has no sorting, duplicate check or cross-owner order:
  // reproduce its exact one-owner lerp without allocating a full FinalSurface.
  // Multi-owner surfaces retain the original full composer and conflict checks.
  if (modifiers.length > 1) return composeFinalSurface(base, modifiers).groundHeight;
  const modifier = modifiers[0];
  if (!modifier || modifier.targetGroundHeight === undefined)
    return base.groundHeight;
  const weight = clamp01(modifier.weight ?? 1);
  return weight <= 0 ? base.groundHeight
    : base.groundHeight + (modifier.targetGroundHeight - base.groundHeight) * weight;
}

/** Actual one-metre road-local grade, not a 30-metre hillside stencil. */
export function finalSurfaceLocalSlopeAt(x: number, z: number) {
  const latitudeScale = Math.max(.1, Math.abs(Math.cos(sourceToLonLat(x, z).lat))),
    dx = 1 / (CANONICAL_METRES_PER_SOURCE_UNIT * latitudeScale),
    dz = 1 / CANONICAL_METRES_PER_SOURCE_UNIT,
    sx = slopeNeighbourGroundHeightAt(x + dx, z) - slopeNeighbourGroundHeightAt(x - dx, z),
    sz = slopeNeighbourGroundHeightAt(x, z + dz) - slopeNeighbourGroundHeightAt(x, z - dz);
  return Math.hypot(sx, sz) / 2;
}

/** One player-relevant final surface for render, collision, vegetation and routing. */
export function finalSurfaceAt(x: number, z: number): FinalSurface {
  finalSurfaceQueries++;
  const key = surfaceCacheKey(x, z),
    cached = finalSurfaceCache.get(key);
  if (cached) {
    finalSurfaceCacheHits++;
    return cached;
  }
  finalSurfaceCacheMisses++;
  const point = composePointAt(x, z);
  finalSurfaceModifierCandidates += point.candidateCount;
  finalSurfaceWorstCandidates = Math.max(finalSurfaceWorstCandidates, point.candidateCount);

  // Four authoritative slope-height probes cannot affect a blocked point or
  // a deck traversal: only an unbridged, walkable dry surface uses slope for
  // its movement grade and traversal class. Keep all original probes there.
  const needsSlope = point.final.water.kind === "none" &&
    point.final.walkable && point.final.deckHeight === null,
    slope = needsSlope ? finalSurfaceLocalSlopeAt(x, z) : 0,
    walkable =
      point.final.water.kind === "none"
        ? point.final.walkable && (point.final.deckHeight!==null || slope < .68)
        : point.final.deckHeight !== null && point.final.walkable;
  const result: FinalSurface = {
    ...point.final,
    walkable,
    traversal: !walkable?"blocked":(point.final.traversal==="open"&&slope>.15)||(point.final.traversal==="road"&&slope>.08)?"difficult":point.final.traversal,
  };
  finalSurfaceCache.set(key, result);
  if (finalSurfaceCache.size > FINAL_SURFACE_CACHE_LIMIT)
    finalSurfaceCache.delete(finalSurfaceCache.keys().next().value!);
  return result;
}

/** Only FPS can ask the loaded native floor to resolve disagreement on this
 * narrow, dry part of the same owned bridge road. An explicit pre-grade
 * traversal blocker, another owner, or water cannot get a certificate. */
export function inspectionDryBridgeLandingHeightAt(x: number, z: number): number | undefined {
  const {final: f, dryBridgeLandingOwner: owner}=composePointAt(x,z);
  if(owner && f.walkable && f.water.kind==="none" && f.deckHeight===null &&
    f.groundMaterial==="Road" && f.groundMaterialOwnerId===owner && f.reservedUse===owner)
    return f.groundHeight;
}

/** Render-only channels use the same composed SEED surface, without four
 * metre-grade probes that cannot affect ground height, material or water.
 * Never use this query for collision, picking, routing or Simulation.
 * Full finalSurfaceAt remains authoritative; do not cache partial verdicts. */
type SurfaceRenderChannels = Pick<FinalSurface,
  "groundHeight" | "groundMaterial" | "water" | "vegetationDensityScale"> & {
  /** Natural terrain pigment can continue through broad building reservations. */
  forestPigmentDensityScale?: number;
};

export function finalSurfaceRenderChannelsAt(x: number, z: number): SurfaceRenderChannels {
  const cached = finalSurfaceCache.get(surfaceCacheKey(x, z));
  const point = cached ? undefined : composePointAt(x, z);
  const final = cached ?? point!.final;
  if (final.water.kind !== "none" || final.deckHeight !== null || final.vegetationDensityScale > 0 ||
      !final.contributingModifierIds.some(id => id.endsWith("/PAD"))) return final;

  const composed = point ?? composePointAt(x, z);
  // The broad city/village reserve legitimately keeps tree meshes out of
  // streets and plots, but is not a painted surface boundary. Other modifier
  // owners (roads, bridges and real critical-site pads) keep their exclusions.
  const isSettlementReserve = (modifier: SurfaceModifier) =>
    modifier.id.endsWith("/PAD") && (modifier.priority === WORLD_BUILDING_PRIORITIES.city ||
      modifier.priority === WORLD_BUILDING_PRIORITIES.village);
  if (!composed.modifiers.some(isSettlementReserve)) return final;

  let forestPigmentDensityScale = clamp01(composed.base.vegetationDensityScale);
  for (const modifier of composed.modifiers) {
    if (!isSettlementReserve(modifier) && modifier.vegetationDensityScale !== undefined &&
        clamp01(modifier.weight ?? 1) > 0) {
      forestPigmentDensityScale = Math.min(forestPigmentDensityScale, clamp01(modifier.vegetationDensityScale));
    }
  }
  return forestPigmentDensityScale === final.vegetationDensityScale
    ? final
    : { ...final, forestPigmentDensityScale };
}

/** Material-only canonical query for bounded presentation-boundary refinement.
 * Unlike finalSurfaceAt this avoids five slope probes for each edge search. */
export function finalSurfaceGroundMaterialAt(x: number, z: number) {
  return composePointAt(x, z).final.groundMaterial;
}

/** Inspector/debug view of the exact before/modifier/final data for one coordinate. */
export function finalSurfaceDebugAt(x: number, z: number) {
  const point = composePointAt(x, z);
  return {
    base: point.base,
    modifiers: [...point.modifiers].sort(compareSurfaceModifiers),
    final: finalSurfaceAt(x, z),
    candidateCount: point.candidateCount,
  };
}

export function finalSurfaceTelemetry() {
  return {
    queries: finalSurfaceQueries,
    cacheHits: finalSurfaceCacheHits,
    cacheMisses: finalSurfaceCacheMisses,
    cacheSize: finalSurfaceCache.size,
    cacheLimit: FINAL_SURFACE_CACHE_LIMIT,
    composedCacheSize: composedPointCache.size,
    composedCacheLimit: COMPOSED_POINT_CACHE_LIMIT,
    composedCacheHits: composedPointCacheHits,
    // Full composed points include immutable ground, modifiers and water;
    // charge them to the shared worker CPU budget, not just the route cache.
    composedCacheBytesEstimated: composedPointCache.size * 1024,
    roadProfileBytesEstimated: roadProfileHeights.size*1024,
    roadTangentSegmentBytesEstimated,
    roadProfileCacheSize: roadProfileHeights.size,
    roadProfileCacheLimit: 2048,
    roadIndexBuckets: surfaceRoadBuckets.size,
    roadIndexReferences: surfaceRoadReferences,
    roadIndexBytesEstimated: surfaceRoadIndexBytesEstimated,
    featureRegistryBytesEstimated: siteRegistryBytesEstimated + transportResourceBytesEstimated() + wildernessTerrainCacheState().estimatedBytes,
    modifierCandidatesExamined: finalSurfaceModifierCandidates,
    worstModifierCandidates: finalSurfaceWorstCandidates,
  };
}

export function resetFinalSurfaceTelemetry() {
  finalSurfaceQueries = 0;
  finalSurfaceCacheHits = 0;
  finalSurfaceCacheMisses = 0;
  composedPointCacheHits = 0;
  finalSurfaceModifierCandidates = 0;
  finalSurfaceWorstCandidates = 0;
}

/** Ground mesh height. Explicit bridge decks are exposed by finalSurfaceAt/cellAt. */
export function heightAt(x: number, z: number): number {
  return finalSurfaceAt(x, z).groundHeight;
}
export function biomeAt(x: number, z: number): string {
  return finalSurfaceAt(x, z).material;
}

/**
 * Transitional equirectangular render patches are addressed by a canonical
 * cube-sphere anchor. The address is stable across wrap direction and visit
 * order; the patch rectangle remains disposable presentation data.
 */
function canonicalPatchKey(
  level: number,
  minX: number,
  minZ: number,
  size: number,
): string {
  const centre = sourceToLonLat(
      wrapSourceX(minX + size / 2),
      Math.max(
        -SOURCE_PRESENTATION_POLE_DISTANCE,
        Math.min(SOURCE_PRESENTATION_POLE_DISTANCE, minZ + size / 2),
      ),
    ),
    canonicalLevel = Math.min(24, level + 4);
  return `${canonicalCellId(
    centre.lon,
    centre.lat,
    canonicalLevel,
    WORLD_SEED,
    GENERATOR_VERSION,
  )}/PATCH`;
}

export function tileAt(level: number, x: number, z: number): Tile {
  const count = 2 ** level;
  if (
    !Number.isInteger(level) ||
    level < 0 ||
    level > MAX_LEVEL ||
    !Number.isInteger(x) ||
    !Number.isInteger(z) ||
    x < 0 ||
    z < 0 ||
    x >= count ||
    z >= count
  )
    throw new RangeError("Tile outside world hierarchy");
  const size = WORLD_SIZE / count,
    minX = WORLD_MIN + x * size,
    minZ = WORLD_MIN + z * size;
  return {
    level,
    x,
    z,
    key: canonicalPatchKey(level, minX, minZ, size),
    size,
    minX,
    minZ,
  };
}
export function tileForPosition(x: number, z: number, level = MAX_LEVEL): Tile {
  if (x < WORLD_MIN || x >= -WORLD_MIN || z < WORLD_MIN || z >= -WORLD_MIN)
    throw new RangeError("Position outside generated realm");
  const size = WORLD_SIZE / 2 ** level;
  return tileAt(
    level,
    Math.floor((x - WORLD_MIN) / size),
    Math.floor((z - WORLD_MIN) / size),
  );
}
export function cellAt(x: number, z: number): Cell {
  const tile = tileForPosition(x, z),
    cx = Math.floor(x / CELL_SIZE),
    cz = Math.floor(z / CELL_SIZE),
    px = cx * CELL_SIZE + 1,
    pz = cz * CELL_SIZE + 1,
    surface = finalSurfaceAt(px, pz);
  return {
    code: cellSeed(cx, cz).code,
    x: cx,
    z: cz,
    elevation: surface.surfaceHeight,
    biome: surface.material,
    walkable: surface.walkable,
    tile: `${tile.level}/${tile.x}/${tile.z}`,
  };
}
/** Features are owned by their anchor tile; tile order/zoom never changes them. */
export function featuresFor(tile: Tile): Feature[] {
  const features: Feature[] = [];
  const plotAt=(kind:Feature["kind"],x:number,z:number)=>{
    const surface=finalSurfaceAt(x,z);
    if(surface.groundHeight<.2||surface.water.kind!=='none')return null;
    if(kind==='house'||kind==='keep'||kind==='well'||kind==='field'){
      const radius=kind==='keep'?15:kind==='field'?13:kind==='house'?7:2;
      if(!surface.walkable||naturalSurfaceAt(x,z).freshwaterDistanceSource<=Math.SQRT2*radius+3.7||surfaceRoadAt(x,z,radius+5).distance<=radius+5)return null;
      for(const [dx,dz]of [[-radius,-radius],[-radius,radius],[radius,radius],[radius,-radius],[0,-radius],[0,radius],[-radius,0],[radius,0]]){
        const corner=finalSurfaceAt(x+dx,z+dz);
        if(corner.water.kind!=='none'||!corner.walkable||Math.abs(corner.groundHeight-surface.groundHeight)>(kind==='field'?.1:.25))return null;
      }
    }
    return surface;
  };
  const add = (
    kind: Feature["kind"],
    x: number,
    z: number,
    variant: number,
    id: string,
  ) => {
    if (
      x < tile.minX ||
      x >= tile.minX + tile.size ||
      z < tile.minZ ||
      z >= tile.minZ + tile.size
    )
      return;
    const surface=plotAt(kind,x,z);
    if(!surface)return;
    if ((kind === "tree" || kind === "rock") && surface.vegetationDensityScale <= 0 && !id.startsWith("site/")) return;
    features.push({
      kind,
      x,
      z,
      y: surface.groundHeight,
      variant,
      code: `${WORLD_SEED}/${GENERATOR_VERSION}/F/${id}`,
    });
  };
  for (const s of places) {
    const extent = s.kind === "city" ? 440 : 80;
    if (
      s.x < tile.minX - extent ||
      s.x > tile.minX + tile.size + extent ||
      s.z < tile.minZ - extent ||
      s.z > tile.minZ + tile.size + extent
    )
      continue;
    const sx = Math.floor(s.x / 2),
      sz = Math.floor(s.z / 2),
      id = s.id;
    add(
      "keep",
      s.x - 30,
      s.z - 28,
      coordinateValue(sx, sz, 11),
      `${id}/${s.kind}/keep`,
    );
    // Select the well's legal canonical plot before applying anchor ownership.
    // An off-tile first candidate must never make another tile invent a second well.
    const wellOffsets=[[12,0],[0,12],[-12,0],[0,-12],[18,18],[-18,18],[-18,-18],[18,-18]],start=coordinateValue(sx,sz,12)%wellOffsets.length;
    for(let i=0;i<wellOffsets.length;i++){const [dx,dz]=wellOffsets[(start+i)%wellOffsets.length],x=s.x+dx,z=s.z+dz;if(plotAt('well',x,z)){add('well',x,z,0,`${id}/${s.kind}/well`);break;}}
    for (let i = 0; i < 18; i++) {
      const v = coordinateValue(sx, sz, 20 + i);
      const side = i % 2 === 0 ? -1 : 1;
      const x = s.x + (i < 10 ? side * (15 + (v % 6)) : (i - 14) * 13);
      const z =
        s.z + (i < 10 ? (Math.floor(i / 2) - 2) * 14 : side * (42 + (v % 5)));
      if (Math.hypot(x - (s.x - 30), z - (s.z - 28)) > 19)
        add("house", x, z, v, `${id}/${s.kind}/house/${i}`);
    }
    for (let i = 0; i < 4; i++)
      add(
        "field",
        s.x + (i % 2 === 0 ? -1 : 1) * (s.kind === "city" ? 350 : 65),
        s.z + 16 + Math.floor(i / 2) * 24,
        i,
        `${id}/${s.kind}/field/${i}`,
      );
    if (s.kind === "city")
      for (let i = 0; i < 400; i++) {
        const gx = ((i % 20) - 9.5) * 29,
          gz = (Math.floor(i / 20) - 9.5) * 29;
        if (Math.abs(gx) > 40 || Math.abs(gz) > 55)
          add(
            "house",
            s.x + gx,
            s.z + gz,
            coordinateValue(sx, sz, 80 + i),
            `${id}/urban-house/${i}`,
          );
      }
  }
  const siteRadius = Math.hypot(tile.size, tile.size) / 2 + 32,
    localSites = nearbyCriticalSites(
      tile.minX + tile.size / 2,
      tile.minZ + tile.size / 2,
      siteRadius,
      24,
    );
  for (const site of localSites) {
    const offsets = site.kind === "ruin"
      ? [[-9, -7], [-9, 0], [-9, 7], [0, 7], [9, 7], [9, 0], [3, -5]]
      : [[0, -10], [8, -5], [8, 5], [0, 10], [-8, 5], [-8, -5], [0, 0]];
    for (let index = 0; index < offsets.length; index++) {
      const [dx, dz] = offsets[index];
      add(
        "rock",
        site.x + dx,
        site.z + dz,
        site.variant + index * 131,
        `site/${site.code}/${site.kind}/stone/${index}`,
      );
    }
  }

  if (tile.size <= 256) {
    for (
      let gz = Math.floor(tile.minZ / 10) - 1;
      gz < (tile.minZ + tile.size) / 10 + 1;
      gz++
    ) {
      for (
        let gx = Math.floor(tile.minX / 10) - 1;
        gx < (tile.minX + tile.size) / 10 + 1;
        gx++
      ) {
        const v = coordinateValue(gx, gz, 30);
        const x = gx * 10 + (v % 7) - 3,
          z = gz * 10 + ((v >>> 5) % 7) - 3;
        const biome = biomeAt(x, z);
        if (biome === "Woodland" && v % 4 !== 0)
          add("tree", x, z, v, `tree/${gx}/${gz}`);
        else if (
          !["Settlement", "Ocean", "Lake", "River", "Road", "Bridge"].includes(biome) &&
          v % 31 === 0
        )
          add("rock", x, z, v, `rock/${gx}/${gz}`);
      }
    }
  }
  return features;
}
export type View = {
  x: number;
  z: number;
  halfHeight: number;
  aspect: number;
  yaw: number;
  pixels: number;
  /** Optional explicit, presentation-only low-angle terrain inspection. */
  elevationAngle?: number;
  /** Source units of extra selection toward the camera (tall ground in front of the focus). */
  cameraSideReach?: number;
};
/** Viewport bounds of the tilted orthographic camera, enlarged by one tile for prefetch. */
/** Local presentation angle is a player-view state, not a function of zoom.
 * Keep the already-established 60° 3/4 camera while magnification changes;
 * worldBounds and the real renderer both use this value, so visible geometry
 * remains covered throughout wheel, pinch and scale-button zoom.
 * A separate explicit inspection action may use another angle.
 */
export const LOCAL_CAMERA_ELEVATION = Math.PI / 3;
export function cameraElevationForHalfHeight(_halfHeight: number) {
  return LOCAL_CAMERA_ELEVATION;
}
export function viewBounds(view: View) {
  const hw = view.halfHeight * view.aspect,
    hz = view.halfHeight / Math.sin(view.elevationAngle ?? cameraElevationForHalfHeight(view.halfHeight));
  const c = Math.abs(Math.cos(view.yaw)),
    s = Math.abs(Math.sin(view.yaw));
  const margin = Math.max(4, Math.min(48, view.halfHeight * 0.35));
  return { rx: hw * c + hz * s + margin, rz: hw * s + hz * c + margin };
}

function wrappedTileDistanceX(x: number, focusX: number): number {
  return Math.abs(wrapSourceX(x - focusX));
}

/** Exact-pole tangent coverage is a radial presentation ring, not world authority. */
const POLE_ACTIVE_PATCH_LIMIT = 16;

/**
 * Wrap-aware local patch selection. Near a pole, longitude convergence expands
 * the source-domain search so the tangent view receives a complete ring of
 * canonical coverage instead of a narrow equirectangular wedge.
 */
const CAMERA_SIDE_MAX_REACH = 24;
const CAMERA_SIDE_MAX_HALF_HEIGHT = 64;
const CAMERA_SIDE_SAMPLES = 12;
/**
 * Extra camera-side source reach needed because ground standing above the focus
 * height stays on screen farther toward the camera in the tilted ortho view:
 * visible iff t*sin(a) - dh*cos(a) <= halfHeight. Bounded (<= 12 samples).
 */
export function cameraSideReliefReach(
  view: View,
  heightAt: (x: number, z: number) => number,
  focusHeightM: number,
): number {
  if (!(view.halfHeight <= CAMERA_SIDE_MAX_HALF_HEIGHT)) return 0;
  const focus = sourceToLonLat(view.x, view.z);
  if (Math.abs(Math.abs(focus.lat) - Math.PI / 2) <= 1e-12) return 0;
  const angle = view.elevationAngle ?? cameraElevationForHalfHeight(view.halfHeight),
    sinA = Math.sin(angle),
    cosA = Math.cos(angle),
    hz = view.halfHeight / sinA,
    longitudeScale = Math.max(0.02, Math.abs(Math.cos(focus.lat))),
    sx = Math.sin(view.yaw) / longitudeScale,
    cz = Math.cos(view.yaw),
    step = CAMERA_SIDE_MAX_REACH / CAMERA_SIDE_SAMPLES;
  let reach = 0;
  for (let i = 1; i <= CAMERA_SIDE_SAMPLES; i++) {
    const t = hz + i * step,
      dh = (heightAt(view.x + sx * t, view.z + cz * t) - focusHeightM) / CANONICAL_METRES_PER_SOURCE_UNIT;
    if (t * sinA - dh * cosA <= view.halfHeight) reach = Math.max(reach, i * step);
  }
  return reach > 0 ? Math.min(CAMERA_SIDE_MAX_REACH, reach + step) : 0;
}

export function selectTiles(
  view: View,
  threshold = 190,
  activeLimit = streamingBudgetForViewport(
    view.pixels * view.aspect,
    view.pixels,
  ).activePatches,
): Tile[] {
  const bounds = viewBounds(view),
    focus = sourceToLonLat(view.x, view.z),
    atPole = Math.abs(Math.abs(focus.lat) - Math.PI / 2) <= 1e-12,
    selectionLimit = atPole
      ? Math.min(activeLimit, POLE_ACTIVE_PATCH_LIMIT)
      : activeLimit,
    streamX = atPole ? 0 : view.x,
    longitudeScale = Math.max(0.02, Math.abs(Math.cos(focus.lat))),
    reach = atPole ? 0 : Math.max(0, view.cameraSideReach ?? 0),
    reachX = (Math.sin(view.yaw) * reach) / 2 / longitudeScale,
    reachZ = (Math.cos(view.yaw) * reach) / 2,
    rx = atPole
      ? WORLD_SIZE / 2
      : Math.min(WORLD_SIZE / 2, bounds.rx / longitudeScale + Math.abs(reachX)),
    rz = bounds.rz + Math.abs(reachZ),
    boxX = streamX + reachX,
    boxZ = view.z + reachZ,
    selected = new Map<string, Tile>(),
    centres = [boxX];

  if (boxX - rx < WORLD_MIN) centres.push(boxX + WORLD_SIZE);
  if (boxX + rx > -WORLD_MIN) centres.push(boxX - WORLD_SIZE);

  const visit = (t: Tile, centreX: number) => {
    const maxZ = t.minZ + t.size;
    // The S001 source plane extends past the canonical poles. Never stream
    // those invalid bands. Subdivide coarse crossing patches until the exact
    // level-2 pole boundaries can be selected without folded duplicates.
    if (
      t.minZ >= SOURCE_PRESENTATION_POLE_DISTANCE ||
      maxZ <= -SOURCE_PRESENTATION_POLE_DISTANCE
    )
      return;
    const crossesPole =
      t.minZ < -SOURCE_PRESENTATION_POLE_DISTANCE ||
      maxZ > SOURCE_PRESENTATION_POLE_DISTANCE;
    if (
      t.minX > centreX + rx ||
      t.minX + t.size < centreX - rx ||
      t.minZ > boxZ + rz ||
      maxZ < boxZ - rz
    )
      return;
    const projectedPixels = (t.size * view.pixels) / (view.halfHeight * 2);
    if (
      t.level < MAX_LEVEL &&
      (crossesPole || projectedPixels > threshold)
    ) {
      for (let dz = 0; dz < 2; dz++)
        for (let dx = 0; dx < 2; dx++)
          visit(tileAt(t.level + 1, t.x * 2 + dx, t.z * 2 + dz), centreX);
    } else selected.set(t.key, t);
  };

  for (const centreX of centres) visit(tileAt(0, 0, 0), centreX);
  if (selected.size > selectionLimit)
    return selectTiles(view, threshold * 1.25, selectionLimit);

  return [...selected.values()].sort(
    (a, b) =>
      Math.hypot(
        wrappedTileDistanceX(a.minX + a.size / 2, streamX),
        a.minZ + a.size / 2 - view.z,
      ) -
      Math.hypot(
        wrappedTileDistanceX(b.minX + b.size / 2, streamX),
        b.minZ + b.size / 2 - view.z,
      ),
  );
}
