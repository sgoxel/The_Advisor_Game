import { TIME_SCALE } from "./clock.ts";
import {
  advanceFocusRoute, metricCursorAt, metricRoutePosition, OBSERVED_RESIDENT_WALK_MPS, prepareMetricRoute,
  type FocusFootprint, type MetricRouteCursor,
} from "./focus-locomotion.ts";
import { legalPosition, type ResidentRoutineLeg } from "./simulation.ts";
import type { Place } from "./geography.ts";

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
