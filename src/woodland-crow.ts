import { localDayIndex, localSecondOfDay } from "./clock.ts";
import { canonicalCell, enuToPosition, positionToEnu, type CanonicalPosition, type Enu } from "./planet.ts";

const MAX_PERCHES = 8;
const MAX_EDGE_DISTANCE_M = 44;
const MIN_LEG_M = 12, MAX_LEG_M = 36;
const SEGMENTS = 24, FLIGHT_SECONDS = 10, CYCLE_SECONDS = 180;
const WING_CLEARANCE_M = 0.6;

export type CrowPerch = Readonly<{
  treeCode: string;
  branchCode: string;
  contact: Readonly<CanonicalPosition>;
}>;
export type CrowEdge = Readonly<{ code: string; origin: Readonly<CanonicalPosition> }>;

export type CrowHabitat = Readonly<{
  /** The local terrain authority recognizes this fixed woodland/glade boundary. */
  isWoodlandEdge(edge: CrowEdge): boolean;
  /** Validate a real branch's upper support, approach clearance and tree identity. */
  isBranchContact(perch: CrowPerch): boolean;
  /** Certify the entire ENU swept segment, not just its endpoints. Unknown is false.
   * Only the supporting branch at the exact departure/arrival may be exempted. */
  isAirSegmentClear(edge: CrowEdge, from: Enu, to: Enu, radiusM: number,
    departure: CrowPerch | null, arrival: CrowPerch | null): boolean;
}>;

export type WoodlandCrow = Readonly<{
  code: string;
  edge: CrowEdge;
  a: CrowPerch;
  b: CrowPerch;
  path: readonly Readonly<Enu>[];
}>;
export type WoodlandCrowState = Readonly<{
  code: string;
  position: Readonly<CanonicalPosition>;
  action: "perch" | "takeoff" | "fly" | "land";
  branchCode: string | null;
  bearing: number;
}>;

function hash(s: string) {
  let n = 2166136261;
  for (let i = 0; i < s.length; i++) n = Math.imul(n ^ s.charCodeAt(i), 16777619);
  return n >>> 0;
}
const address = (p: CrowPerch) => JSON.stringify([p.treeCode, p.branchCode]);
const validPoint = (p: CanonicalPosition) =>
  [p.lon, p.lat, p.elevation].every(Number.isFinite) && Math.abs(p.lon) <= Math.PI && Math.abs(p.lat) < Math.PI / 2;

function flightPath(origin: CanonicalPosition, a: CrowPerch, b: CrowPerch) {
  const start = positionToEnu(a.contact, origin), end = positionToEnu(b.contact, origin);
  const distance = Math.hypot(end.east - start.east, end.north - start.north);
  if (distance < MIN_LEG_M || distance > MAX_LEG_M || Math.abs(start.up - end.up) > 4) return null;
  const lift = Math.min(6, 2 + 0.12 * distance);
  return Array.from({ length: SEGMENTS + 1 }, (_, i) => {
    const t = i / SEGMENTS;
    return Object.freeze({
      east: start.east + (end.east - start.east) * t,
      north: start.north + (end.north - start.north) * t,
      up: start.up + (end.up - start.up) * t + 4 * lift * t * (1 - t),
    });
  });
}

/** One territorial bird on a supplied stable SEED edge. No viewport inputs.
 * A world adapter must supply a bounded candidate list and certify the actual
 * supports and corridor before this routine can create any bird. */
export function resolveWoodlandCrow(edge: CrowEdge, perches: readonly CrowPerch[],
  seed: string, generation: string, habitat: CrowHabitat): WoodlandCrow | null {
  if (!seed || !generation || !edge.code || !validPoint(edge.origin) ||
    perches.length < 2 || perches.length > MAX_PERCHES || habitat.isWoodlandEdge(edge) !== true) return null;
  const cell = canonicalCell(edge.origin.lon, edge.origin.lat, 12, seed, generation);
  const code = `${cell.id}/WILD/CROW/${encodeURIComponent(edge.code)}/0`;
  const seen = new Set<string>();
  const legal: { perch: CrowPerch; key: string; order: number }[] = [];
  for (const p of perches) {
    if (!p.branchCode || !p.treeCode || !validPoint(p.contact)) continue;
    const key = address(p);
    // Duplicate IDs with potentially conflicting coordinates are ambiguous.
    if (seen.has(key)) return null;
    seen.add(key);
    const q = positionToEnu(p.contact, edge.origin);
    if (Math.hypot(q.east, q.north) > MAX_EDGE_DISTANCE_M || habitat.isBranchContact(p) !== true) continue;
    legal.push({ perch: p, key, order: hash(`${code}/PERCH/${key}`) });
  }
  legal.sort((a, b) => a.order - b.order || (a.key < b.key ? -1 : 1));
  for (let i = 0; i < legal.length; i++) for (let j = i + 1; j < legal.length; j++) {
    const a = legal[i].perch, b = legal[j].perch;
    if (a.treeCode === b.treeCode) continue;
    const path = flightPath(edge.origin, a, b);
    if (!path) continue;
    // Both directions traverse precisely the same certified segments.
    if (!path.slice(1).every((p, k) => habitat.isAirSegmentClear(edge, path[k], p, WING_CLEARANCE_M,
      k === 0 ? a : null, k + 1 === SEGMENTS ? b : null) === true)) continue;
    const copy = (p: CrowPerch) => Object.freeze({ ...p, contact: Object.freeze({ ...p.contact }) });
    return Object.freeze({ code, edge: Object.freeze({ ...edge, origin: Object.freeze({ ...edge.origin }) }),
      a: copy(a), b: copy(b), path: Object.freeze(path) });
  }
  return null;
}

/** Expose the two daily commute times to controlled tests without world hooks. */
export function woodlandCrowCommute(crow: WoodlandCrow, day: number) {
  const delay = hash(`${crow.code}/${day}/DEPART`) % 47;
  return { out: 22 + delay, back: 104 + delay };
}

export function woodlandCrowAt(crow: WoodlandCrow, tick: number): WoodlandCrowState {
  if (!Number.isSafeInteger(tick) || tick < 0) throw new RangeError("Expected a non-negative Fantasy tick");
  const lon = crow.edge.origin.lon, second = localSecondOfDay(tick, lon);
  const { out, back } = woodlandCrowCommute(crow, localDayIndex(tick, lon));
  // Full cycles only: dawn, dusk and midnight all find the bird at its first roost.
  const daylight = second >= 7 * 3600 && second < 18 * 3600;
  const phase = daylight ? second % CYCLE_SECONDS : 0;
  const reverse = phase >= back, elapsed = phase - (reverse ? back : out);
  const p0 = crow.path[0], p1 = crow.path[SEGMENTS];
  const bearing = Math.atan2(p1.east - p0.east, p1.north - p0.north);
  if (elapsed < 0 || elapsed >= FLIGHT_SECONDS) {
    const perch = phase >= out + FLIGHT_SECONDS && phase < back ? crow.b : crow.a;
    return { code: crow.code, position: perch.contact, action: "perch", branchCode: perch.branchCode,
      bearing: perch === crow.a ? bearing : Math.atan2(p0.east - p1.east, p0.north - p1.north) };
  }
  const progress = elapsed / FLIGHT_SECONDS, index = (reverse ? 1 - progress : progress) * SEGMENTS;
  const i = Math.min(SEGMENTS - 1, Math.floor(index)), t = index - i;
  const a = crow.path[i], b = crow.path[i + 1];
  const position = elapsed === 0 ? (reverse ? crow.b : crow.a).contact : enuToPosition({
    east: a.east + (b.east - a.east) * t,
    north: a.north + (b.north - a.north) * t,
    up: a.up + (b.up - a.up) * t,
  }, crow.edge.origin);
  return { code: crow.code, position, branchCode: null,
    action: elapsed < 2 ? "takeoff" : elapsed >= FLIGHT_SECONDS - 2 ? "land" : "fly",
    bearing: reverse ? Math.atan2(p0.east - p1.east, p0.north - p1.north) : bearing };
}
