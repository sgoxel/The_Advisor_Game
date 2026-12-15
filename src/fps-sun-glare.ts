import type { NearSkyCelestial } from "./near-sky-celestial.ts";

type Direction = Readonly<{ x: number; y: number; z: number }>;
const dot = (a: Direction, b: Direction) => a.x * b.x + a.y * b.y + a.z * b.z;
const cosine = (degrees: number) => Math.cos(degrees * Math.PI / 180);
const fadeIn = cosine(4), fadeOut = cosine(14), release = cosine(16);
const radius = Math.tan(7 * Math.PI / 180);

/** Local optical presentation only: leave the physical sun and its light alone. */
export function fpsSunGlare(active: boolean, caster: NearSkyCelestial | undefined,
  sun: Direction, forward: Direction, right: Direction, up: Direction,
  tanX: number, tanY: number, wasCapturing: boolean) {
  if (!active || caster?.kind !== "sun" || !(caster.strength > 0) || !(sun.y > 0) ||
      !(tanX > 0) || !(tanY > 0) || !Number.isFinite(tanX * tanY)) return;
  const z = dot(sun, forward);
  if (!(z > (wasCapturing ? release : fadeOut))) return;
  const x = dot(sun, right) / (z * tanX), y = dot(sun, up) / (z * tanY);
  if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) >= 1 || Math.abs(y) >= 1) return;
  const t = Math.min(1, Math.max(0, (z - fadeOut) / (fadeIn - fadeOut)));
  return { x, y, radiusX: radius / (z * tanX), radiusY: radius / (z * tanY),
    gain: .20 * Math.min(1, caster.strength) * t * t * (3 - 2 * t) };
}
