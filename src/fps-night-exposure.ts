import type { NearSkyCelestial } from "./near-sky-celestial.ts";

const smoothUnit = (v: number) => {
  const t = Math.max(0, Math.min(1, v));
  return t * t * (3 - 2 * t);
};

export type FpsNightExposure = {
  floor: number;
  moon: [number, number, number];
};

/** Presentation only. Stars do not light the ground. The moon term is
 * multiplied by the actual terrain shadow receiver, not by sky brightness.
 * Apply only at the perspective inspection camera. */
export function fpsNightExposure(active: boolean, daylight: number,
    caster: NearSkyCelestial, liveIntensity: number): FpsNightExposure {
  if (!active) return {floor: 1, moon: [0, 0, 0]};
  const twilight = 1 - smoothUnit((daylight - .13) / .22);
  const sunRelease = caster.kind === "sun" ? 1 - smoothUnit(caster.strength / .30) : 1;
  const floor = 1 - .52 * twilight * sunRelease;
  const amount = caster.kind === "moon" ? smoothUnit(liveIntensity / .22) : 0;
  return {floor, moon: [.60 * amount, .88 * amount, 1.13 * amount]};
}
