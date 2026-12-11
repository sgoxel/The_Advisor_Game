import assert from "node:assert/strict";
import test from "node:test";

Object.assign(globalThis, { __ADVISOR_SEED__: "ADVISOR-0126-KERRAN" });

test("Kerran routine walking follows the actual first-person direction without moving on a camera turn", async () => {
  const { WORLD_SEED } = await import("../src/config.ts");
  const { villages } = await import("../src/geography.ts");
  const { tickAtLocalTime, TIME_SCALE } = await import("../src/clock.ts");
  const { CANONICAL_METRES_PER_SOURCE_UNIT: mpu } = await import("../src/planet.ts");
  const { inspectionGroundFocus } = await import("../src/inspection-view.ts");
  const { LocalRenderFrame } = await import("../src/render-frame.ts");
  const { LazySimulation, offsetForSource, residentAt } = await import("../src/simulation.ts");

  assert.equal(WORLD_SEED, "ADVISOR-0126-KERRAN");
  const place = villages[0], tick = tickAtLocalTime(2, 17 * 3600, place.canonicalPosition.lon);
  const start = residentAt(place, 1, tick), code = start.code;
  assert.equal(start.activity, "commute");
  assert.ok(start.grounded && !start.indoors);
  const simulation = new LazySimulation(), buffer = { entryBufferM: 18, exitBufferM: 24 };
  const map = { x: start.x, z: start.z, halfHeight: 16 / mpu, aspect: 1000 / 680, yaw: 0, ...buffer };
  const frame = new LocalRenderFrame(start.x + 10 / mpu, start.z + 39 / mpu);
  const yaw = Math.atan2(-10 * Math.cos(place.canonicalPosition.lat), 39);
  const pose = { feet: { x: 0, y: start.position.elevation, z: 0 },
    pitch: -7 * Math.PI / 180, yaw, grounded: true, crouched: false, verticalMps: 0 };
  const toward = inspectionGroundFocus(frame, pose, map.aspect, buffer);
  const away = inspectionGroundFocus(frame, { ...pose, yaw: yaw + Math.PI }, map.aspect, buffer);
  function current() {
    const actor = simulation.projectedResidentByCode(code)!;
    assert.ok(actor.grounded && !actor.indoors);
    assert.equal(actor.route.split(" → ").at(-1), start.route.split(" → ").at(-1));
    return actor;
  }
  const metresBetween = (a: ReturnType<typeof current>, b: ReturnType<typeof current>) => {
    const pa = offsetForSource(place, a.x, a.z), pb = offsetForSource(place, b.x, b.z);
    return Math.hypot(pb.eastM - pa.eastM, pb.northM - pa.northM);
  };

  simulation.stepResidentFocus(tick, toward, [code]);
  assert.equal(simulation.carriesResidentFocusWalk(code), true, "FPS admits a real unselected route before a map view");
  const before = current(), halfSecond = TIME_SCALE / 2;
  simulation.stepResidentFocus(tick + halfSecond, toward);
  const near = current();
  assert.ok(Math.abs(metresBetween(before, near) - 2 / 7.2) < .01);
  simulation.stepResidentFocus(tick + halfSecond, away);
  assert.deepEqual(current().position, near.position);
  simulation.stepResidentFocus(tick + TIME_SCALE, away);
  const far = current();
  assert.ok(metresBetween(near, far) > 8);
  simulation.stepResidentFocus(tick + TIME_SCALE, map);
  assert.deepEqual(current().position, far.position);
  simulation.stepResidentFocus(tick + TIME_SCALE + halfSecond, map);
  assert.ok(Math.abs(metresBetween(far, current()) - 2 / 7.2) < .01);
});
