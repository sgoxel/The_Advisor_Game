// Start the repo's Vite dev server, then run:
// node tests/fixtures/wolf-preview/smoke.mjs http://127.0.0.1:5173 [/path/to/capture-directory]
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "playwright";

const url = new URL("/tests/fixtures/wolf-preview/", process.argv[2] ?? "http://127.0.0.1:5173");
const captures = process.argv[3] && resolve(process.argv[3]);
if (captures) await mkdir(captures, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.WOLF_CHROMIUM || undefined,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader",
    ...(process.env.WOLF_CHROMIUM ? ["--single-process", "--disable-dev-shm-usage"] : [])] });
try {
  const page = await browser.newPage({ viewport: { width: 1180, height: 700 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const ready = () => page.waitForFunction(() => typeof window.showWolfFixture === "function", null, { timeout: 90000 });
  await page.goto(url.href, { waitUntil: "domcontentloaded" });
  await ready();
  const show = (...args) => page.evaluate(args => window.showWolfFixture(...args), args);
  const settle = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  const facts = ({ framed, ...state }) => state; // Viewport padding is not Simulation evidence.
  const capture = async name => {
    if (!captures) return;
    await settle();
    await page.screenshot({ path: resolve(captures, `${name}.png`) });
  };
  const a = await show("mixed");
  assert.equal(a.device, "webgl2");
  assert.equal(a.count, 3);
  assert.deepEqual(a.rendered.map(w => w.action), ["watch", "roam", "roam"]);
  await capture("mixed");
  const b = await show("turned");
  assert.equal(b.count, 3);
  assert.deepEqual(b.rendered.map(w => w.action), ["return", "watch", "watch"]);
  assert.ok(Math.abs(Math.abs(b.rendered[0].yaw - b.rendered[1].yaw) - 180) < .02);
  await capture("turned");
  await show("pursue");
  await settle();
  const c = await show("pursue");
  assert.equal(c.count, 3);
  assert.equal(c.rendered[0].action, "pursue");
  assert.match(c.rendered[0].pose, /^run/);
  assert.ok(c.prey);
  assert.ok(c.framed, "all three wolves and the prey must be visible with padding");
  await capture("pursue");
  const noPrey = await show("empty");
  assert.equal(noPrey.tick, c.tick);
  assert.equal(noPrey.prey, null);
  assert.equal(noPrey.rendered[0].action, "watch");
  const away = await show("pursue", "hero", false);
  assert.equal(away.count, 0);
  assert.equal(away.prey, null);
  assert.deepEqual(away.input, c.input);
  const close = await show("pursue", "close");
  assert.equal(close.count, 3);
  assert.deepEqual(close.rendered, c.rendered);
  await capture("close");
  const back = await show("recover");
  assert.equal(back.rendered[0].action, "recover");
  assert.ok(Math.abs(Math.abs(back.rendered[0].yaw - c.rendered[0].yaw) - 180) < .02);
  assert.deepEqual(facts(await show("pursue")), facts(c));
  await page.reload({ waitUntil: "domcontentloaded" });
  await ready();
  assert.deepEqual(facts(await show("pursue")), facts(c));
  await show("mixed", "hero", true, true);
  await capture("portrait");
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ device: a.device, mixed: a.tick, turned: b.tick, chaseWithAndWithoutPrey: c.tick, recover: back.tick }));
} finally {
  await browser.close();
}
