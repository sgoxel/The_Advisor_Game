/** Evidence clock versus durable campaign saves.
 *
 * A capture tool may pin Fantasy Time so a screenshot cannot land at night. That
 * pinned time must never be written into a durable campaign checkpoint: a later
 * player session would resume from a time that only existed for a photograph.
 *
 * The original guard refused the pin itself whenever the movement preview was
 * enabled. Because the movement preview is on by default, that disabled the clock
 * for every player and every tool, so no capture could pin time at all.
 *
 * Refusing the pin bought no extra safety over switching the save off: once the
 * durable save is disabled, no checkpoint written afterwards can contain the
 * evidence time. So the pin is always honoured and the save is suppressed for the
 * rest of the session, including after the pin is released.
 *
 * Decision only. The browser owns the save writer; no SEED, schedule or resident
 * fact reads this. */

export type EvidenceClockState = {
  /** True once any pin has been requested. Sticky by design: releasing a pin does
   * not un-photograph the session, so saving must stay off. */
  used: boolean;
};

export const initialEvidenceClock: EvidenceClockState = { used: false };

/** Apply one setEvidenceTick call. `hour === undefined` releases the pin. */
export function applyEvidencePin(
  state: EvidenceClockState,
  hour: number | undefined,
): EvidenceClockState {
  if (hour === undefined) return state;
  if (!Number.isFinite(hour) || hour < 0 || hour > 24) return state;
  return { used: true };
}

/** Whether a durable movement checkpoint may be written in this session. */
export function evidenceAllowsSave(state: EvidenceClockState): boolean {
  return !state.used;
}
