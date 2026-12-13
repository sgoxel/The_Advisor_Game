import type { TerrainClass } from "./climate.ts";
import { localDayIndex, localSecondOfDay } from "./clock.ts";
import { canonicalCell, enuToPosition, type CanonicalPosition, type Enu } from "./planet.ts";

type Box = Readonly<{ min: Readonly<Enu>; max: Readonly<Enu> }>;
type Rock = Box & Readonly<{ ledgeId?: string }>;
export type EagleCliff = Readonly<{
  id: string;
  /** The datum for the eyrie foot contact, and origin of the snapshot's ENU metres. */
  contact: Readonly<CanonicalPosition>;
  terrain: TerrainClass;
  insideSettlement: boolean;
  ledgeId: string;
  /** Existing open face azimuth, radians clockwise from north. */
  openBearing: number;
}>;
export type EagleAirspace = Readonly<{
  cliffId: string;
  origin: Readonly<CanonicalPosition>;
  /** Fully emitted terrain/obstacle coverage, including neighbours' overhangs. */
  coverage: Box;
  obstacles: readonly Rock[];
}>;
export type HighlandEagle = Readonly<{
  code: string;
  eyrie: EagleCliff;
  route: readonly Readonly<Enu>[];
  routeDistances: readonly number[];
}>;
const axes = ["east", "north", "up"] as const;
const land = new Set<TerrainClass>(["highland", "cliff", "snowy-mountain", "conifer-forest"]);
/** 2.24 m full span (NPS golden eagle profile) plus 13 cm each side.
 * https://www.nps.gov/brca/learn/nature/golden-eagle.htm
 * Clearance is independent of LOD. */
export const EAGLE_HORIZONTAL_CLEARANCE_M = 1.25;
export const EAGLE_UPPER_CLEARANCE_M = .8;
const envelope: Readonly<Enu> = { east: EAGLE_HORIZONTAL_CLEARANCE_M, north: EAGLE_HORIZONTAL_CLEARANCE_M, up: EAGLE_UPPER_CLEARANCE_M };
export const EAGLE_FLIGHT_SECONDS = 48;
const soarSeconds = EAGLE_FLIGHT_SECONDS, period = 150;
const launchSeconds = 6, approachSeconds = 8, approachStart = soarSeconds - approachSeconds;
const datum: Readonly<Enu> = Object.freeze({ east: 0, north: 0, up: 0 });
const validBox = (b: Box) => axes.every(k => Number.isFinite(b.min[k]) && Number.isFinite(b.max[k]) && b.min[k] <= b.max[k]);
const equalOrigin = (a: CanonicalPosition, b: CanonicalPosition) =>
  a.lon === b.lon && a.lat === b.lat && a.elevation === b.elevation;

function sweeps(from: Readonly<Enu>, to: Readonly<Enu>, box: Box) {
  let lo = 0, hi = 1;
  for (const axis of axes) {
    // Air datum is the feet: footprint expands laterally, while the pose is above the datum.
    const min = box.min[axis] - envelope[axis], max = box.max[axis] + (axis === "up" ? 0 : envelope[axis]);
    const a = from[axis], delta = to[axis] - a;
    if (delta === 0) {
      if (a < min || a > max) return false;
      continue;
    }
    const k = (min - a) / delta, l = (max - a) / delta;
    lo = Math.max(lo, Math.min(k, l)); hi = Math.min(hi, Math.max(k, l));
    if (lo > hi) return false;
  }
  return true;
}

export function eagleRidgeLoop(bearing: number): readonly Readonly<Enu>[] {
  const c = Math.cos(bearing), s = Math.sin(bearing);
  const rotate = (x: number, z: number, up: number) => Object.freeze({ east: x * c + z * s, north: z * c - x * s, up });
  // First and final short sections are the only contacts. The 24-point loop
  // uses one authored corridor outside the cliff, not repeated heading searches.
  return Object.freeze([datum, rotate(0, 12, 8),
    ...Array.from({ length: 25 }, (_, i) => {
      const theta = i * Math.PI * 2 / 24;
      return rotate(24 * (1 - Math.cos(theta)), 40 + 28 * Math.sin(theta), 24 + 2 * Math.sin(theta));
    }), rotate(8, 12, 8), datum]);
}

/** Solitary eagle on a supplied SEED cliff. No camera-dependent spawn or
 * guessed empty air; a recognized landing top and full route are mandatory. */
export function resolveHighlandEagle(cliff: EagleCliff, air: EagleAirspace | null,
  seed: string, generation: string): HighlandEagle | null {
  if (!air || !seed || !generation || !cliff.id || !cliff.ledgeId || cliff.insideSettlement || !land.has(cliff.terrain)
    || air.cliffId !== cliff.id || !equalOrigin(cliff.contact, air.origin)
    || ![cliff.contact.lon, cliff.contact.lat, cliff.contact.elevation, cliff.openBearing].every(Number.isFinite)
    || Math.abs(cliff.contact.lon) > Math.PI || Math.abs(cliff.contact.lat) >= Math.PI / 2
    || !validBox(air.coverage) || air.obstacles.length > 16_384 || !air.obstacles.every(validBox)) return null;
  const supports = air.obstacles.filter(b => b.ledgeId === cliff.ledgeId);
  if (supports.length !== 1 || !supports.every(b => b.max.up === 0 && b.min.east <= -.2 && b.max.east >= .2
    && b.min.north <= -.2 && b.max.north >= .2)) return null;
  const ledge = supports[0], route = eagleRidgeLoop(cliff.openBearing);
  if (!route.every(q => axes.every(k => q[k] - (k === "up" ? 0 : envelope[k]) >= air.coverage.min[k]
    && q[k] + envelope[k] <= air.coverage.max[k]))) return null;
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1], b = route[i];
    for (const rock of air.obstacles) {
      // Only the exact recognized flat top may touch the y=0 foot datum at
      // departure/arrival. Every intermediate point has strictly positive y.
      if (rock === ledge && (i === 1 || i === route.length - 1)) continue;
      if (sweeps(a, b, rock)) return null;
    }
  }
  return highlandEagleFromVerifiedRoute(cliff, route, seed, generation);
}

/** Construct identity/path only after caller's independent SEED certificate.
 * The prototype checks artificial airspace above. The fixed native atlas
 * admission uses the worker triangle certificate instead. */
export function highlandEagleFromVerifiedRoute(cliff:EagleCliff, route:readonly Readonly<Enu>[],
  seed:string,generation:string):HighlandEagle {
  const routeDistances = [0];
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1], b = route[i];
    routeDistances.push(routeDistances[i - 1] + Math.hypot(b.east - a.east, b.north - a.north, b.up - a.up));
  }
  const cell = canonicalCell(cliff.contact.lon, cliff.contact.lat, 12, seed, generation);
  return Object.freeze({ code: `${cell.id}/WILD/EAGLE/${encodeURIComponent(cliff.id)}/0`,
    eyrie: Object.freeze({ ...cliff, contact: Object.freeze({ ...cliff.contact }) }), route, routeDistances: Object.freeze(routeDistances) });
}

function digest(key: string) {
  let n = 2166136261;
  for (let i = 0; i < key.length; i++) n = Math.imul(n ^ key.charCodeAt(i), 16777619);
  return n >>> 0;
}

export function eagleSoaringStart(eagle: HighlandEagle, day: number) {
  return 8 * 3600 + digest(`${eagle.code}/SOAR/${day}`) % period;
}

/** Omit the entire final loop if it cannot return before twilight. */
export function eagleFlightPhase(second: number, start: number): number | null {
  const elapsed = second - start, phase = elapsed % period;
  return elapsed >= 0 && second - phase + soarSeconds <= 17 * 3600 && phase < soarSeconds ? phase : null;
}

/** Existing scheduled phase, independent of speed, camera and rendering. */
export function eagleNativePhaseAt(eagle: HighlandEagle, tick: number) {
  if (!Number.isSafeInteger(tick) || tick < 0) throw new RangeError("Expected a non-negative Fantasy tick");
  const lon = eagle.eyrie.contact.lon;
  return eagleFlightPhase(localSecondOfDay(tick, lon), eagleSoaringStart(eagle, localDayIndex(tick, lon)));
}

/** Native phase and inverse on the same certified 3D polyline. */
export function eagleDistanceAtPhase(eagle: HighlandEagle, time: number): number {
  const d = eagle.routeDistances, last = d.length - 1;
  if (time < launchSeconds) return d[1] * (time / launchSeconds) ** 2;
  if (time >= approachStart) return d[last - 1] + (d[last] - d[last - 1])
    * (1 - ((soarSeconds - time) / approachSeconds) ** 2);
  return d[1] + (d[last - 1] - d[1]) * (time - launchSeconds) / (approachStart - launchSeconds);
}

export function eaglePhaseAtDistance(eagle: HighlandEagle, distance: number): number {
  const d = eagle.routeDistances, last = d.length - 1;
  if (distance < d[1]) return launchSeconds * Math.sqrt(distance / d[1]);
  if (distance >= d[last - 1]) return soarSeconds - approachSeconds
    * Math.sqrt((d[last] - distance) / (d[last] - d[last - 1]));
  return launchSeconds + (approachStart - launchSeconds) * (distance - d[1]) / (d[last - 1] - d[1]);
}

export function highlandEagleOnSegment(eagle: HighlandEagle, i: number, t: number, airborne: boolean) {
  const { route } = eagle, origin = eagle.eyrie.contact;
  const a = route[i], b = route[i + 1];
  const q = { east: a.east + (b.east - a.east) * t, north: a.north + (b.north - a.north) * t, up: a.up + (b.up - a.up) * t };
  const action: "perch" | "takeoff" | "land" | "soar" = !airborne ? "perch" : i === 0 ? "takeoff"
    : i === route.length - 2 ? "land" : "soar";
  return { code: eagle.code, action, position: action === "perch" ? origin : enuToPosition(q, origin),
    bearing: Math.atan2(b.east - a.east, b.north - a.north), ledgeId: airborne ? null : eagle.eyrie.ledgeId };
}

/** Pin an authoritative Fantasy tick and get the same facts at every camera
 * distance and after time away. No flight state is advanced by querying. */
export function highlandEagleAt(eagle: HighlandEagle, tick: number) {
  const phase = eagleNativePhaseAt(eagle, tick);
  const { route, routeDistances: distances } = eagle, last = route.length - 1;
  const time = phase ?? 0;
  let i: number, t: number;
  if (time < launchSeconds) {
    i = 0;
    t = (time / launchSeconds) ** 2;
  } else if (time >= approachStart) {
    i = last - 1;
    t = 1 - ((soarSeconds - time) / approachSeconds) ** 2;
  } else {
    // Traverse the certified straight segments by distance, not by knot
    // count. Retime only: do not spline outside the swept corridor.
    const d = distances[1] + (distances[last - 1] - distances[1])
      * (time - launchSeconds) / (approachStart - launchSeconds);
    let lo = 1, hi = last - 1;
    while (hi - lo > 1) {
      const mid = (hi + lo) >>> 1;
      if (distances[mid] <= d) lo = mid;
      else hi = mid;
    }
    i = lo;
    t = (d - distances[i]) / (distances[i + 1] - distances[i]);
  }
  return highlandEagleOnSegment(eagle, i, t, phase !== null);
}
