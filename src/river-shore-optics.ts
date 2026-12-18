import { CANONICAL_METRES_PER_SOURCE_UNIT, SOURCE_PRESENTATION_WIDTH, wrapSourceX } from "./planet.ts";

const turn = Math.PI * 2;
const units = CANONICAL_METRES_PER_SOURCE_UNIT;
const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
const wrapPhase = (wavelengthM: number) => turn * Math.round(SOURCE_PRESENTATION_WIDTH * units / wavelengthM) / SOURCE_PRESENTATION_WIDTH;

export function riverShoreSeedPhase(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return (h >>> 0) / 0x100000000 * turn;
}

/** Continuous world-space fade width. Integer X cycles across the source world
 * preserve wrap continuity; tile index, camera and simulation time are irrelevant. */
export function riverShoreWidthM(x: number, z: number, seedPhase: number): number {
  const sx = wrapSourceX(x);
  const broad = sx * wrapPhase(19) + z * units * .31 + seedPhase;
  const fine = sx * wrapPhase(8.7) - z * units * .59 - seedPhase * .6;
  return 1.16 + .28 * Math.sin(broad + .58 * Math.sin(fine)) +
    .12 * Math.sin(fine + .32 * Math.sin(broad));
}

/** Presentation-only bed contribution. The caller owns canonical wet status,
 * engineering exclusions, and the distance inward from the existing bank. */
export function riverShoreBedMix(
  insideBankM: number, bedDepthM: number, widthM: number, eligible: boolean,
): number {
  if (!eligible || !Number.isFinite(insideBankM) || !Number.isFinite(bedDepthM) ||
      !Number.isFinite(widthM) || insideBankM < 0 || widthM <= 0 || insideBankM >= widthM || bedDepthM < 0) return 0;
  const t = clamp01(insideBankM / widthM);
  return (1 - t * t * (3 - 2 * t)) * Math.exp(-2.5 * bedDepthM) * .85;
}
