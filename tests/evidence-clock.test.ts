import test from "node:test";
import assert from "node:assert/strict";
import {
  applyEvidencePin, evidenceAllowsSave, initialEvidenceClock,
} from "../src/evidence-clock.ts";

test("#1053 a durable save is allowed until evidence time is pinned", () => {
  // Ordinary play must keep saving exactly as before.
  assert.equal(evidenceAllowsSave(initialEvidenceClock), true);
  const released = applyEvidencePin(initialEvidenceClock, undefined);
  assert.equal(evidenceAllowsSave(released), true, "releasing a pin that never existed changes nothing");
});

test("#1053 pinning evidence time stops this session saving", () => {
  // The whole point: the pin must work, and no later checkpoint may contain it.
  const pinned = applyEvidencePin(initialEvidenceClock, 8);
  assert.equal(evidenceAllowsSave(pinned), false, "a pinned session must not write a durable checkpoint");
});

test("#1053 releasing the pin does not re-enable saving", () => {
  // A released pin is still a photographed session; resuming the real clock at a
  // later instant must not let that instant - or the pinned one - be persisted.
  const pinned = applyEvidencePin(initialEvidenceClock, 2.5);
  const released = applyEvidencePin(pinned, undefined);
  assert.equal(evidenceAllowsSave(released), false, "saving stays off for the rest of the session");
});

test("#1053 an unusable hour cannot silently authorise saving", () => {
  // Invalid input must not be treated as a pin (which would disable saving), and
  // must not throw; the caller's own range check reports the failure to the tool.
  for (const bad of [NaN, -1, 25, Infinity, -Infinity]) {
    const state = applyEvidencePin(initialEvidenceClock, bad as number);
    assert.equal(state.used, false, `${bad} is not a usable pin`);
    assert.equal(evidenceAllowsSave(state), true);
  }
});

test("#1053 repeated pins are idempotent", () => {
  let state = initialEvidenceClock;
  for (const hour of [5, 7, 12, 23.75]) state = applyEvidencePin(state, hour);
  assert.equal(state.used, true);
  assert.equal(evidenceAllowsSave(state), false);
});
