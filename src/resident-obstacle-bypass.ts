import type { ObstaclePoint, ResidentObstacle, ResidentObstacleIndex } from "./resident-obstacles.ts";

type SegmentLegal = (a: ObstaclePoint, b: ObstaclePoint) => boolean;
const MAX_REJOIN_M = 24, MAX_SIDE_M = 6, MAX_PATH_M = 36;
const VERIFIABLE_CLEARANCE_M = .25;

function distance(a: ObstaclePoint, b: ObstaclePoint) {
  return Math.hypot(b.eastM - a.eastM, b.northM - a.northM);
}

/** At most two local doglegs to a supplied downstream point on the SAME
 * accepted route. Caller obtains both endpoints from that immutable route;
 * this helper does not authorize an arbitrary new endpoint or global route.
 * legalSegment must cover the canonical surface, enclosures, and grade for
 * each new connector. No existing road interior is resampled for legality. */
export function planResidentObstacleBypass(
  stop: ObstaclePoint, rejoin: ObstaclePoint, hit: ResidentObstacle,
  overlay: ResidentObstacleIndex, tick: number, clearanceM: number,
  legalSegment: SegmentLegal,
) {
  const length = distance(stop, rejoin);
  if (!(length > 0 && length <= MAX_REJOIN_M) ||
      !Number.isFinite(clearanceM) || clearanceM < 0 ||
      tick < hit.activeFrom || (hit.activeUntil !== undefined && tick >= hit.activeUntil)) return null;
  const alongX = (rejoin.eastM - stop.eastM) / length,
    alongZ = (rejoin.northM - stop.northM) / length,
    leftX = -alongZ, leftZ = alongX,
    along = (p: ObstaclePoint) => (p.eastM - stop.eastM) * alongX + (p.northM - stop.northM) * alongZ,
    lateral = (p: ObstaclePoint) => (p.eastM - stop.eastM) * leftX + (p.northM - stop.northM) * leftZ,
    { a, b, radiusM } = hit.footprint,
    inflated = radiusM + clearanceM + VERIFIABLE_CLEARANCE_M;
  // Don't call a point next to (or short of) the object a downstream rejoin.
  if (!(radiusM >= 0) || !(Math.max(along(a), along(b)) + inflated < length) ||
      !overlay.blockingIds(stop, rejoin, tick, clearanceM).includes(hit.id)) return null;
  const choices = [
    { side: "left" as const, shift: Math.max(VERIFIABLE_CLEARANCE_M, Math.max(lateral(a), lateral(b)) + inflated) },
    { side: "right" as const, shift: Math.min(-VERIFIABLE_CLEARANCE_M, Math.min(lateral(a), lateral(b)) - inflated) },
  ];
  const translated = (p: ObstaclePoint, shift: number) => ({
    eastM: p.eastM + leftX * shift, northM: p.northM + leftZ * shift,
  });
  let best: Readonly<{ side: "left" | "right"; points: readonly ObstaclePoint[]; lengthM: number }> | null = null;
  for (const { side, shift } of choices) {
    if (!(Math.abs(shift) <= MAX_SIDE_M)) continue;
    const points = [stop, translated(stop, shift), translated(rejoin, shift), rejoin];
    const lengthM = points.slice(1).reduce((total, p, i) => total + distance(points[i], p), 0);
    if (!(lengthM <= MAX_PATH_M) || (best && best.lengthM <= lengthM + 1e-8)) continue;
    const legs = points.slice(1);
    if (legs.some((p, i) => overlay.blockingIds(points[i], p, tick, clearanceM).length)) continue;
    if (legs.some((p, i) => !legalSegment(points[i], p))) continue;
    best = Object.freeze({ side, lengthM, points: Object.freeze(points.map(p => Object.freeze({ ...p }))) });
  }
  return best;
}
