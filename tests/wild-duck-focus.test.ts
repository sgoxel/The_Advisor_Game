import assert from "node:assert/strict";
import test from "node:test";
Object.assign(globalThis, { __ADVISOR_SEED__: "ADVISOR-0126-KERRAN" });

test("Kerran's existing duck swims into the buffer before the camera, then keeps its wet lane and identity", async () => {
  const { WORLD_SEED } = await import("../src/config.ts");
  const { tickAtLocalTime } = await import("../src/clock.ts");
  const { CANONICAL_PLANET_RADIUS: r, greatCircleDistance, normalizeLongitude } = await import("../src/planet.ts");
  const { wildDuckRaftNearFocus, worldDuckShoreAt } = await import("../src/world-wild-ducks.ts");
  const { duckOffset, wildDucksAt } = await import("../src/wild-duck-raft.ts");
  const { trackWildDuckRaft } = await import("../src/wild-duck-focus.ts");
  const rad = Math.PI / 180;
  const lake = { lat: -44.81144 * rad, lon: -73.50566 * rad };
  assert.equal(WORLD_SEED, "ADVISOR-0126-KERRAN");
  const raft = wildDuckRaftNearFocus(lake, 12);
  assert.ok(raft?.code.includes(WORLD_SEED));
  assert.equal(raft.members.length, 3);
  const start = tickAtLocalTime(2, 12 * 3600, raft.shore.lon);
  const first = raft.members[0];
  const bank = duckOffset(first.bankward, raft.inwardBearing, raft.firstWetOffsetM);
  const toMetric = ({ lat, lon }: typeof lake) => ({
    eastM: normalizeLongitude(lon - bank.lon) * Math.cos(bank.lat) * r, northM: (lat - bank.lat) * r,
  });
  const metricAt = (m: number) => toMetric(duckOffset(first.bankward, raft.inwardBearing, raft.firstWetOffsetM + m));
  const angleRad = Math.atan2(metricAt(6).northM, metricAt(6).eastM);
  const focus = { origin: metricAt(4), angleRad, halfWidthM: 1, halfDepthM: 2, entryBufferM: 2.8, exitBufferM: 3.0 };
  // Pick the first actual native outward swim after local noon, not a fabricated flock or routine.
  const tick = Array.from({ length: 120 }, (_, i) => start + i).find(t => {
    const n = wildDucksAt(raft, t)[0];
    return n.action === "swim" && greatCircleDistance(bank, n.position) < 1e-5;
  });
  assert.ok(tick !== undefined);
  const held = trackWildDuckRaft(raft, tick, toMetric);
  const allLane = {...focus, origin:metricAt(3),halfWidthM:100,halfDepthM:100};
  const heldDistance=()=>greatCircleDistance(bank,held.read()[0].position);
  held.step(tick+51,allLane); // old native turn; this one still owes 4.725 m
  assert.equal(held.read()[0].action,"swim");
  assert.ok(Math.abs(heldDistance()-1.275)<1e-4);
  assert.ok(Math.cos(held.read()[0].bearing-raft.inwardBearing)>.99);
  assert.ok(Math.cos(wildDucksAt(raft,tick+51)[0].bearing-raft.inwardBearing)<-.99,"normal behavior is unchanged");
  held.step(tick+120,allLane);
  assert.ok(Math.abs(heldDistance()-3)<1e-4);
  held.step(tick+239,allLane);
  assert.equal(held.read()[0].action,"swim");
  assert.ok(Math.abs(heldDistance()-5.975)<1e-4);
  held.step(tick+241,allLane);
  assert.equal(held.read()[0].action,"dabble");
  assert.ok(Math.abs(heldDistance()-6)<1e-5,"dabbling requires completing the actual wet lane");
  held.step(tick+320,allLane);
  assert.equal(held.read()[0].action,"swim");
  assert.ok(Math.cos(held.read()[0].bearing-raft.inwardBearing)<-.99);
  assert.ok(heldDistance()<5&&heldDistance()>4);
  held.step(tick+520,allLane);
  assert.equal(held.read()[0].action,"preen");
  assert.ok(heldDistance()<1e-5,"no missed trip is queued");
  assert.deepEqual(held.read().map(x=>x.code),raft.members.map(x=>x.code));
  const live = trackWildDuckRaft(raft, tick, toMetric);
  const distance = () => greatCircleDistance(bank, live.read()[0].position);
  const a = distance();
  live.step(tick + 1, focus);
  const b = distance();
  assert.ok(b > 0.2 && b < 0.25, b + " m: outside pace then entry inside one Fantasy second");
  live.step(tick + 25, focus);
  const c = distance();
  assert.ok(Math.abs(c - b - .6) < 1e-4);
  assert.ok(c < 3, "duck slowed while still outside the viewport proper");
  assert.equal(live.read()[0].action, "swim", "no analytic dabble before actual arrival");
  assert.ok(a < 1e-5);
  assert.equal(live.read()[0].code, first.code);
  assert.equal(worldDuckShoreAt(live.read()[0].position).water?.kind, "lake");
  live.step(tick + 25);
  assert.ok(Math.abs(distance() - c) < 1e-6, "view change itself cannot reset progress");
  live.step(tick + 29);
  assert.ok(Math.abs(distance() - c - 1) < 1e-4, "resume fantasy rate from actual last position");
  live.step(tick + 30, focus);
  assert.ok(Math.abs(distance() - c - 1.025) < 1e-4, "same animal re-enters without resampling the analytic location");
  assert.deepEqual(live.read().map(x => x.code), raft.members.map(x => x.code));
  assert.equal(live.matchesNative(), false, "cannot retire still-diverged feet");
  const far = live.step(tick + 24 * 3600);
  assert.equal(live.matchesNative(), true, "only converged feet can be retired");
  const analytic = wildDucksAt(raft, tick + 24 * 3600);
  for (const [i, duck] of far.entries()) {
    assert.equal(duck.code, analytic[i].code);
    assert.ok(greatCircleDistance(duck.position, analytic[i].position) < 1e-5);
  }
});
