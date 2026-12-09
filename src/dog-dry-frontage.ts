import type { DogGround } from "./domestic-dog.ts";
import { drainageSegmentsInBounds } from "./hydrology.ts";
import { macroDryMainlandCap } from "./macro-geography.ts";
import { sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { CANONICAL_METRES_PER_SOURCE_UNIT, CANONICAL_PLANET_RADIUS, sourceToLonLat, wrapSourceX } from "./planet.ts";

/** Natural-water veto only, not legal access, grades, deck or collision proof.
 * Enclose the full guarded body sweep, not merely the sampled route stations.
 * The equatorial map metric bounds distance on the sphere throughout the box.
 * A bounded no-river query covers that same box (and its conservative bank pad).
 * Called during bounded lane construction, never per frame or per animal tick. */
export const dogVerifiedDryFrontage: DogGround["certifies"] = (from, to, radius) => {
  if (![from.x, from.z, to.x, to.z, radius].every(Number.isFinite) || !(radius > 0 && radius <= 1)) return false;
  const spanX = wrapSourceX(to.x - from.x), spanZ = to.z - from.z;
  const cx = wrapSourceX(from.x + spanX / 2), cz = (from.z + to.z) / 2, body = radius + .005;
  const padZ = body * sourceUnitsPerMetreAt(cz).z;
  const lowZ = Math.min(from.z, to.z) - padZ, highZ = Math.max(from.z, to.z) + padZ;
  if (Math.max(Math.abs(sourceToLonLat(cx, lowZ).lat), Math.abs(sourceToLonLat(cx, highZ).lat)) >= Math.PI / 2 - .01) return false;
  const padX = body * Math.max(sourceUnitsPerMetreAt(lowZ).x, sourceUnitsPerMetreAt(highZ).x);
  const halfX = Math.abs(spanX) / 2 + padX, halfZ = Math.abs(spanZ) / 2 + padZ;
  const halfSize = Math.max(halfX, halfZ), rad = Math.hypot(halfX, halfZ) * CANONICAL_METRES_PER_SOURCE_UNIT / CANONICAL_PLANET_RADIUS;
  if (!(halfSize > 0 && halfSize * 2 <= 2)) return false;
  return macroDryMainlandCap(sourceToLonLat(cx, cz), rad)
    && drainageSegmentsInBounds(cx - halfSize, cz - halfSize, halfSize * 2).length === 0;
};
