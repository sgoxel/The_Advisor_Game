import test from "node:test";
import assert from "node:assert/strict";
import {
  WIND_ANGULAR_RATE, windPhase, windGust, legacyWindGust,
} from "../src/wind.ts";

const TAU = Math.PI * 2;

test("WP-S007-004-002 the breeze no longer snaps at the ten-minute wrap", () => {
  // The shipped billboard shader passed `time % 600` and multiplied by 1.24 rad/s
  // inside the shader. 600 s * 1.24 = 744 rad, and 744 mod 2pi = 2.58 rad, so every
  // blade jumped about 148 degrees of travel in a single frame. This test states
  // the old defect explicitly, then proves the fix, so the regression cannot return
  // unnoticed.
  const wrap = 600, before = wrap - 0.01, after = wrap + 0.01;
  for (const plantPhase of [0, 0.7, -1.3, 2.9]) {
    const legacyJump = Math.abs(legacyWindGust(after, plantPhase, 1) - legacyWindGust(before, plantPhase, 1));
    assert.ok(legacyJump > 0.1,
      `the old formula must still be shown to jump at the wrap (plant phase ${plantPhase}, jump ${legacyJump.toFixed(3)})`);

    const fixedJump = Math.abs(windGust(windPhase(after), plantPhase, 1) - windGust(windPhase(before), plantPhase, 1));
    // 0.02 s of real motion is a tiny fraction of one cycle, so the tip difference
    // must be far smaller than the old snap.
    assert.ok(fixedJump < 0.03,
      `the fixed phase must be continuous across the wrap (plant phase ${plantPhase}, jump ${fixedJump.toFixed(4)})`);
    assert.ok(fixedJump < legacyJump / 5,
      `the fix must be at least five times smoother than the defect (${fixedJump.toFixed(4)} vs ${legacyJump.toFixed(3)})`);
  }
});

test("WP-S007-004-002 the phase is continuous at every wrap and every ten-minute boundary", () => {
  // Continuity must hold for all time, not only at the formerly special 600 s.
  let worst = 0;
  for (let seconds = 0.01; seconds < 3600; seconds += 0.37) {
    const jump = Math.abs(windGust(windPhase(seconds + 0.01), 0.4, 1) - windGust(windPhase(seconds - 0.01), 0.4, 1));
    worst = Math.max(worst, jump);
  }
  assert.ok(worst < 0.03, `worst step over an hour must stay tiny, saw ${worst.toFixed(4)}`);
  // The formerly broken boundary must not stand out from any other instant.
  const atWrap = Math.abs(windGust(windPhase(600.01), 0.4, 1) - windGust(windPhase(599.99), 0.4, 1));
  assert.ok(atWrap <= worst + 1e-9, `the old wrap point must not be special (${atWrap.toFixed(4)} vs ${worst.toFixed(4)})`);
});

test("WP-S007-004-002 the phase is a real angle and is periodic", () => {
  for (const seconds of [0, 1, 5.06, 600, 1234.5678, 86_400, 1e6]) {
    const phase = windPhase(seconds);
    assert.ok(phase >= 0 && phase < TAU, `phase must be in [0, 2pi) for ${seconds}s, saw ${phase}`);
  }
  // A whole number of wind periods later reproduces the identical phase.
  const period = TAU / WIND_ANGULAR_RATE;
  for (const cycles of [1, 7, 118, 1000]) {
    const a = windPhase(0.123), b = windPhase(0.123 + cycles * period);
    assert.ok(Math.abs(a - b) < 1e-9, `phase must repeat every wind period (${cycles} cycles: ${a} vs ${b})`);
  }
  // Zero and negative-zero are the same instant and must not produce 2pi.
  assert.equal(windPhase(0), 0);
  assert.equal(windPhase(-0), 0);
});

test("WP-S007-004-002 unreadable time can never produce a NaN breeze", () => {
  for (const bad of [NaN, Infinity, -Infinity]) {
    assert.equal(windPhase(bad), 0, `non-finite time ${bad} must fall back to a still breeze`);
  }
  assert.equal(windPhase(10, 0), 0);
  assert.equal(windPhase(10, -1), 0);
});

test("WP-S007-004-002 roots stay planted: the breeze only moves the tip", () => {
  // The shader multiplies the gust by y^2, so a vertex at the root (height 0) never
  // moves and a tip (height 1) moves most. This is what keeps trunks and roots
  // planted while leaves and blade tips sway.
  assert.equal(windGust(1.1, 0.3, 0), 0, "a root vertex must not move");
  assert.ok(Math.abs(windGust(1.1, 0.3, 1)) <= 1, "a tip stays within one amplitude");
  // Monotonic in height, so no vertex above the root is displaced less than below it.
  let previous = 0;
  for (let i = 0; i <= 10; i++) {
    const value = Math.abs(windGust(0.9, 0, i / 10));
    assert.ok(value >= previous - 1e-12, `displacement must not decrease with height (${i / 10})`);
    previous = value;
  }
});
