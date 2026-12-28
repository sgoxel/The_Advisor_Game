import type { TerrainClass } from "./climate.ts";
import {
  pigSounderForPasture, type OwnedPigPasture, type PigEnclosure, type PigStock,
} from "./domestic-pigs.ts";

type Point = Readonly<{ x: number; z: number }>;
type Cell = Readonly<{
  /** These are conservative whole-cell bounds from world/occupancy geometry,
   * never inferences from a point or a finite set of point probes. */
  terrain: TerrainClass;
  ownerId: string;
  maxGrade: number;
  maxMudDepthM: number;
  clear: boolean;
}>;
type Snapshot = Readonly<{
  pastureId: string;
  penId: string;
  frame: Readonly<{ centre: Point; yawRad: number }>;
  yard: PigEnclosure["yard"];
  /** Row-major 1×1 m cells in the pen's local frame, covering exactly the yard. */
  cells: readonly (Cell | null)[];
  /** The authoritative point contact used only for ground height and local depth. */
  contactAt: (point: Point) => Readonly<{ elevation: number; mudDepthM: number }> | null;
}>;
const maxGrade = Math.tan(12 * Math.PI / 180);
const terrains = new Set<TerrainClass>(["bare-earth", "grassland", "temperate-forest"]);

/** Resolves already-authorized world records. Missing geometry or ownership
 * never grants a lease, fabricates a pen or turns clear probes into clearance. */
export function resolveCertifiedPigYard(pasture: OwnedPigPasture, pen: PigEnclosure | null,
  stock: PigStock | null, surface: Snapshot | null) {
  if (!pen || !stock || !surface || surface.pastureId !== pasture.pastureId || surface.penId !== pen.id) return null;
  const { minX, maxX, minZ, maxZ } = pen.yard, { wallow } = pen;
  if (surface.frame.centre.x !== pasture.centre.x || surface.frame.centre.z !== pasture.centre.z
    || surface.frame.yawRad !== pasture.yawRad || surface.yard.minX !== minX || surface.yard.maxX !== maxX
    || surface.yard.minZ !== minZ || surface.yard.maxZ !== maxZ) return null;
  const cols = maxX - minX, rows = maxZ - minZ;
  if (![minX, minZ].every(Number.isFinite) || ![cols, rows].every(n => Number.isInteger(n) && n > 0 && n <= 64)
    || surface.cells.length !== cols * rows) return null;

  const legalCell = (col: number, row: number) => {
    const cell = surface.cells[row * cols + col], x = minX + col, z = minZ + row;
    if (!cell?.clear || cell.ownerId !== pasture.ownerId || !terrains.has(cell.terrain)
      || !(cell.maxGrade >= 0 && cell.maxGrade <= maxGrade)
      || !(cell.maxMudDepthM >= 0 && cell.maxMudDepthM <= .2)
      || (cell.maxMudDepthM > 0 &&
        (x < wallow.minX || x + 1 > wallow.maxX || z < wallow.minZ || z + 1 > wallow.maxZ))) return null;
    return cell;
  };
  return pigSounderForPasture(pasture, pen, stock, {
    at(point) {
      const col = Math.floor(point.x - minX), row = Math.floor(point.z - minZ);
      if (col < 0 || row < 0 || col >= cols || row >= rows) return null;
      const cell = legalCell(col, row);
      if (!cell) return null;
      const hit = surface.contactAt(point);
      if (!hit || !(hit.mudDepthM >= 0 && hit.mudDepthM <= cell.maxMudDepthM)) return null;
      return { ...hit, clear: true, grade: cell.maxGrade, terrain: cell.terrain };
    },
    routeClear(from, to, margin) {
      // Conservative swept AABB. Include both closed cells at shared edges so a
      // narrow obstacle just beside the centreline cannot slip between probes.
      const x0 = Math.min(from.x, to.x) - margin, x1 = Math.max(from.x, to.x) + margin;
      const z0 = Math.min(from.z, to.z) - margin, z1 = Math.max(from.z, to.z) + margin;
      if (x0 <= minX || x1 >= maxX || z0 <= minZ || z1 >= maxZ) return false;
      for (let row = Math.ceil(z0 - minZ) - 1; row <= Math.floor(z1 - minZ); row++) {
        for (let col = Math.ceil(x0 - minX) - 1; col <= Math.floor(x1 - minX); col++) {
          if (!legalCell(col, row)) return false;
        }
      }
      return true;
    },
  });
}
