import { sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { wrapSourceX } from "./planet.ts";

interface RiverSpan {
  readonly ax: number;
  readonly az: number;
  readonly bx: number;
  readonly bz: number;
  readonly width: number;
}

/** Near one unambiguous straight bank, return inward distance in physical metres.
 * Only consume the already indexed local spans; never discover new river terrain.
 * Endcaps/confluences need a separate outer-union topology proof and fall back. */
export function riverShoreInwardM(
  x: number, z: number, waterKind: string, gentleUnmodifiedBank: boolean,
  localSpans: readonly RiverSpan[],
): number | null {
  if (waterKind !== "river" || !gentleUnmodifiedBank || !Number.isFinite(x) || !Number.isFinite(z)) return null;
  let edge: { inward: number; nx: number; nz: number } | null = null;
  for (const span of localSpans) {
    const dx = wrapSourceX(span.bx - span.ax), dz = span.bz - span.az;
    const qx = wrapSourceX(x - span.ax), qz = z - span.az;
    const len2 = dx * dx + dz * dz;
    if (!Number.isFinite(len2) || len2 <= 0 || !Number.isFinite(span.width) || span.width <= 0) continue;
    const t = (qx * dx + qz * dz) / len2;
    const clamped = Math.max(0, Math.min(1, t));
    const ox = qx - dx * clamped, oz = qz - dz * clamped;
    if (ox * ox + oz * oz > span.width * span.width) continue;
    const len = Math.sqrt(len2), nx = -dz / len, nz = dx / len;
    // Decline overlapping capsules and the endpoint neighbourhood.
    const endBuffer = span.width / len;
    if (edge || t <= endBuffer || t >= 1 - endBuffer) return null;
    edge = { inward: Math.max(0, span.width - Math.abs(qx * nx + qz * nz)), nx, nz };
  }
  if (!edge) return null;
  const units = sourceUnitsPerMetreAt(z);
  // Convert the line's normal gradient into physical space, not its vector
  // length; equirectangular east and south scales differ with latitude.
  return edge.inward / Math.hypot(edge.nx * units.x, edge.nz * units.z);
}
