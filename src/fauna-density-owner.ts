import {
  CANONICAL_PLANET_RADIUS, canonicalCell, cubeFaceToUnit, greatCircleDistance, lonLatToUnit, unitToLonLat,
  type CubeCell, type CubeFace, type LonLat, type Unit,
} from "./planet.ts";

/** One shared wild-fauna target; does not increase livestock or predators. */
export const FAUNA_GROUPS_PER_KM2 = 50;
/** Reuse the existing gazelle owners and four existing L12 rabbit children. */
export const FAUNA_DENSITY_CELL_LEVEL = 11;
export const FAUNA_DENSITY_VERSION = "fauna-density-v1";
const GRID = 7;
const GAP_M = 4;
const MAX_NEW_RADIUS_M = 30;
const MAX_LEGACY_GROUPS = 256;
const MAX_LEGACY_FOOTPRINTS = 32;
const MAX_NEAR_M = 256;
const MAX_NEAR_VISITS = 512;
const MAX_NEAR_CELLS = 64;
const SCALE = CANONICAL_PLANET_RADIUS;
const FACES = [0, 1, 2, 3, 4, 5] as const;
const COMMON_SPECIES = [
  "rabbit", "gazelle", "duck", "frog", "pigeon",
] as const;
export type DensitySpecies = typeof COMMON_SPECIES[number];
export type DensityCellIndex = Pick<CubeCell, "face" | "level" | "u" | "v">;
export type FaunaDensityCandidate = Readonly<{ id: string; anchor: LonLat; cell: Readonly<CubeCell>; slot: number }>;
export type DensityFootprint = Readonly<{ position: LonLat; radiusM: number }>;
/** Existing ID/anchor never changes; neighbours are included for collision only.
 * Provide occupied envelopes (body and service/movement paths), not camera meshes. */
export type LegacyFaunaGroup = Readonly<{ id: string; anchor: LonLat; footprints: readonly DensityFootprint[] }>;
/** A World factory certifies habitat, real asset entitlement (where applicable),
 * terrain and the whole body/route outside forbidden roads and reservations.
 * Its complete footprint must fit the circumscribed radius around the candidate. */
export type ResolvedDensityGroup<T> = Readonly<{
  species: DensitySpecies;
  footprintM: number;
  memberCount: number;
  group: T;
}>;
export type AllocatedDensityGroup<T> = FaunaDensityCandidate & ResolvedDensityGroup<T>;

type CellBounds = { u0: number; u1: number; v0: number; v1: number };

function bounds(c: DensityCellIndex): CellBounds {
  const n = 2 ** c.level;
  if (!Number.isInteger(c.level) || c.level < 0 || c.level > 24 || !FACES.includes(c.face)
      || !Number.isInteger(c.u) || !Number.isInteger(c.v) || c.u < 0 || c.u >= n || c.v < 0 || c.v >= n) {
    throw new RangeError("Invalid canonical fauna cell");
  }
  return { u0: 2 * c.u / n - 1, u1: 2 * (c.u + 1) / n - 1,
    v0: 2 * c.v / n - 1, v1: 2 * (c.v + 1) / n - 1 };
}

function validPoint(p: LonLat): boolean {
  return !!p && Number.isFinite(p.lon) && Number.isFinite(p.lat) && Math.abs(p.lat) <= Math.PI / 2;
}
function point(face: CubeFace, u: number, v: number): LonLat {
  return unitToLonLat(cubeFaceToUnit(face, u, v));
}
function address(point: LonLat, seed: string, foundation: string): CubeCell {
  return canonicalCell(point.lon, point.lat, FAUNA_DENSITY_CELL_LEVEL, seed, foundation);
}
function hash(key: string): number {
  let n = 2166136261;
  for (let i = 0; i < key.length; i++) n = Math.imul(n ^ key.charCodeAt(i), 16777619);
  n = Math.imul(n ^ (n >>> 16), 0x85ebca6b);
  n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35);
  return (n ^ (n >>> 16)) >>> 0;
}
const random01 = (key: string) => hash(key) / 4294967296;

/** Exact spherical solid angle of a gnomonic cube rectangle, times R².
 * Using one quota for every cube cell would overcrowd the smaller corners. */
export function faunaDensityCellAreaM2(cell: DensityCellIndex): number {
  const {u0, u1, v0, v1} = bounds(cell);
  const omega = (u: number, v: number) => Math.atan2(u * v, Math.hypot(1, u, v));
  return SCALE ** 2 * (omega(u1, v1) - omega(u0, v1) - omega(u1, v0) + omega(u0, v0));
}

export function faunaDensityTarget(cell: CubeCell): number {
  if (cell.level !== FAUNA_DENSITY_CELL_LEVEL) throw new RangeError("Wrong fauna density owner level");
  const quota = faunaDensityCellAreaM2(cell) * FAUNA_GROUPS_PER_KM2 / 1e6, base = Math.floor(quota);
  return base + Number(random01(`${cell.id}/${FAUNA_DENSITY_VERSION}/RESIDUAL`) < quota - base);
}

const cross = (a: Unit, b: Unit): Unit =>
  [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Unit, b: Unit) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function inwardClearance(face: CubeFace, b: CellBounds, anchor: LonLat): number {
  const corners = [[b.u0, b.v0], [b.u1, b.v0], [b.u1, b.v1], [b.u0, b.v1]]
    .map(([u, v]) => cubeFaceToUnit(face, u, v));
  const ray = lonLatToUnit(anchor.lon, anchor.lat);
  return Math.min(...corners.map((a, i) => {
    const n = cross(a, corners[(i + 1) % corners.length]);
    return SCALE * Math.asin(Math.min(1, Math.abs(dot(n, ray)) / Math.hypot(...n)));
  }));
}

function sameLegacy(a: LegacyFaunaGroup, b: LegacyFaunaGroup): boolean {
  return greatCircleDistance(a.anchor, b.anchor) < 1e-5 && a.footprints.length === b.footprints.length &&
    a.footprints.every((p, i) => p.radiusM === b.footprints[i].radiusM &&
      greatCircleDistance(p.position, b.footprints[i].position) < 1e-5);
}

/** Resolves one fixed cell. Observer position, time, LOD, and visit order
 * are deliberately not inputs to allocation. The World caller must supply
 * all relevant old groups, including neighbour footprints that touch this
 * owner. Existing groups over quota are retained; unsuitable cells stay empty.
 * New envelopes never cross the owner's boundary (includes half the gap),
 * making independently resolved neighbouring new groups mutually separated. */
export function resolveFaunaDensityCell<T>(
  seed: string,
  foundation: string,
  index: DensityCellIndex,
  legacy: readonly LegacyFaunaGroup[],
  tryGroup: (candidate: FaunaDensityCandidate) => ResolvedDensityGroup<T> | null,
) {
  if (!seed || !foundation || index.level !== FAUNA_DENSITY_CELL_LEVEL) throw new RangeError("Invalid fauna owner");
  const b = bounds(index);
  const cell = Object.freeze(address(point(index.face, (b.u0 + b.u1) / 2, (b.v0 + b.v1) / 2), seed, foundation));
  const areaM2 = faunaDensityCellAreaM2(cell), target = faunaDensityTarget(cell);
  const key = `${cell.id}/${FAUNA_DENSITY_VERSION}`;
  const occupied = new Map<string, LegacyFaunaGroup>();
  const added: AllocatedDensityGroup<T>[] = [];
  let attempts = 0;
  const owned = () => [...occupied.values()].filter(g => address(g.anchor, seed, foundation).id === cell.id);
  const result = (status: "ready" | "invalid-legacy") => {
    // No population assertion when a caller supplied contradictory occupancy.
    const existingGroups = status === "ready" ? owned().length : null;
    const actualGroups = existingGroups === null ? null : existingGroups + added.length;
    return Object.freeze({ cell, areaM2, target, attempts, status, existingGroups, actualGroups,
      actualGroupsPerKm2: actualGroups === null ? null : actualGroups * 1e6 / areaM2,
      added: Object.freeze(added) });
  };
  if (legacy.length > MAX_LEGACY_GROUPS) return result("invalid-legacy");
  for (const old of legacy) {
    if (!old?.id || !validPoint(old.anchor) || !Array.isArray(old.footprints)
      || !old.footprints.length || old.footprints.length > MAX_LEGACY_FOOTPRINTS ||
      !old.footprints.every(f => !!f && validPoint(f.position) && Number.isFinite(f.radiusM) && f.radiusM > 0)) {
      return result("invalid-legacy");
    }
    const prior = occupied.get(old.id);
    if (prior && !sameLegacy(prior, old)) return result("invalid-legacy");
    occupied.set(old.id, old);
  }
  const needed = target - owned().length;
  if (needed <= 0) return result("ready");

  const footprints = [...occupied.values()].flatMap(g => [...g.footprints]);
  const slots = Array.from({ length: GRID * GRID }, (_, slot) => ({ slot, rank: hash(`${key}/${slot}/RANK`) }))
    .sort((a, b) => a.rank - b.rank || a.slot - b.slot);
  const nearOccupied = (anchor: LonLat, radiusM: number) =>
    footprints.some(q => greatCircleDistance(anchor, q.position) < radiusM + q.radiusM + GAP_M);

  for (const {slot} of slots) {
    if (added.length >= needed) break;
    const id = `${key}/GROUP/${slot}`, col = slot % GRID, row = Math.floor(slot / GRID);
    const u = b.u0 + (b.u1 - b.u0) * (col + .2 + .6 * random01(`${id}/U`)) / GRID;
    const v = b.v0 + (b.v1 - b.v0) * (row + .2 + .6 * random01(`${id}/V`)) / GRID;
    const anchor = Object.freeze(point(cell.face, u, v));
    if (occupied.has(id) || nearOccupied(anchor, 0)) continue;
    const cap = Math.min(MAX_NEW_RADIUS_M, inwardClearance(cell.face, b, anchor) - GAP_M / 2);
    if (cap <= 0) continue;
    const candidate = Object.freeze({id, anchor, cell, slot});
    attempts++;
    const built = tryGroup(candidate);
    if (!built || !COMMON_SPECIES.includes(built.species) || !Number.isSafeInteger(built.memberCount)
      || built.memberCount < 2 || !Number.isFinite(built.footprintM) || built.footprintM <= 0
      || built.footprintM > cap || nearOccupied(anchor, built.footprintM) || built.group == null) continue;
    added.push(Object.freeze({...candidate, species: built.species, footprintM: built.footprintM, memberCount: built.memberCount, group: built.group}));
    footprints.push({ position: anchor, radiusM: built.footprintM });
  }
  return result("ready");
}

/** Bounded interest lookup only: this does not choose animal locations.
 * Recursive caps also cross cube faces and longitude wraps without duplicates.
 * Overflow throws instead of returning a partial geometry ownership list. */
export function faunaDensityCellsNear(focus: LonLat, radiusM: number, seed: string, foundation: string): readonly CubeCell[] {
  if (!validPoint(focus) || !Number.isFinite(radiusM) || radiusM < 0 || radiusM > MAX_NEAR_M || !seed || !foundation) {
    throw new RangeError("Invalid fauna density interest query");
  }
  let visits = 0;
  const out: CubeCell[] = [];
  function collect(c: DensityCellIndex) {
    if (++visits > MAX_NEAR_VISITS) throw new RangeError("Fauna interest traversal over budget");
    const {u0,u1,v0,v1} = bounds(c), center = point(c.face, (u0 + u1) / 2, (v0 + v1) / 2);
    const cap = Math.max(...[[u0,v0],[u1,v0],[u1,v1],[u0,v1]]
      .map(([u,v]) => greatCircleDistance(center, point(c.face, u, v))));
    if (greatCircleDistance(center, focus) > cap + radiusM + 1e-5) return;
    if (c.level === FAUNA_DENSITY_CELL_LEVEL) {
      if (out.length >= MAX_NEAR_CELLS) throw new RangeError("Fauna interest cell count over budget");
      out.push(address(center, seed, foundation));
    } else for (let dv = 0; dv < 2; dv++) for (let du = 0; du < 2; du++) {
      collect({face:c.face, level:c.level + 1, u:2*c.u + du, v:2*c.v + dv});
    }
  }
  for (const face of FACES) collect({face, level:0, u:0, v:0});
  return out;
}
