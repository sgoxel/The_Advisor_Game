import type { DogRouteSnapshot } from "./dog-route-certificate.ts";
import { DOG_MAX_GRADE, type DogGround, type DogHousehold, type DogPoint } from "./domestic-dog.ts";
import { buildTile } from "./geometry.ts";
import { rebuildNaturalSurface } from "./natural-surface-mesh.ts";
import { sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { wrapSourceX } from "./planet.ts";
import { tileForPosition, type Tile } from "./world.ts";

type Vertex = { x: number; y: number; z: number };
type CellGrid = Pick<DogRouteSnapshot, "minX" | "minZ" | "width" | "depth">;
type GradePiece = { vertices: Vertex[]; grade: number };
type Terrain = { positions: Float32Array; indices: Uint32Array; surfaceVertices: number };
const areaEpsilon = 1e-8;
const maxFaces = 32000, maxFragmentsPerCell = 96;
const cross = (a: Vertex, b: Vertex, p: Vertex) =>
  (b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x);

// Sutherland–Hodgman clipping; carry the terrain height at every crossing.
function clip(points: readonly Vertex[], side: (p: Vertex) => number) {
  const result: Vertex[] = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length], da = side(a), db = side(b);
    if (da >= 0) result.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const t = da / (da - db);
      result.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });
    }
  }
  return result;
}
const area = (poly: readonly Vertex[]) => {
  let twice = 0;
  for (let i = 1; i + 1 < poly.length; i++) twice += cross(poly[0], poly[i], poly[i + 1]);
  return Math.abs(twice) / 2;
};
function sharedArea(a: readonly Vertex[], b: readonly Vertex[]) {
  let p = [...a];
  for (let k = 0; k < b.length && p.length; k++) {
    const start = b[k], end = b[(k + 1) % b.length];
    p = clip(p, v => cross(start, end, v));
  }
  return area(p);
}

/** A conservative upper grade bound for each wholly covered 1 m cell of a
 * single emitted top-surface tile. Unknown coverage, double surfaces and missing
 * faces yield null. This is geometry only: never infer dry/legal/collision from it. */
export function dogTerrainGradeCells(origin: DogPoint, grid: CellGrid, tile: Pick<Tile, "minX" | "minZ" | "size">,
  terrain: Terrain): readonly (number | null)[] | null {
  const { minX, minZ, width, depth } = grid;
  const { positions, indices, surfaceVertices } = terrain;
  if (![origin.x, origin.z, tile.minX, tile.minZ, tile.size].every(Number.isFinite)
    || !(tile.size > 0 && tile.size <= 64) || ![minX, minZ, width, depth, surfaceVertices].every(Number.isInteger)
    || !(width > 0 && depth > 0 && width <= 32 && depth <= 32) || Math.abs(minX) > 64 || Math.abs(minZ) > 64
    || surfaceVertices <= 0 || positions.length % 3 || surfaceVertices * 3 > positions.length
    || indices.length % 3 || indices.length / 3 > maxFaces) return null;
  const units = sourceUnitsPerMetreAt(origin.z), cx = wrapSourceX(tile.minX + tile.size / 2 - origin.x),
    cz = tile.minZ + tile.size / 2 - origin.z;
  const pieces: Array<GradePiece[] | null> = Array.from({ length: width * depth }, () => []);
  const vertex = (i: number): Vertex => ({
    x: (cx + positions[i * 3]) / units.x, y: positions[i * 3 + 1], z: (cz + positions[i * 3 + 2]) / units.z,
  });
  for (let i = 0; i < indices.length; i += 3) {
    const ids = [indices[i], indices[i + 1], indices[i + 2]];
    if (ids.some(id => id * 3 + 2 >= positions.length)) return null;
    if (ids.some(id => id >= surfaceVertices)) continue;
    const a = vertex(ids[0]), b = vertex(ids[1]), c = vertex(ids[2]);
    if (![a, b, c].every(p => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z))) return null;
    const det = cross(a, b, c);
    if (Math.abs(det) < 1e-12) continue;
    const dy = b.y - a.y, dz = c.y - a.y;
    const slopeX = (dy * (c.z - a.z) - dz * (b.z - a.z)) / det;
    const slopeZ = (dz * (b.x - a.x) - dy * (c.x - a.x)) / det;
    // Metres in the fixed household frame; account also for changing latitude
    // over the triangle from that frame (greatest source units per physical metre).
    const loSourceZ = origin.z + Math.min(a.z, b.z, c.z) * units.z,
      hiSourceZ = origin.z + Math.max(a.z, b.z, c.z) * units.z;
    const grade = Math.hypot(slopeX * Math.max(sourceUnitsPerMetreAt(loSourceZ).x, sourceUnitsPerMetreAt(hiSourceZ).x) / units.x, slopeZ);
    const tri = det > 0 ? [a, b, c] : [a, c, b];
    const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x) - minX));
    const x1 = Math.min(width - 1, Math.floor(Math.max(a.x, b.x, c.x) - minX));
    const z0 = Math.max(0, Math.floor(Math.min(a.z, b.z, c.z) - minZ));
    const z1 = Math.min(depth - 1, Math.floor(Math.max(a.z, b.z, c.z) - minZ));
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const k = z * width + x, q = pieces[k], left = x + minX, top = z + minZ;
      if (!q) continue;
      const poly = clip(clip(clip(clip(tri, p => p.x - left), p => left + 1 - p.x), p => p.z - top), p => top + 1 - p.z);
      if (area(poly) <= 0) continue;
      if (q.length >= maxFragmentsPerCell || !Number.isFinite(grade)) pieces[k] = null;
      else q.push({ vertices: poly, grade });
    }
  }
  return pieces.map(q => {
    if (!q || !q.length) return null;
    let covered = 0, maxGrade = 0;
    for (let i = 0; i < q.length; i++) {
      covered += area(q[i].vertices);
      maxGrade = Math.max(maxGrade, q[i].grade);
      for (let j = 0; j < i; j++) if (sharedArea(q[i].vertices, q[j].vertices) > areaEpsilon) return null;
    }
    return Math.abs(covered - 1) <= areaEpsilon ? maxGrade : null;
  });
}

/** Strengthen (never grant) an independent whole-cell access snapshot using
 * the exact ground triangles emitted by one bounded SEED detail tile. */
export function withEmittedDogTerrainGrades(home: DogHousehold, snapshot: DogRouteSnapshot, tile: Tile): DogRouteSnapshot | null {
  if (!(tile.size >= 2 && tile.size <= 64) || ![tile.minX, tile.minZ].every(Number.isFinite)
    || snapshot.origin.x !== home.home.x || snapshot.origin.z !== home.home.z
    || snapshot.homeId !== home.homeId || snapshot.ownerId !== home.ownerId || snapshot.settlementId !== home.settlementId
    || snapshot.cells.length !== snapshot.width * snapshot.depth) return null;
  const surface = rebuildNaturalSurface(tile, buildTile(tile, { terrainOnly: true }).terrain);
  if (!surface.replaced) return null;
  const grades = dogTerrainGradeCells(snapshot.origin, snapshot, tile, {
    positions: surface.geometry.positions, indices: surface.geometry.indices, surfaceVertices: surface.surfaceVertices,
  });
  if (!grades) return null;
  return { ...snapshot, cells: Array.from(snapshot.cells, (c, i) => {
    const grade = grades[i];
    return c && grade !== null && grade <= DOG_MAX_GRADE ? { ...c, maxGrade: Math.max(c.maxGrade, grade) } : null;
  }) };
}

/** Only a whole-cell grade proof from the single canonical source tile.
 * Ownership, dryness and actual emitted blockers are validated separately on
 * the swept segment. A route crossing unsupplied grade terrain is rejected. */
export function dogEmittedGradeGuard(home: DogHousehold): DogGround["certifies"] | null {
  const origin=home.home, tile=tileForPosition(origin.x,origin.z,13);
  const grid={minX:-10,minZ:-10,width:20,depth:20};
  const t=rebuildNaturalSurface(tile,buildTile(tile,{terrainOnly:true}).terrain);
  if(!t.replaced)return null;
  const grades=dogTerrainGradeCells(origin,grid,tile,{positions:t.geometry.positions,
    indices:t.geometry.indices,surfaceVertices:t.surfaceVertices});
  if(!grades)return null;
  const units=sourceUnitsPerMetreAt(origin.z);
  return (a,b,radius)=>{
    if(![a.x,a.z,b.x,b.z,radius].every(Number.isFinite)||!(radius>0&&radius<=.6))return false;
    const x=wrapSourceX(a.x-origin.x)/units.x, u=wrapSourceX(b.x-origin.x)/units.x,
      z=(a.z-origin.z)/units.z,v=(b.z-origin.z)/units.z,pad=radius+.005;
    const lx=Math.ceil(Math.min(x,u)-pad)-1-grid.minX,hx=Math.floor(Math.max(x,u)+pad)-grid.minX,
      lz=Math.ceil(Math.min(z,v)-pad)-1-grid.minZ,hz=Math.floor(Math.max(z,v)+pad)-grid.minZ;
    if(lx<0||lz<0||hx>=grid.width||hz>=grid.depth)return false;
    for(let j=lz;j<=hz;j++)for(let i=lx;i<=hx;i++){
      const grade=grades[j*grid.width+i];
      if(grade===null||!Number.isFinite(grade)||grade>DOG_MAX_GRADE)return false;
    }
    return true;
  };
}
