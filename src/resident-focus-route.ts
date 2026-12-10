import { TIME_SCALE } from "./clock.ts";
import {
  advanceFocusRoute, metricCursorAt, metricRoutePosition, OBSERVED_RESIDENT_WALK_MPS, prepareMetricRoute,
  type FocusFootprint, type MetricRouteCursor,
} from "./focus-locomotion.ts";
import { legalPosition, offsetForSource, type ResidentRoutineLeg } from "./simulation.ts";
import { CANONICAL_METRES_PER_SOURCE_UNIT } from "./planet.ts";
import { cameraElevationForHalfHeight, type View } from "./world-core.ts";
import type { Place } from "./geography.ts";

export type ResidentFocusView = Readonly<
  Pick<View, "x" | "z" | "yaw" | "halfHeight" | "aspect" | "elevationAngle" | "cameraSideReach"> &
  Pick<FocusFootprint, "entryBufferM" | "exitBufferM">
>;

/** Project the local camera's ground footprint into this resident's route
 * frame before adding hysteresis. A caller handles close-view eligibility
 * and chooses physically sufficient lead based on the bounded query cadence.
 * Do not gate this on whether an actor sprite happened to be rendered. */
export function residentFocusFootprintForView(
  place: Place,
  view: Pick<View, "x" | "z" | "yaw" | "halfHeight" | "aspect" | "elevationAngle" | "cameraSideReach">,
  buffer: Pick<FocusFootprint, "entryBufferM" | "exitBufferM">,
): FocusFootprint {
  const pitch = view.elevationAngle ?? cameraElevationForHalfHeight(view.halfHeight);
  const reach = view.cameraSideReach ?? 0;
  if (![view.x, view.z, view.yaw, view.halfHeight, view.aspect, pitch, reach,
      buffer.entryBufferM, buffer.exitBufferM].every(Number.isFinite) ||
      view.halfHeight <= 0 || view.aspect <= 0 || pitch <= 0 || pitch > Math.PI / 2 ||
      reach < 0 || buffer.entryBufferM < 0 || buffer.exitBufferM < buffer.entryBufferM)
    throw new RangeError("Invalid camera footprint or locomotion buffer");
  // The camera's facing side extends the ground footprint by its conservative
  // relief reach. Source camera z increases south, opposite metric north.
  const shiftM = reach * CANONICAL_METRES_PER_SOURCE_UNIT / 2;
  const origin = offsetForSource(place, view.x, view.z);
  return {
    origin: { eastM: origin.eastM + Math.sin(view.yaw) * shiftM,
      northM: origin.northM - Math.cos(view.yaw) * shiftM },
    angleRad: view.yaw,
    halfWidthM: view.halfHeight * view.aspect * CANONICAL_METRES_PER_SOURCE_UNIT,
    halfDepthM: view.halfHeight * CANONICAL_METRES_PER_SOURCE_UNIT / Math.sin(pitch) + shiftM,
    ...buffer,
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
