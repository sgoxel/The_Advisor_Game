/** Shared breeze animation for every GPU foliage surface.
 *
 * The wind is a pure function of real elapsed seconds, so it must be continuous:
 * the shader takes a phase angle and evaluates `sin(phase + perPlantPhase)`. The
 * previous billboard implementation instead passed `time % 600` and multiplied by
 * 1.24 rad/s inside the shader, which jumps at the wrap: 600 s * 1.24 = 744 rad,
 * and 744 mod 2pi = 2.58 rad, so every ten minutes every blade and shrub snapped
 * about 148 degrees of travel in one frame.
 *
 * Wrapping the ANGLE instead of the time keeps the motion continuous by
 * construction, because sin is periodic in 2pi: the value at the wrap equals the
 * value just before it. Nothing about the seeded per-plant phase or the picture
 * changes; only the discontinuity is removed.
 *
 * This is presentation only and never a world input: no SEED fact, schedule,
 * resident or route reads it. */

/** Angular speed of the breeze, in radians per real second. Unchanged from the
 * shipped billboard shader so the visible motion keeps its approved pace. */
export const WIND_ANGULAR_RATE = 1.24;

const TAU = Math.PI * 2;

/** Wind phase in [0, 2pi) for a given elapsed real time in seconds.
 *
 * Computed with a single fractional-turn reduction so the result is exactly
 * periodic: `windPhase(0)` and `windPhase(t)` for any whole number of wind
 * periods agree, and no input can produce an out-of-range or non-finite angle. */
export function windPhase(seconds: number, rate: number = WIND_ANGULAR_RATE): number {
  if (!Number.isFinite(seconds) || !Number.isFinite(rate) || rate <= 0) return 0;
  const turns = (seconds * rate) / TAU;
  // A -0 or a tiny negative input must yield 0, never 2pi.
  const fraction = turns - Math.floor(turns);
  return fraction < 1 ? fraction * TAU : 0;
}

/** The visible tip displacement a shader computes for one plant, in the same
 * units the shader uses. Extracted so a test can assert continuity of the actual
 * rendered offset rather than only of the angle. `perPlantPhase` is the seeded
 * per-plant offset (the shader's `vertex_normal.z`). */
export function windGust(phase: number, perPlantPhase: number, heightFraction: number): number {
  const reach = Math.max(0, Math.min(1, heightFraction));
  return Math.sin(phase + perPlantPhase) * reach * reach;
}

/** Old implementation, kept only so a regression test can prove it jumped. */
export function legacyWindGust(seconds: number, perPlantPhase: number, heightFraction: number): number {
  const reach = Math.max(0, Math.min(1, heightFraction));
  return Math.sin((seconds % 600) * WIND_ANGULAR_RATE + perPlantPhase) * reach * reach;
}
