import { drainageSegmentsInBounds, type DrainageSegment } from "./hydrology.ts";
import { sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { greatCircleDistance, lonLatToSource, wrapSourceX, type LonLat } from "./planet.ts";

type Point = Readonly<{ x: number; z: number }>;
const e = 1e-9;
const area = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
const overlap = (a: number, b: number, c: number, d: number) =>
  Math.max(Math.min(a,b),Math.min(c,d)) <= Math.min(Math.max(a,b),Math.max(c,d)) + e;
const straddles = (a: number, b: number) => Math.min(a,b) <= e && Math.max(a,b) >= -e;

function pointDistance(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x, dz = b.z - a.z, length2 = dx * dx + dz * dz;
  const t = length2 > 0 ? Math.max(0, Math.min(1, ((p.x-a.x)*dx + (p.z-a.z)*dz) / length2)) : 0;
  return Math.hypot(p.x-a.x-dx*t, p.z-a.z-dz*t);
}
function distance(a: Point, b: Point, c: Point, d: Point) {
  if (overlap(a.x,b.x,c.x,d.x) && overlap(a.z,b.z,c.z,d.z)
    && straddles(area(a,b,c),area(a,b,d)) && straddles(area(c,d,a),area(c,d,b))) return 0;
  return Math.min(pointDistance(a,c,d),pointDistance(b,c,d),pointDistance(c,a,b),pointDistance(d,a,b));
}

/** Independent river-water veto, not a claim of dry ground elsewhere, legal
 * access, slope or collision clearance. Use a conservative source-space body
 * radius and test it against each actual channel capsule, not the wide bank
 * envelope returned by the index. Call only while certifying bounded routes. */
export function livestockClearsCanonicalRiver(from: LonLat, to: LonLat, radiusM: number) {
  if (!(radiusM > 0 && radiusM <= 1.5)
    || ![from.lon,from.lat,to.lon,to.lat].every(Number.isFinite)
    || Math.max(Math.abs(from.lon),Math.abs(to.lon)) > Math.PI
    || Math.max(Math.abs(from.lat),Math.abs(to.lat)) >= Math.PI / 2 - .01
    || !(greatCircleDistance(from,to) <= 26)) return false;
  const original = lonLatToSource(from.lon,from.lat), target = lonLatToSource(to.lon,to.lat);
  const spanX = wrapSourceX(target.x - original.x), spanZ = target.z - original.z,
    gx = wrapSourceX(original.x + spanX / 2), gz = (original.z + target.z) / 2,
    a = { x: -spanX / 2, z: -spanZ / 2 }, b = { x: spanX / 2, z: spanZ / 2 };
  const body = radiusM + .005, northSouthPad = body * sourceUnitsPerMetreAt(gz).z;
  const pad = body * Math.max(sourceUnitsPerMetreAt(Math.min(original.z,target.z)-northSouthPad).x,
    sourceUnitsPerMetreAt(Math.max(original.z,target.z)+northSouthPad).x);
  const hx = Math.abs(spanX) / 2 + pad, hz = Math.abs(spanZ) / 2 + pad,
    // Every intersected index bucket owns a corner of this short swept box.
    // Query a covering square from each corner so bucket boundaries cannot
    // discard a channel relevant to a nearby, different bucket.
    halfQuery = Math.hypot(hx,hz) * 2 + e;
  if (!(halfQuery > 0 && halfQuery <= 8)) return false;
  const candidates = new Map<string, DrainageSegment>();
  for (const x of [gx-hx,gx+hx]) for (const z of [gz-hz,gz+hz]) {
    for (const segment of drainageSegmentsInBounds(wrapSourceX(x)-halfQuery,z-halfQuery,halfQuery*2)) {
      candidates.set(segment.code,segment);
      if (candidates.size > 128) return false;
    }
  }
  for (const s of candidates.values()) {
    const c = { x:wrapSourceX(s.ax-gx), z:s.az-gz },
      d = { x:c.x+wrapSourceX(s.bx-s.ax), z:s.bz-gz };
    if (distance(a,b,c,d) <= s.width + pad + e) return false;
  }
  return true;
}
