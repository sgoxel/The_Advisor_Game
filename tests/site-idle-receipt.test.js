import { test } from "node:test";
import assert from "node:assert/strict";
import { assessSiteIdle } from "./site-idle-receipt.js";

const frame = (at, input = "hud8", passes = 1, ready = true) =>
  ({ at, input, counters: [passes, passes, 1], ready });

test("a fully measured unchanged sample is work-free", () => {
  const r = assessSiteIdle([0, 80, 160, 240, 320].map((t) => frame(t)));
  assert.deepEqual(r, { ok: true, witness: { from: 80, to: 320, transitions: 3, counters: [1, 1, 1] } });
});
test("a real HUD resize may be consumed on only the next frame", () => {
  const frames = [frame(0), frame(80, "hud9"),
    ...[160, 240, 320, 400].map((t) => frame(t, "hud9", 2))];
  assert.equal(assessSiteIdle(frames).ok, true);
  frames.push(frame(480, "hud9", 3));
  assert.equal(assessSiteIdle(frames).reason, "stable-input-work");
});
test("a redundant pass before a later real revision cannot be hidden", () => {
  const r = assessSiteIdle([frame(0), frame(80), frame(160, "hud8", 2),
    ...[240, 320, 400, 480, 560].map((t) => frame(t, "hud9", 2))]);
  assert.equal(r.reason, "stable-input-work");
});
test("a spinning UI or no ready frame cannot score a passing receipt", () => {
  assert.equal(assessSiteIdle([0, 80, 160, 240, 320].map((t) => frame(t, String(t)))).reason, "no-stable-window");
  assert.equal(assessSiteIdle([0, 80, 160, 240, 320].map((t) => frame(t, "hud8", 1, false))).reason, "no-stable-window");
});
