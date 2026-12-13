/** Advance an already-authorized route, in one local metric coordinate frame.
 * This does not discover actors, choose destinations, or change Fantasy Time.
 * Both people and animals can spend real seconds against their own speed pair. */
export type MetricRoutePoint = Readonly<{ eastM: number; northM: number }>;
export type FocusPlane = Readonly<{ x: number; y: number; offsetM: number }>;
export type FocusFootprint = Readonly<{
  /** All directions and the route share the same local east/north metre frame. */
  origin: MetricRoutePoint;
  angleRad: number;
  halfWidthM: number;
  halfDepthM: number;
  entryBufferM: number;
  exitBufferM: number;
  /** Optional convex outline, in the same local axes as width and depth. */
  planes?: readonly FocusPlane[];
}>;
export type FocusPace = Readonly<{ nearMps: number; farMps: number }>;
type SegmentPace = FocusPace | ((segment:number)=>FocusPace);
/** Monotone, inverse far travel laws in one segment's horizontal metres.
 * Supports certified paths with native acceleration without changing clipping. */
export type FarTravelLaw = Readonly<{
  secondsAt(segment:number, distanceM:number):number;
  distanceAt(segment:number, seconds:number):number;
}>;
export type MetricRouteCursor = Readonly<{
  segment: number;
  segmentDistanceM: number;
  insideFocus: boolean;
}>;
export type MetricRoute = Readonly<{
  points: readonly MetricRoutePoint[];
  segmentLengthsM: readonly number[];
  prefixM: readonly number[];
  lengthM: number;
}>;

const DISTANCE_EPSILON_M = 1e-8;
export const OBSERVED_RESIDENT_WALK_MPS = 2_000 / 3_600;

export function prepareMetricRoute(input: readonly MetricRoutePoint[]): MetricRoute {
  if (!input.length) throw new RangeError("A route must have a known starting point");
  const points: MetricRoutePoint[] = [], lengths: number[] = [], prefixM = [0];
  for (const v of input) {
    if (!Number.isFinite(v.eastM) || !Number.isFinite(v.northM)) throw new RangeError("Route point is not finite");
    const previous = points.at(-1);
    if (previous) {
      const m = Math.hypot(v.eastM - previous.eastM, v.northM - previous.northM);
      if (m === 0) continue;
      const end = prefixM[prefixM.length - 1] + m;
      if (!Number.isFinite(end)) throw new RangeError("Route length is not finite");
      lengths.push(m); prefixM.push(end);
    }
    points.push(Object.freeze({ eastM: v.eastM, northM: v.northM }));
  }
  return Object.freeze({ points: Object.freeze(points), segmentLengthsM: Object.freeze(lengths),
    prefixM: Object.freeze(prefixM), lengthM: prefixM[prefixM.length - 1] });
}

export function metricCursorAt(route: MetricRoute, distanceM: number, insideFocus = false): MetricRouteCursor {
  if (!Number.isFinite(distanceM) || distanceM < 0 || distanceM > route.lengthM + DISTANCE_EPSILON_M)
    throw new RangeError("Route cursor is outside the authorized leg");
  if (distanceM >= route.lengthM) return { segment: route.segmentLengthsM.length, segmentDistanceM: 0, insideFocus };
  let lo = 0, hi = route.segmentLengthsM.length;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (route.prefixM[mid] <= distanceM) lo = mid;
    else hi = mid;
  }
  return { segment: lo, segmentDistanceM: distanceM - route.prefixM[lo], insideFocus };
}

function validateCursor(route: MetricRoute, at: MetricRouteCursor): void {
  const n = route.segmentLengthsM.length;
  if (!Number.isInteger(at.segment) || at.segment < 0 || at.segment > n ||
      !Number.isFinite(at.segmentDistanceM) || at.segmentDistanceM < 0 ||
      (at.segment === n ? at.segmentDistanceM !== 0 : at.segmentDistanceM >= route.segmentLengthsM[at.segment]))
    throw new RangeError("Invalid cursor for the authorized leg");
}

export function metricRoutePosition(route: MetricRoute, at: MetricRouteCursor) {
  validateCursor(route, at);
  const a = route.points[at.segment], b = route.points[at.segment + 1];
  const f = b ? at.segmentDistanceM / route.segmentLengthsM[at.segment] : 0;
  return { eastM: b ? a.eastM + f * (b.eastM - a.eastM) : a.eastM,
    northM: b ? a.northM + f * (b.northM - a.northM) : a.northM,
    distanceM: route.prefixM[at.segment] + at.segmentDistanceM, arrived: !b };
}

type FocusPoint = Readonly<{ x: number; y: number }>;
type Clip = readonly [startM: number, endM: number];

function validateFootprint(r: FocusFootprint): void {
  if (![r.origin.eastM, r.origin.northM, r.angleRad, r.halfWidthM, r.halfDepthM,
      r.entryBufferM, r.exitBufferM, r.halfWidthM + r.exitBufferM, r.halfDepthM + r.exitBufferM].every(Number.isFinite) ||
      r.halfWidthM <= 0 || r.halfDepthM <= 0 || r.entryBufferM < 0 || r.exitBufferM < r.entryBufferM ||
      (r.planes && (r.planes.length < 3 || r.planes.length > 8 || r.planes.some(p =>
        !Number.isFinite(p.offsetM) || Math.abs(Math.hypot(p.x, p.y) - 1) > 1e-8))))
    throw new RangeError("Expected nested finite focus footprints");
}

function localFocusPoint(point: MetricRoutePoint, focus: FocusFootprint,
  c = Math.cos(focus.angleRad), s = Math.sin(focus.angleRad)): FocusPoint {
  const dx = point.eastM - focus.origin.eastM, dy = point.northM - focus.origin.northM;
  return { x: c * dx + s * dy, y: c * dy - s * dx };
}

/** A conservative admission halo around the entry area; the halo itself
 * never changes movement speed. Normal walking uses swept crossings below. */
export function inFocusAdmissionArea(point: MetricRoutePoint, focus: FocusFootprint, leadM: number): boolean {
  validateFootprint(focus);
  if (!Number.isFinite(leadM) || leadM < 0) throw new RangeError("Invalid focus admission lead");
  const { x, y } = localFocusPoint(point, focus), pad = focus.entryBufferM + leadM;
  return Math.abs(x) <= focus.halfWidthM + pad && Math.abs(y) <= focus.halfDepthM + pad &&
    (!focus.planes || focus.planes.every(p => p.x * x + p.y * y <= p.offsetM + pad));
}

/** Distances along one straight segment inside the rotated bounding box. */
function clipSegment(a: FocusPoint, b: FocusPoint, width: number, depth: number, length: number): Clip | undefined {
  let lo = 0, hi = 1;
  for (const [start, end, half] of [[a.x, b.x, width], [a.y, b.y, depth]]) {
    const d = end - start;
    if (Math.abs(d) < DISTANCE_EPSILON_M) {
      if (start < -half || start > half) return undefined;
    } else {
      const t1 = (-half - start) / d, t2 = (half - start) / d;
      lo = Math.max(lo, Math.min(t1, t2)); hi = Math.min(hi, Math.max(t1, t2));
      if (hi < lo) return undefined;
    }
  }
  return [lo * length, hi * length];
}

/** Sweep the same offset half-planes used for admission, not their enclosing box. */
function clipOutline(a: FocusPoint, b: FocusPoint, planes: readonly FocusPlane[], pad: number, length: number): Clip | undefined {
  let lo = 0, hi = 1;
  for (const p of planes) {
    const da = p.x * a.x + p.y * a.y - p.offsetM - pad;
    const db = p.x * b.x + p.y * b.y - p.offsetM - pad;
    if (da > 0 && db > 0) return undefined;
    if (da > 0) lo = Math.max(lo, da / (da - db));
    else if (db > 0) hi = Math.min(hi, da / (da - db));
    if (hi < lo) return undefined;
  }
  return [lo * length, hi * length];
}

/** Input time is unscaled seconds on the running simulation timeline. The
 * caller supplies the effective far pace (including any existing short-leg
 * floor and fantasy-clock conversion) and splits on changes of focus/intent.
 * Inactive or paused movement must not be advanced by the caller. */
export function advanceFocusRoute(
  route: MetricRoute, at: MetricRouteCursor, elapsedRealSeconds: number,
  pace: SegmentPace, focus?: FocusFootprint, farTravel?: FarTravelLaw,
): MetricRouteCursor {
  validateCursor(route, at);
  if (!Number.isFinite(elapsedRealSeconds) || elapsedRealSeconds < 0) throw new RangeError("Invalid locomotion time");
  const validPace = (value:FocusPace) => {
    if(!Number.isFinite(value.nearMps)||value.nearMps<=0||!Number.isFinite(value.farMps)||value.farMps<=0)
      throw new RangeError("Invalid locomotion pace");
    return value;
  };
  if(typeof pace!=="function") validPace(pace);
  if (focus) validateFootprint(focus);
  if (elapsedRealSeconds === 0 || at.segment === route.segmentLengthsM.length) return at;
  const c = Math.cos(focus?.angleRad ?? 0), s = Math.sin(focus?.angleRad ?? 0);
  let segment = at.segment, distance = at.segmentDistanceM, near = at.insideFocus, remaining = elapsedRealSeconds;
  for (; segment < route.segmentLengthsM.length && remaining > 0; segment++, distance = 0) {
    const length = route.segmentLengthsM[segment];
    // Ground routes use a constant pace. A flight can convert its physical
    // 3D speed to the horizontal speed of each certified segment.
    const segmentPace=typeof pace==="function"?validPace(pace(segment)):pace;
    let entry: Clip | undefined, exit: Clip | undefined;
    if (focus) {
      const a = localFocusPoint(route.points[segment], focus, c, s), b = localFocusPoint(route.points[segment + 1], focus, c, s);
      const clip = (pad: number): Clip | undefined => {
        const bounds = clipSegment(a, b, focus.halfWidthM + pad, focus.halfDepthM + pad, length);
        if (!bounds || !focus.planes) return bounds;
        const outline = clipOutline(a, b, focus.planes, pad, length);
        if (!outline) return;
        const lo = Math.max(bounds[0], outline[0]), hi = Math.min(bounds[1], outline[1]);
        if (lo <= hi) return [lo, hi];
      };
      entry = clip(focus.entryBufferM);
      exit = clip(focus.exitBufferM);
    }
    // Per straight segment there are at most two crossings. Ignore tangent
    // contact and use the open interval ahead at a corner or exact boundary.
    for (let interval = 0; interval < 3; interval++) {
      const containsAhead = (clip: Clip | undefined) => clip &&
        distance >= clip[0] - DISTANCE_EPSILON_M && distance < clip[1] - DISTANCE_EPSILON_M;
      near = Boolean(near ? containsAhead(exit) || containsAhead(entry) : containsAhead(entry));
      const edge = near ? exit?.[1] : entry && entry[1] - entry[0] > DISTANCE_EPSILON_M ? entry[0] : undefined;
      const end = edge !== undefined && edge > distance + DISTANCE_EPSILON_M &&
        edge < length - DISTANCE_EPSILON_M ? edge : length;
      const speed = near ? segmentPace.nearMps : segmentPace.farMps;
      const law = near ? undefined : farTravel;
      const startSeconds = law?.secondsAt(segment, distance) ?? 0;
      const needed = law ? law.secondsAt(segment, end) - startSeconds : (end - distance) / speed;
      if (remaining < needed) {
        const advanced = law ? Math.min(end, Math.max(distance, law.distanceAt(segment, startSeconds + remaining)))
          : distance + remaining * speed;
        // A sub-ULP rounding to an endpoint must still normalize its cursor.
        if (advanced >= length) return { segment: segment + 1, segmentDistanceM: 0, insideFocus: near };
        return { segment, segmentDistanceM: advanced, insideFocus: near };
      }
      remaining -= needed; distance = end;
      if (end === length) break;
      near = !near;
      if (remaining === 0) return { segment, segmentDistanceM: distance, insideFocus: near };
    }
  }
  return { segment, segmentDistanceM: distance, insideFocus: near };
}
