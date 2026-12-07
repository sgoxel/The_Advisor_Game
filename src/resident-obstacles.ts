/**
 * Geometry query for already accepted Simulation obstacle facts in one local
 * metre frame. The caller owns obstacle activation and the resident's route.
 * This index cannot edit roads, advance an actor or infer an obstacle from art.
 */
export type ObstaclePoint = Readonly<{ eastM: number; northM: number }>;
type Footprint = Readonly<{ a: ObstaclePoint; b: ObstaclePoint; radiusM: number }>;
export type ResidentObstacle = Readonly<{
  id: string;
  /** A circle has equal endpoints; distinct endpoints describe a capsule. */
  footprint: Footprint;
  /** Half-open interval in integer fantasy seconds. */
  activeFrom: number;
  activeUntil?: number;
}>;

const CELL_METRES = 8;
// Guard the local API, not a movement rule: callers must split longer sweeps.
const MAX_QUERY_CELLS = 4096;

function cells(a: ObstaclePoint, b: ObstaclePoint, padding: number): string[] {
  const minX = Math.floor((Math.min(a.eastM, b.eastM) - padding) / CELL_METRES);
  const maxX = Math.floor((Math.max(a.eastM, b.eastM) + padding) / CELL_METRES);
  const minZ = Math.floor((Math.min(a.northM, b.northM) - padding) / CELL_METRES);
  const maxZ = Math.floor((Math.max(a.northM, b.northM) + padding) / CELL_METRES);
  if (!Number.isFinite(padding) || padding < 0 ||
      ![minX, maxX, minZ, maxZ].every(Number.isSafeInteger) ||
      (maxX - minX + 1) * (maxZ - minZ + 1) > MAX_QUERY_CELLS)
    throw new RangeError("Obstacle footprints and sweeps must fit the bounded local index.");

  const keys: string[] = [];
  for (let x = minX; x <= maxX; x++)
    for (let z = minZ; z <= maxZ; z++)
      keys.push(`${x}/${z}`);
  return keys;
}

function pointSegmentDistanceSq(p: ObstaclePoint, a: ObstaclePoint, b: ObstaclePoint): number {
  const x = b.eastM - a.eastM, z = b.northM - a.northM;
  const px = p.eastM - a.eastM, pz = p.northM - a.northM;
  const lengthSq = x * x + z * z;
  const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, (px * x + pz * z) / lengthSq));
  return (px - x * t) ** 2 + (pz - z * t) ** 2;
}

function cross(a: ObstaclePoint, b: ObstaclePoint, c: ObstaclePoint): number {
  return (b.eastM - a.eastM) * (c.northM - a.northM) -
    (b.northM - a.northM) * (c.eastM - a.eastM);
}

function straddles(a: number, b: number): boolean {
  return (a <= 0 && b >= 0) || (b <= 0 && a >= 0);
}

function rangeOverlaps(a: number, b: number, c: number, d: number): boolean {
  return Math.max(a, b) >= Math.min(c, d) && Math.max(c, d) >= Math.min(a, b);
}

function segmentDistanceSq(a: ObstaclePoint, b: ObstaclePoint, c: ObstaclePoint, d: ObstaclePoint): number {
  if (rangeOverlaps(a.eastM, b.eastM, c.eastM, d.eastM) &&
      rangeOverlaps(a.northM, b.northM, c.northM, d.northM) &&
      straddles(cross(a, b, c), cross(a, b, d)) &&
      straddles(cross(c, d, a), cross(c, d, b))) return 0;
  return Math.min(pointSegmentDistanceSq(a, c, d), pointSegmentDistanceSq(b, c, d),
    pointSegmentDistanceSq(c, a, b), pointSegmentDistanceSq(d, a, b));
}

function touches(from: ObstaclePoint, to: ObstaclePoint, fact: ResidentObstacle, clearanceM: number): boolean {
  const { a, b, radiusM } = fact.footprint;
  return segmentDistanceSq(from, to, a, b) <= (radiusM + clearanceM) ** 2;
}

/** Construct once per supplied obstacle snapshot, then reuse for local sweeps. */
export function indexResidentObstacles(facts: readonly ResidentObstacle[]) {
  const byId = new Map<string, ResidentObstacle>();
  const buckets = new Map<string, string[]>();
  for (const { id, footprint, activeFrom, activeUntil } of facts) {
    if (!id || byId.has(id) || !Number.isSafeInteger(activeFrom) || activeFrom < 0 ||
        (activeUntil !== undefined && (!Number.isSafeInteger(activeUntil) || activeUntil <= activeFrom)))
      throw new RangeError("Obstacle facts require unique IDs and a valid fantasy-time interval.");
    const { a, b, radiusM } = footprint;
    const touched = cells(a, b, radiusM);
    byId.set(id, { id, footprint: { a: { ...a }, b: { ...b }, radiusM }, activeFrom, activeUntil });
    for (const key of touched) {
      const occupants = buckets.get(key);
      if (occupants) occupants.push(id);
      else buckets.set(key, [id]);
    }
  }

  const transitionTicks = [...new Set([...byId.values()].flatMap(
    fact => fact.activeUntil === undefined ? [fact.activeFrom] : [fact.activeFrom, fact.activeUntil],
  ))].sort((a, b) => a - b);

  function changesInside(startTick: number, endTick: number): boolean {
    let lo = 0, hi = transitionTicks.length;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (transitionTicks[mid] <= startTick) lo = mid + 1;
      else hi = mid;
    }
    return lo < transitionTicks.length && transitionTicks[lo] < endTick;
  }

  function blockers(from: ObstaclePoint, to: ObstaclePoint, tick: number, clearanceM: number): ResidentObstacle[] {
    if (!Number.isSafeInteger(tick) || tick < 0)
      throw new RangeError("Obstacle queries require a nonnegative integer fantasy tick.");
    const candidates = new Set<string>();
    for (const key of cells(from, to, clearanceM)) {
      for (const id of buckets.get(key) ?? []) candidates.add(id);
    }
    const hits: ResidentObstacle[] = [];
    for (const id of [...candidates].sort()) {
      const fact = byId.get(id)!;
      if (tick >= fact.activeFrom && (fact.activeUntil === undefined || tick < fact.activeUntil) &&
          touches(from, to, fact, clearanceM)) hits.push(fact);
    }
    return hits;
  }

  function firstContact(from: ObstaclePoint, to: ObstaclePoint, tick: number, clearanceM: number) {
    const hits = blockers(from, to, tick, clearanceM);
    if (!hits.length) return null;
    const at = (t: number): ObstaclePoint => ({
      eastM: from.eastM + (to.eastM - from.eastM) * t,
      northM: from.northM + (to.northM - from.northM) * t,
    });
    const hitBy = (end: ObstaclePoint) => hits.find(fact => touches(from, end, fact, clearanceM));
    const initial = hitBy(from);
    // An obstacle can appear around a stationary resident. Don't invent a clear
    // point or move the resident out of it here.
    if (initial) return { obstacleId: initial.id, contactFraction: 0, lastClear: null, lastClearFraction: null };
    let clear = 0, contact = 1, first = hits[0];
    // "Prefix has contact" is monotonic even when the final endpoint is clear.
    // Keep one verified-clear end and one hit end, never step past the bracket.
    for (let i = 0; i < 30; i++) {
      const mid = (clear + contact) / 2;
      const hit = hitBy(at(mid));
      if (hit) {
        contact = mid;
        first = hit;
      } else clear = mid;
    }
    return { obstacleId: first.id, contactFraction: contact, lastClear: at(clear), lastClearFraction: clear };
  }

  return {
    changesInside,
    /** IDs are sorted for determinism, not ordered by time of contact. */
    blockingIds(from: ObstaclePoint, to: ObstaclePoint, tick: number, clearanceM: number): string[] {
      return blockers(from, to, tick, clearanceM).map(fact => fact.id);
    },
    /** Earliest contact bracket, with stable ID tie-breaking within its resolution. */
    firstContact,
    /** Sweep the actual walk window leg by leg; a shortcut chord is not movement. */
    firstContactOnPath(path: readonly ObstaclePoint[], tick: number, clearanceM: number) {
      for (let i = 1; i < path.length; i++) {
        const hit = firstContact(path[i - 1], path[i], tick, clearanceM);
        if (hit) return { ...hit, legIndex: i - 1 };
      }
      return null;
    },
  };
}

export type ResidentObstacleIndex = ReturnType<typeof indexResidentObstacles>;
