const RADIANS_PER_SECOND = 1.24;
const TURN = Math.PI * 2;
const PERIOD_SECONDS = TURN / RADIANS_PER_SECOND;

/** A bounded phase for the shared foliage shader. Wrap only after whole turns. */
export function groundBillboardWindPhase(seconds: number): number {
  if (!Number.isFinite(seconds)) return 0;
  const offset = seconds % PERIOD_SECONDS;
  const phase = (offset < 0 ? offset + PERIOD_SECONDS : offset) * RADIANS_PER_SECOND;
  return phase >= TURN ? 0 : phase || 0;
}
