/** Evidence sessions and durable movement writes are mutually exclusive.
 * This state belongs to the document, not the stored campaign. A successful
 * pin is sticky after release; only a confirmed durable write bars a later pin.
 */
export type EvidenceClockState = {
  /** True once any pin has been requested. Sticky by design: releasing a pin does
   * not un-photograph the session, so saving must stay off. */
  used: boolean;
  durableWrite?: true;
};

export const initialEvidenceClock: EvidenceClockState = { used: false };

/** Apply one setEvidenceTick call. `hour === undefined` releases the pin. */
export function applyEvidencePin(
  state: EvidenceClockState,
  hour: number | undefined,
): EvidenceClockState {
  if (hour === undefined || state.durableWrite) return state;
  if (!Number.isFinite(hour) || hour < 0 || hour > 24) return state;
  return { used: true };
}

/** Whether a durable movement checkpoint may be written in this session. */
export function evidenceAllowsSave(state: EvidenceClockState): boolean {
  return !state.used;
}

export function evidenceAllowsPin(state: EvidenceClockState): boolean {
  return !state.durableWrite;
}

type DurableSaveResult = "saved" | "unchanged" | "refused";

/** Recheck at the actual synchronous write boundary, not when a writer is armed. */
export function runEvidenceSafeSave(
  state: EvidenceClockState,
  save: () => DurableSaveResult,
): { state: EvidenceClockState; result: DurableSaveResult | "blocked" } {
  if (!evidenceAllowsSave(state)) return { state, result: "blocked" };
  const result = save();
  return { state: result === "saved" ? { ...state, durableWrite: true } : state, result };
}
