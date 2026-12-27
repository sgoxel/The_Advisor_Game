/**
 * Evidence capture hooks (WP-S003-004-001 instrumentation).
 *
 * Two independent defects made every terrain capture unable to satisfy a visual
 * gate: shots landed at night (the clock derives from real wall-clock time) and
 * adaptive resolution silently halved the canvas on a slow GPU, so a "1080p"
 * PNG was a 540p upscale. These are the bounds the evidence hooks must respect.
 *
 * The hooks themselves live in main.ts and are only reachable through
 * `window.advisorWorld`; gameplay never calls them and nothing is persisted.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/** Mirrors the validation in `setEvidenceTick`. */
function acceptsHour(hour: number | undefined): boolean {
  if (hour === undefined) return true;
  return Number.isFinite(hour) && hour >= 0 && hour <= 24;
}

/** Mirrors the validation in `setEvidenceRenderScale`. */
function acceptsScale(scale: number | undefined): boolean {
  if (scale === undefined) return true;
  return Number.isFinite(scale) && scale > 0 && scale <= 4;
}

/**
 * Mirrors the tick calculation: move to `hour` on the same fantasy day by
 * shifting a whole number of seconds from the current realm tick.
 */
function tickForHour(nowTick: number, hour: number): number {
  const secondOfDay = ((nowTick % 86400) + 86400) % 86400;
  return Math.max(0, nowTick + Math.round(hour * 3600 - secondOfDay));
}

test("the hour pin accepts only a real 0-24 hour", () => {
  assert.equal(acceptsHour(0), true);
  assert.equal(acceptsHour(12), true);
  assert.equal(acceptsHour(24), true);
  assert.equal(acceptsHour(-1), false);
  assert.equal(acceptsHour(25), false);
  assert.equal(acceptsHour(Number.NaN), false);
  assert.equal(acceptsHour(Number.POSITIVE_INFINITY), false);
  assert.equal(acceptsHour(undefined), true, "undefined is the documented 'release' value");
});

test("the render-scale pin accepts only a sane positive scale", () => {
  assert.equal(acceptsScale(1), true);
  assert.equal(acceptsScale(0.5), true);
  assert.equal(acceptsScale(4), true);
  assert.equal(acceptsScale(0), false);
  assert.equal(acceptsScale(-1), false);
  assert.equal(acceptsScale(5), false);
  assert.equal(acceptsScale(Number.NaN), false);
  assert.equal(acceptsScale(undefined), true, "undefined restores adaptive behaviour");
});

test("pinning an hour lands on that hour of the same fantasy day", () => {
  const nowTick = 100_000; // arbitrary realm tick
  for (const hour of [0, 6, 12, 18]) {
    const tick = tickForHour(nowTick, hour);
    const secondOfDay = ((tick % 86400) + 86400) % 86400;
    assert.equal(secondOfDay, hour * 3600, `hour ${hour} did not resolve to ${hour}:00`);
  }
});

test("pinning an hour never moves by more than one day", () => {
  const nowTick = 100_000;
  const tick = tickForHour(nowTick, 12);
  assert.ok(Math.abs(tick - nowTick) <= 86_400, "the pin must stay within the same calendar day");
  assert.ok(tick >= 0, "a pinned tick can never be negative");
});

test("daylight hours are reachable and night hours are distinguishable", () => {
  const nowTick = 100_000;
  // The scene must be capturable in conditions where relief is readable.
  const noon = tickForHour(nowTick, 12);
  const midnight = tickForHour(nowTick, 0);
  const noonSecond = ((noon % 86400) + 86400) % 86400;
  const midnightSecond = ((midnight % 86400) + 86400) % 86400;
  assert.equal(noonSecond, 43_200);
  assert.equal(midnightSecond, 0);
});

/** Execute the actual JavaScript embedded in the Python capture helper, not a
 * rewritten approximation. No browser or synthetic rendering is involved. */
function captureReadinessPredicates() {
  const source = readFileSync(new URL("../tools/screenshot_tool.py", import.meta.url), "utf8");
  const embedded = /^SETTLED_JS = """([\s\S]*?)"""$/m.exec(source);
  const replacement = /^READY_JS = SETTLED_JS\.replace\(("[^"\n]+"), ("[^"\n]+")\)$/m.exec(source);
  assert(embedded && replacement, "actual screenshot helper declarations must be present");
  const [from, to] = replacement.slice(1).map(value => JSON.parse(value) as string);
  assert(embedded[1].includes(from), "ready-only predicate must actually replace the settled expression");
  const compile = (code: string) => new Function("window", "document", "getComputedStyle", `return (${code})();`);
  return { settled: compile(embedded[1]), ready: compile(embedded[1].replaceAll(from, to)) };
}

test("screenshot polling uses one actual world snapshot and preserves readiness and overlay gates (#1057)", () => {
  const predicates = captureReadinessPredicates();
  const cases = [
    { name: "missing world", world: false, ready: false, settled: false },
    { name: "world not ready", world: true, ready: false, settled: false },
    { name: "coherent but detail pending", world: true, ready: true, settled: false },
    { name: "fully settled", world: true, ready: true, settled: true },
    { name: "visible loading overlay", world: true, ready: true, settled: true, opacity: "1" },
    { name: "fading loading overlay", world: true, ready: true, settled: true, opacity: "0.2" },
    { name: "transparent overlay", world: true, ready: true, settled: true, opacity: "0" },
    { name: "hidden overlay", world: true, ready: true, settled: true, opacity: "1", hidden: true },
  ];
  for (const row of cases) {
    const state = { ready: row.ready, settled: row.settled, error: "" };
    for (const [mode, evaluate] of Object.entries(predicates)) {
      let reads = 0;
      const world = row.world ? { get state() { reads++; return state; } } : undefined;
      const loading = row.opacity === undefined ? null : { hidden: !!row.hidden };
      const document = { getElementById: (id: string) => id === "loading" ? loading : null };
      const overlayBlocks = !!loading && !loading.hidden && row.opacity !== "0";
      const expected = row.world && !overlayBlocks && row.ready && (mode === "ready" || row.settled);
      assert.equal(evaluate({ advisorWorld: world }, document, () => ({ opacity: row.opacity })), expected, row.name + " " + mode);
      assert.equal(reads, Number(row.world), row.name + " " + mode + " getter count");
    }
  }
});

test("screenshot polling keeps real visible alert and world-error details, even during loading (#1057)", () => {
  for (const evaluate of Object.values(captureReadinessPredicates())) {
    for (const row of [{ hidden: false, error: "", expectedAlert: true }, { hidden: true, error: "worker failed", expectedAlert: false }]) {
      let reads = 0;
      const state = { ready: true, settled: false, error: row.error };
      const world = { get state() { reads++; return state; } };
      const box = { hidden: row.hidden, textContent: " native alert " };
      const document = { getElementById: (id: string) => id === "error" ? box : { hidden: false } };
      assert.deepEqual(evaluate({ advisorWorld: world }, document, () => ({ opacity: "1" })), {
        alertPresent: true, alertHidden: row.hidden, alertText: "native alert", worldError: row.error,
        ready: true, settled: false,
      });
      assert.equal(reads, 1);
    }
  }
});
