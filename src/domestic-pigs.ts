import type { TerrainClass } from "./climate.ts";
import { localDayIndex, localSecondOfDay } from "./clock.ts";
import { sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { sourceToLonLat, wrapSourceX } from "./planet.ts";
type Lease = Readonly<{ pastureId: string; farmsteadId: string; ownerId: string }>;
type Point = Readonly<{ x: number; z: number }>;
export type OwnedPigPasture = Lease & Readonly<{ centre: Point; yawRad: number; widthM: number; depthM: number }>;
type Rect = Readonly<{ minX: number; maxX: number; minZ: number; maxZ: number }>;
type Sample = Readonly<{ terrain: TerrainClass; elevation: number; grade: number; mudDepthM: number; clear: boolean }>;
export type PigStock = Lease & Readonly<{ penId: string; count: number }>;
export type PigEnclosure = Lease & Readonly<{
  id: string;
  /** Metres in the resolved pasture's local, rotated coordinates. */
  yard: Rect;
  sty: Rect;
  wallow: Rect;
}>;
type Surface = Readonly<{
  at: (point: Point) => Sample | null;
  /** Certify the *whole* swept segment from an authoritative occupancy/water snapshot.
   * Unknown, foreign, blocked, street, bridge, too steep or too deep anywhere means false.
   * Point samples alone are not sufficient and must not implement this certificate. */
  routeClear: (from: Point, to: Point, clearanceM: number) => boolean;
}>;
type Node = Point & Readonly<{ elevation: number; mudDepthM: number }>;
type Pig = Readonly<{ code: string; lane: readonly Node[]; rootIndex: number }>;
type Frame = Readonly<{ origin: Point; yaw: number; scale: Point; lon: number }>;
export type PigSounder = Readonly<{ code: string; frame: Frame; members: readonly Pig[] }>;

const terrains = new Set<TerrainClass>(["bare-earth", "temperate-forest", "grassland"]);
const maxGrade = Math.tan(12 * Math.PI / 180);
const clearance = 0.6, spacing = 2, maxDepth = 0.2, cycle = 240, morning = 7 * 3600, evening = 18 * 3600;
const digest = (value: string) => {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
  return hash >>> 0;
};
const valid = (r: Rect) => [r.minX, r.maxX, r.minZ, r.maxZ].every(Number.isFinite)
  && r.maxX > r.minX && r.maxZ > r.minZ;
const encloses = (outer: Rect, inner: Rect) => outer.minX <= inner.minX && outer.maxX >= inner.maxX
  && outer.minZ <= inner.minZ && outer.maxZ >= inner.maxZ;
const matches = (a: Lease, b: Lease) => a.pastureId === b.pastureId && a.farmsteadId === b.farmsteadId && a.ownerId === b.ownerId;

function toSource(frame: Frame, x: number, z: number): Point {
  const c = Math.cos(frame.yaw), s = Math.sin(frame.yaw);
  return { x: wrapSourceX(frame.origin.x + (x * c + z * s) * frame.scale.x),
    z: frame.origin.z + (-x * s + z * c) * frame.scale.z };
}

/** Admits an explicitly owned sounder; does not create a sty, assign stock, or search the map. */
export function pigSounderForPasture(p: OwnedPigPasture, pen: PigEnclosure | null, stock: PigStock | null,
  surface: Surface): PigSounder | null {
  if (!pen || !stock || !pen.id || !p.pastureId || !p.ownerId || !p.farmsteadId || !matches(p, pen)
    || !matches(p, stock) || stock.penId !== pen.id || !Number.isInteger(stock.count) || stock.count < 2 || stock.count > 6
    || ![p.centre.x, p.centre.z, p.yawRad, p.widthM, p.depthM].every(Number.isFinite) || p.widthM <= 0 || p.depthM <= 0) return null;
  const { yard, sty, wallow } = pen;
  const bounds = { minX: -p.widthM / 2, maxX: p.widthM / 2, minZ: -p.depthM / 2, maxZ: p.depthM / 2 };
  if (![yard, sty, wallow].every(valid) || !encloses(bounds, yard) || !encloses(yard, sty) || !encloses(yard, wallow)
    || sty.maxZ + 2 * clearance > wallow.minZ || sty.maxZ - sty.minZ < 2 * clearance
    || wallow.maxZ - wallow.minZ < 2 * clearance) return null;
  const left = Math.max(sty.minX, wallow.minX) + clearance, right = Math.min(sty.maxX, wallow.maxX) - clearance;
  const start = (sty.minZ + sty.maxZ) / 2, end = (wallow.minZ + wallow.maxZ) / 2;
  const distance = end - start;
  if (distance > 60 || right - left < 2 * Math.floor(stock.count / 2) * spacing) return null;
  const frame: Frame = { origin: { ...p.centre }, yaw: p.yawRad, scale: sourceUnitsPerMetreAt(p.centre.z),
    lon: sourceToLonLat(p.centre.x, p.centre.z).lon };
  const code = `${p.pastureId}/STOCK/PIG/${pen.id}`;
  const members: Pig[] = [];
  const rootZ = (sty.maxZ + wallow.minZ) / 2;
  for (let ordinal = 0; ordinal < stock.count; ordinal++) {
    const x = (left + right) / 2 + (ordinal % 2 ? -1 : 1) * Math.ceil(ordinal / 2) * spacing;
    // Fixed, bounded search-free lanes; sample every <= 0.5 m and check every swept span.
    const drySteps = Math.ceil((rootZ - start) * 2), wetSteps = Math.ceil((end - rootZ) * 2);
    const lane: Node[] = [];
    for (let i = 0; i <= drySteps + wetSteps; i++) {
      const z = i <= drySteps ? start + (rootZ - start) * i / drySteps
        : rootZ + (end - rootZ) * (i - drySteps) / wetSteps;
      const point = { x, z }, sample = surface.at(point), previous = lane.at(-1);
      if (!sample || !sample.clear || !terrains.has(sample.terrain) || !Number.isFinite(sample.elevation)
        || !(sample.grade >= 0 && sample.grade <= maxGrade) || !(sample.mudDepthM >= 0 && sample.mudDepthM <= maxDepth)
        || (z < wallow.minZ && sample.mudDepthM !== 0)
        || (previous && (Math.abs(previous.elevation - sample.elevation) > maxGrade * (z - previous.z)
          || !surface.routeClear(previous, point, clearance)))) return null;
      lane.push(Object.freeze({ ...point, elevation: sample.elevation, mudDepthM: sample.mudDepthM }));
    }
    if (lane.at(-1)!.mudDepthM <= 0) return null;
    members.push(Object.freeze({ code: `${code}/${ordinal + 1}`, lane: Object.freeze(lane), rootIndex: drySteps }));
  }
  return Object.freeze({ code, frame: Object.freeze({ ...frame, origin: Object.freeze(frame.origin), scale: Object.freeze(frame.scale) }),
    members: Object.freeze(members) });
}

/** Analytical schedule. Focus and render cadence are deliberately not inputs. */
export function pigsAt(sounder: PigSounder, tick: number) {
  if (!Number.isSafeInteger(tick) || tick < 0) throw new RangeError("Expected a non-negative Fantasy tick");
  const second = localSecondOfDay(tick, sounder.frame.lon), day = localDayIndex(tick, sounder.frame.lon);
  return sounder.members.map(({ code, lane, rootIndex }) => {
    const start = morning + digest(`${code}/SCHEDULE/${day}`) % 90;
    const elapsed = second - start, end = lane.length - 1;
    let action: "rest" | "walk" | "root" | "wallow" = "rest", returning = false;
    let index = 0;
    if (elapsed >= 0 && elapsed < Math.floor((evening - start) / cycle) * cycle) {
      const time = elapsed % cycle;
      if (time < 35) { action = "walk"; index = rootIndex * time / 35; }
      else if (time < 75) { action = "root"; index = rootIndex; }
      else if (time < 115) { action = "walk"; index = rootIndex + (end - rootIndex) * (time - 75) / 40; }
      else if (time < 150) { action = "wallow"; index = end; }
      else if (time < 225) { action = "walk"; index = end * (1 - (time - 150) / 75); returning = true; }
    }
    const i = Math.min(end - 1, Math.floor(index)), t = index - i, a = lane[i], b = lane[i + 1];
    const { x, z } = toSource(sounder.frame, a.x, a.z + (b.z - a.z) * t);
    return { code, action, bearing: Math.atan2(Math.sin(sounder.frame.yaw), -Math.cos(sounder.frame.yaw)) + (returning ? Math.PI : 0),
      position: { ...sourceToLonLat(x, z), elevation: a.elevation + (b.elevation - a.elevation) * t } };
  });
}
