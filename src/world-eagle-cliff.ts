import type { FinalSurface } from "./final-surface.ts";
import { sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { SOURCE_PRESENTATION_POLE_DISTANCE, sourceToLonLat, wrapSourceX, type CanonicalPosition } from "./planet.ts";
import { landformAt, landformCell } from "./wilderness-terrain.ts";
import { finalSurfaceAt } from "./world.ts";

type CliffPoint = Readonly<{ x: number; z: number; position: Readonly<CanonicalPosition> }>;
export type SeededEagleCliffCandidate = Readonly<{
  cliffId: string;
  openBearing: number;
  rim: CliffPoint;
  face: CliffPoint;
  foot: CliffPoint;
  reliefM: number;
}>;

const unreservedDry = (q: FinalSurface) =>
  q.water.kind === "none" && q.deckHeight === null && q.reservedUse === null
  && q.groundMaterialOwnerId === null && Number.isFinite(q.groundHeight);

/** Fixed formation address only, no visibility or exploratory territory search.
 * The rim is a terrain witness, not a flat eyrie, spawn or airspace certificate. */
export function seededEagleCliffForCell(xCell: number, zCell: number): SeededEagleCliffCandidate | null {
  if (!Number.isSafeInteger(xCell) || !Number.isSafeInteger(zCell)
    || Math.abs(zCell) >= SOURCE_PRESENTATION_POLE_DISTANCE / 256) return null;
  const form = landformCell(xCell, zCell);
  if (form?.kind !== "cliff") return null;
  const metric = sourceUnitsPerMetreAt(form.z), s = Math.sin(form.yaw), c = Math.cos(form.yaw);
  const probe = (distanceM: number) => {
    // Local cliff recipe rises in +b. The outward vector is -b, i.e. east=sin(yaw), north=cos(yaw).
    const x = wrapSourceX(form.x + distanceM * s * metric.x), z = form.z - distanceM * c * metric.z;
    if (landformAt(x, z)?.f.code !== form.code) return null;
    const q = finalSurfaceAt(x, z);
    if (!unreservedDry(q)) return null;
    const point = Object.freeze({ x, z, position: Object.freeze({ ...sourceToLonLat(x, z), elevation: q.groundHeight }) });
    return { q, point };
  };
  const rim = probe(-6), face = probe(0), foot = probe(6);
  if (!rim || !face || !foot || !rim.q.walkable || !foot.q.walkable || face.q.walkable
    || face.q.groundMaterial !== "Highlands" || rim.q.groundHeight <= face.q.groundHeight
    || face.q.groundHeight <= foot.q.groundHeight) return null;
  const reliefM = rim.q.groundHeight - foot.q.groundHeight;
  if (reliefM < 10) return null;
  return Object.freeze({ cliffId: form.code, openBearing: form.yaw,
    rim: rim.point, face: face.point, foot: foot.point, reliefM });
}
