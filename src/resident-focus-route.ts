import { TIME_SCALE } from "./clock.ts";
import {
  advanceFocusRoute, metricCursorAt, metricRoutePosition, OBSERVED_RESIDENT_WALK_MPS, prepareMetricRoute,
  type FocusFootprint, type MetricRouteCursor,
} from "./focus-locomotion.ts";
import { legalPosition, offsetForSource, type ResidentRoutineLeg } from "./simulation.ts";
import { cameraFocusGeometry, type FocusCameraView } from "./camera-focus-footprint.ts";
import type { Place } from "./geography.ts";

type FocusBuffer = Pick<FocusFootprint, "entryBufferM" | "exitBufferM">;
type ResidentPerspectiveFocus = Readonly<{
  x: number; z: number;
  // Relative to source east/north, expressed in unscaled canonical metres.
  shape: Omit<FocusFootprint, "origin" | "angleRad"> & Readonly<{ angleRad: 0 }>;
}>;

export type ResidentFocusView = Readonly<FocusCameraView & FocusBuffer> | ResidentPerspectiveFocus;

/** Transform the shared FPS outline into the settlement's local metric
 * frame. Source longitude is equatorial; the route's east axis contracts
 * by cosine(latitude). Transform plane normals inversely and normalize so
 * the unchanged 18/24 m margins remain physical distances. */
export function residentFocusFootprint(place: Place, view: ResidentFocusView): FocusFootprint {
  if (!("shape" in view)) return residentFocusFootprintForView(place, view, view);
  const eastScale = Math.max(1e-9, Math.abs(Math.cos(place.canonicalPosition.lat)));
  const shape = view.shape;
  return {
    ...shape,
    origin: offsetForSource(place, view.x, view.z),
    halfWidthM: shape.halfWidthM * eastScale,
    planes: shape.planes?.map(plane => {
      const x = plane.x / eastScale, norm = Math.hypot(x, plane.y);
      return { x: x / norm, y: plane.y / norm, offsetM: plane.offsetM / norm };
    }),
  };
}

/** Project the same camera geometry into this resident's certified route frame. */
export function residentFocusFootprintForView(
  place: Place,
  view: FocusCameraView,
  buffer: Pick<FocusFootprint, "entryBufferM" | "exitBufferM">,
): FocusFootprint {
  const { shiftM, shape } = cameraFocusGeometry(view, buffer);
  const origin = offsetForSource(place, view.x, view.z);
  return {
    origin: { eastM: origin.eastM + Math.sin(view.yaw) * shiftM,
      northM: origin.northM - Math.cos(view.yaw) * shiftM },
    ...shape,
  };
}

/** Reconstruct a carryable cursor for a routine leg certified by Simulation.
 * The initial distance is used once, not refreshed from the 24× baseline.
 * The supplied footprint must be in this place's canonical offset frame. */
export function residentFocusRoute(place: Place, leg: ResidentRoutineLeg) {
  if (!leg.residentCode.startsWith(`${place.code}/RESIDENT/`) ||
      !Number.isSafeInteger(leg.startTick) ||
      !Number.isFinite(leg.durationFantasySeconds) || leg.durationFantasySeconds <= 0 ||
      !Number.isFinite(leg.lengthM) || leg.lengthM <= 0)
    throw new RangeError("Invalid active routine leg");
  const route = prepareMetricRoute(leg.path);
  if (Math.abs(route.lengthM - leg.lengthM) > 1e-6) throw new RangeError("Routine route length changed");
  const pace = { nearMps: OBSERVED_RESIDENT_WALK_MPS,
    farMps: leg.lengthM / leg.durationFantasySeconds * TIME_SCALE };
  const start = metricCursorAt(route, leg.distanceM);
  function at(cursor: MetricRouteCursor) {
    const p = metricRoutePosition(route, cursor);
    const world = legalPosition(place, p.eastM, p.northM);
    return { ...p, ...world, arrived: p.arrived && world.grounded };
  }
  return {
    start, at, pace,
    /** Only an accepted road change or newly admitted active walk asks for
     * its exact remaining geometry. Never reconstruct the traversed prefix. */
    remaining(cursor:MetricRouteCursor){
      const point=metricRoutePosition(route,cursor);
      return [{eastM:point.eastM,northM:point.northM},...route.points.slice(cursor.segment+1)];
    },
    advance(cursor: MetricRouteCursor, elapsedRealSeconds: number, area?: FocusFootprint) {
      const next = advanceFocusRoute(route, cursor, elapsedRealSeconds, pace, area);
      const position = at(next);
      // A changed current ground cannot become an arrival. Only the owning
      // scheduler can validate a replacement path or decide the next intention.
      return position.grounded ? { cursor: next, position, blocked: false } :
        { cursor, position: at(cursor), blocked: true };
    },
  };
}

/** A monotonic per-resident continuation; focus changes are rate inputs, not
 * replacements for committed position. The host must advance at each focus
 * event before switching area, admit only legal routine routes, and handle
 * checkpoint/restore. Not instantiated by the live scheduler yet. */
export type ResidentFocusCursorReceipt = Readonly<Pick<MetricRouteCursor, "segment" | "segmentDistanceM">>;

/** A cursor receipt can place feet only on the currently certified route.
 * Camera hysteresis is deliberately not persisted. */
export function trackResidentRoutineWalk(place: Place, initial: ResidentRoutineLeg, tick: number) {
  if (!Number.isSafeInteger(tick) || tick < 0 || initial.startTick > tick)
    throw new RangeError("Invalid initial routine tick");
  const residentCode = initial.residentCode;
  let legStartTick = initial.startTick, destination = initial.destination, lengthM = initial.lengthM;
  let walker = residentFocusRoute(place, initial), cursor = walker.start;
  if (!walker.at(cursor).grounded) throw new RangeError("Cannot track a resident from an ungrounded point");
  let reachedTick = tick, blocked = false;
  const read = () => ({
    residentCode, legStartTick, destination, lengthM,
    tick: reachedTick, cursor: { ...cursor }, position: walker.at(cursor), blocked,
  });
  return {
    read,
    remainingPath:()=>walker.remaining(cursor),
    replayTo(nextTick: number, proof: ResidentFocusCursorReceipt): boolean {
      if (!proof || !Number.isSafeInteger(nextTick) || nextTick < reachedTick) return false;
      const candidate = { segment: proof.segment, segmentDistanceM: proof.segmentDistanceM, insideFocus: false };
      const prior = walker.at(cursor);
      const next = walker.at(candidate);
      const elapsedS = (nextTick - reachedTick) / TIME_SCALE;
      const limit = elapsedS * Math.max(walker.pace.nearMps, walker.pace.farMps);
      if (!next.grounded || next.distanceM < prior.distanceM - 1e-7 ||
          next.distanceM > prior.distanceM + limit + 1e-7) return false;
      cursor = candidate;
      reachedTick = nextTick;
      blocked = false;
      return true;
    },
    /** A certified held interval consumes time, never spatial distance.
     * Restore cannot exploit the ordinary replay speed allowance to move
     * an actor through a closed edge while it was waiting. */
    replayHeldTo(nextTick:number, proof:ResidentFocusCursorReceipt):boolean {
      if(!proof||!Number.isSafeInteger(nextTick)||nextTick<reachedTick||
        proof.segment!==cursor.segment||proof.segmentDistanceM!==cursor.segmentDistanceM)return false;
      reachedTick=nextTick;
      return true;
    },
    advanceTo(nextTick: number, priorFootprint?: FocusFootprint, hold = false) {
      if (!Number.isSafeInteger(nextTick) || nextTick < reachedTick) throw new RangeError("Routine movement cannot rewind");
      if (nextTick > reachedTick && !hold) {
        const step = walker.advance(cursor, (nextTick - reachedTick) / TIME_SCALE, priorFootprint);
        cursor = step.cursor; blocked = step.blocked;
      }
      reachedTick = nextTick;
      return read();
    },
    /** Adopt only a new valid anchored route, not a fresh worker snapshot or
     * a later analytic stage that presumed we already reached another place. */
    replaceLeg(next: ResidentRoutineLeg): boolean {
      if (next.residentCode !== residentCode || next.startTick !== reachedTick ||
          next.startTick <= legStartTick || next.distanceM !== 0) return false;
      const proposed = residentFocusRoute(place, next);
      const from = proposed.at(proposed.start), at = walker.at(cursor);
      if (!from.grounded || !at.grounded ||
          Math.hypot(from.eastM - at.eastM, from.northM - at.northM) > 1e-7) return false;
      legStartTick = next.startTick; destination = next.destination; lengthM = next.lengthM; walker = proposed;
      cursor = { ...walker.start, insideFocus: cursor.insideFocus }; blocked = false;
      return true;
    },
  };
}
