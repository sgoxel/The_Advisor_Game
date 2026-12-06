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

  return {
    /** IDs are sorted for determinism, not ordered by time of contact. */
    blockingIds(from: ObstaclePoint, to: ObstaclePoint, tick: number, clearanceM: number): string[] {
      if (!Number.isSafeInteger(tick) || tick < 0)
        throw new RangeError("Obstacle queries require a nonnegative integer fantasy tick.");
      const candidates = new Set<string>();
      for (const key of cells(from, to, clearanceM)) {
        for (const id of buckets.get(key) ?? []) candidates.add(id);
      }
      const hits: string[] = [];
      for (const id of candidates) {
        const fact = byId.get(id)!;
        if (tick < fact.activeFrom || (fact.activeUntil !== undefined && tick >= fact.activeUntil))
          continue;
        const { a, b, radiusM } = fact.footprint;
        if (segmentDistanceSq(from, to, a, b) <= (radiusM + clearanceM) ** 2) hits.push(id);
      }
      return hits.sort();
    },
  };
}
