import { DOG_MAX_GRADE, type DogGround, type DogHousehold, type DogPoint } from "./domestic-dog.ts";
import { sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { wrapSourceX } from "./planet.ts";

type Domain = Pick<DogHousehold, "settlementId" | "homeId" | "ownerId">;
export type DogRouteTile = Readonly<{
  /** Whole-cell assertions from terrain, collision and campaign access,
   * not an inference from samples at the cell corners or centre. */
  access: "household" | "public";
  ownerId?: string;
  dry: boolean;
  clear: boolean;
  maxGrade: number;
}>;
export type DogRouteSnapshot = Domain & Readonly<{
  origin: DogPoint;
  /** Row-major 1 m cells from the minimum X and Z grid corner.
   * Coordinates increase in source +X and +Z metres, not geodetic north. */
  minX: number; minZ: number; width: number; depth: number;
  cells: readonly (DogRouteTile | null)[];
}>;
export type DogRouteObstacle = Readonly<{
  centre: DogPoint;
  widthM: number;
  depthM: number;
  /** Yaw measured from source +Z toward +X, matching the emitted footprint. */
  yawRad: number;
}>;
const slackM = .00001;
const validRectSize = (n: number) => Number.isInteger(n) && n > 0 && n <= 64;

/** Slab test against a rectangle expanded along both axes; conservative at corners. */
function intersects(a: DogPoint, b: DogPoint, halfX: number, halfZ: number) {
  let entry = 0, exit = 1;
  for (const [axis, half] of [["x", halfX], ["z", halfZ]] as const) {
    const d = b[axis] - a[axis];
    if (d === 0) {
      if (Math.abs(a[axis]) > half) return false;
      continue;
    }
    const p = (-half - a[axis]) / d, q = (half - a[axis]) / d;
    entry = Math.max(entry, Math.min(p, q));
    exit = Math.min(exit, Math.max(p, q));
    if (entry > exit) return false;
  }
  return true;
}

/** Bind a specific owned anchor to an immutable access/obstacle snapshot.
 * The whole swept footprint must be covered; unknown or foreign cells block.
 * Rebuild after a change in occupancy/access. Never cache across such changes. */
export function dogRouteCertificate(home: DogHousehold, snapshot: DogRouteSnapshot | null,
  obstacles: readonly DogRouteObstacle[]): DogGround["certifies"] | null {
  if (!snapshot || snapshot.settlementId !== home.settlementId || snapshot.homeId !== home.homeId
    || snapshot.ownerId !== home.ownerId || snapshot.origin.x !== home.home.x || snapshot.origin.z !== home.home.z
    || !Number.isFinite(snapshot.origin.x) || !Number.isFinite(snapshot.origin.z)) return null;
  const { minX, minZ, width, depth } = snapshot, maxX = minX + width, maxZ = minZ + depth;
  if (!Number.isInteger(minX) || !Number.isInteger(minZ)
    || !validRectSize(width) || !validRectSize(depth) || minX >= 0 || minZ >= 0 || maxX <= 0 || maxZ <= 0
    || snapshot.cells.length !== width * depth || obstacles.length > 1024) return null;
  const { x, z } = snapshot.origin, scale = sourceUnitsPerMetreAt(z);
  const local = (p: DogPoint): DogPoint => ({ x: wrapSourceX(p.x - x) / scale.x, z: (p.z - z) / scale.z });
  const legal = Array.from(snapshot.cells, c => c?.clear === true && c.dry === true
    && (c.access === "public" ? c.ownerId === undefined : c.access === "household" && c.ownerId === home.ownerId)
    && c.maxGrade >= 0 && c.maxGrade <= DOG_MAX_GRADE);
  const frames: Array<{ halfX: number; halfZ: number; radiusScale: number; transform: (p: DogPoint) => DogPoint }> = [];
  for (const o of obstacles) {
    if (![o.centre.x, o.centre.z, o.yawRad, o.widthM, o.depthM].every(Number.isFinite)
      || !(o.widthM > 0 && o.depthM > 0)) return null;
    const centre = local(o.centre), c = Math.cos(o.yawRad), s = Math.sin(o.yawRad);
    // Emitted footprint metres come from its centre, not the yard origin.
    const metric = sourceUnitsPerMetreAt(o.centre.z), sx = scale.x / metric.x, sz = scale.z / metric.z;
    frames.push({ halfX: o.widthM / 2, halfZ: o.depthM / 2, radiusScale: Math.max(sx, sz),
      transform: (p: DogPoint): DogPoint => {
        const dx = (p.x - centre.x) * sx, dz = (p.z - centre.z) * sz;
        return { x: dx * c - dz * s, z: dx * s + dz * c };
      } });
  }
  return (from, to, radius) => {
    if (!(radius > 0 && radius <= 1) || ![from.x, from.z, to.x, to.z].every(Number.isFinite)) return false;
    const a = local(from), b = local(to), margin = radius + slackM;
    const loX = Math.min(a.x, b.x) - margin, hiX = Math.max(a.x, b.x) + margin;
    const loZ = Math.min(a.z, b.z) - margin, hiZ = Math.max(a.z, b.z) + margin;
    if (loX <= minX || hiX >= maxX || loZ <= minZ || hiZ >= maxZ) return false;
    for (let row = Math.ceil(loZ - minZ) - 1; row <= Math.floor(hiZ - minZ); row++)
      for (let col = Math.ceil(loX - minX) - 1; col <= Math.floor(hiX - minX); col++)
        if (!legal[row * width + col]) return false;
    return frames.every(o => {
      const pad = margin * o.radiusScale;
      return !intersects(o.transform(a), o.transform(b), o.halfX + pad, o.halfZ + pad);
    });
  };
}
