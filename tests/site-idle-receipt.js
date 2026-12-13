// First unchanged transition can still contain work for the previous frame's
// input change (e.g. ResizeObserver fires after the overlay's rAF callback).
// Beyond that one handoff, score every comparable transition, including any
// duplicate work later discarded by a real view change.
export function assessSiteIdle(frames, { minimumMs = 160, minimumTransitions = 3 } = {}) {
  let start = null, last = null, transitions = 0, witness = null;
  for (const frame of frames) {
    const equalInput = last && frame.ready && last.ready && frame.input === last.input;
    if (!equalInput) {
      start = null;
      transitions = 0;
    } else if (!start) {
      start = frame;
    } else {
      transitions++;
      if (frame.counters.some((counter, index) => counter !== last.counters[index])) {
        return { ok: false, reason: "stable-input-work", before: last, after: frame };
      }
      const ms = frame.at - start.at;
      if (ms >= minimumMs && transitions >= minimumTransitions) {
        witness = { from: start.at, to: frame.at, transitions, counters: frame.counters };
      }
    }
    last = frame;
  }
  return witness ? { ok: true, witness } : { ok: false, reason: "no-stable-window" };
}
