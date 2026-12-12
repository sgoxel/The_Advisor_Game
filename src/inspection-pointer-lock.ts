// Isolate the asynchronous browser lifecycle from map and campaign controls.
export type InspectionExit = 'previous-map' | 'inspect-location';
export type InspectionLockPhase = 'map' | 'requesting' | 'immersive' | 'paused' | 'draining';
type Port = {
  owns(): boolean;
  request(): Promise<void> | void;
  release(): void;
  began(): void;
  finished(destination: InspectionExit): void;
  failed(): void;
  resumed?(): void;
};

export function createInspectionLock(port: Port) {
  let phase: InspectionLockPhase = 'map', token = 0;
  let needsBrowserResult = false;
  let cancelled = false, resuming = false;
  const reportFailure = () => {
    if (resuming) {
      resuming = false;
      port.finished('inspect-location');
    } else port.failed();
  };
  const drain = () => {
    if (port.owns()) { port.release(); return; }
    if (!needsBrowserResult) phase = 'map';
  };
  function requestLock(resume: boolean): boolean {
    if (phase !== (resume ? 'paused' : 'map') || port.owns()) return false;
    resuming = resume;
    phase = 'requesting';
    needsBrowserResult = true;
    cancelled = false;
    const id = ++token;
    const rejected = () => {
      if (token !== id) return;
      needsBrowserResult = false;
      if (phase === 'draining') { drain(); return; }
      if (phase !== 'requesting') return;
      phase = 'map';
      reportFailure();
    };
    try {
      // Promise fulfillment is not proof that this canvas owns the pointer.
      // Legacy void API and modern promises both converge via change/error.
      const result = port.request();
      if (result) void result.catch(rejected);
    } catch {
      rejected();
    }
    return true;
  }
  return {
    get phase() { return phase; },
    attempt: () => requestLock(false),
    pause(): boolean {
      if (phase !== 'immersive' || !port.owns()) return false;
      phase = 'paused';
      port.release();
      return true;
    },
    resume: () => requestLock(true),
    change(): void {
      const owned = port.owns();
      if (phase === 'draining') {
        if (owned) {
          // Cancellation can precede the old browser grant. Never enter the
          // view from that grant; release it and wait for the unlocked event.
          needsBrowserResult = false;
          port.release();
        } else if (!needsBrowserResult) phase = 'map';
        return;
      }
      if (phase === 'requesting' && owned && !cancelled) {
        phase = 'immersive';
        needsBrowserResult = false;
        if (resuming) { resuming = false; port.resumed?.(); }
        else port.began();
      } else if (phase === 'immersive' && !owned) {
        phase = 'map';
        port.finished('previous-map');
      }
    },
    error(): void {
      if (phase !== 'requesting' && phase !== 'draining') return;
      needsBrowserResult = false;
      if (phase === 'draining') { drain(); return; }
      phase = 'map';
      reportFailure();
    },
    leave(destination: InspectionExit): void {
      if (phase === 'requesting') {
        cancelled = true;
        phase = 'draining';
        if (resuming) { resuming = false; port.finished(destination); }
        // Do not allow a second request before the original browser outcome.
        if (port.owns()) {
          needsBrowserResult = false;
          port.release();
        }
        return;
      }
      if (phase !== 'immersive' && phase !== 'paused') return;
      phase = 'draining';
      needsBrowserResult = false;
      port.finished(destination);
      drain();
    },
  };
}
