import assert from "node:assert/strict";
import { test } from "node:test";
import { localDayIndex, tickAtLocalTime } from "../src/clock.ts";
import { WORLD_FOUNDATION_VERSION, WORLD_SEED } from "../src/config.ts";
import { firstFaunaApproach } from "../src/fauna-approach.ts";
import { greatCircleDistance } from "../src/planet.ts";
import { rabbitCrossingsForDay, rabbitEntranceStatesAt } from "../src/rabbit-warren-crossing.ts";
import { planWarrenRetreat, warrenRetreatStateAt } from "../src/rabbit-warren-retreat.ts";
import { rabbitSiteAt, seededRabbitSceneWarrenAt } from "../src/world-rabbit-warrens.ts";

function fixture() {
  const warren = seededRabbitSceneWarrenAt({ lon: -3.036145383153004, lat: .6628480840180732 });
  assert.ok(warren && "entrance" in warren);
  const { entrance } = warren, time = (second: number) => tickAtLocalTime(2, second, entrance.mouth.lon),
    member = entrance.approaches.find(r => r.rabbitCode.endsWith("/8"));
  assert.ok(member?.forage);
  const home = rabbitCrossingsForDay(entrance, localDayIndex(time(0), entrance.mouth.lon))
    .find(e => e.direction === "return" && e.rabbitCode === member.rabbitCode)!;
  assert.ok(home);
  const read = (t: number) => rabbitEntranceStatesAt(entrance, t).find(r => r.rabbitCode === member.rabbitCode)!;
  return { entrance, member, home, time, read,
    world: { territory: warren.territory, seed: WORLD_SEED, generation: WORLD_FOUNDATION_VERSION, sample: rabbitSiteAt } };
}

test("sub-second approach is retained at the next integer even when both integer endpoints miss", () => {
  const { entrance, member, home, time, read, world } = fixture(), tick = time(home.start - 1),
    probe = [{ tick: tick - 1, eastM: 0, northM: 3.99 }, { tick, eastM: 0, northM: 3.99 }],
    npc = [{ tick: tick - 1, eastM: -.5, northM: 0 }, { tick, eastM: .5, northM: 0 }],
    contact = firstFaunaApproach(npc, probe, 4);
  assert.ok(npc.every(q => Math.hypot(q.eastM, 3.99) > 4));
  assert.ok(contact && contact.tick > tick - 1 && contact.tick < tick);
  const event = planWarrenRetreat(entrance, member.rabbitCode, "controlled-outdoor-npc", contact, world);
  assert.ok(event);
  assert.equal(event.entryTick, contact.tick);
  assert.equal(event.applyTick, tick);
  assert.equal(warrenRetreatStateAt(event, tick - 1), null);
  assert.deepEqual(warrenRetreatStateAt(event, tick)?.position, read(tick).position);
  assert.equal(planWarrenRetreat(entrance, member.rabbitCode, "controlled-outdoor-npc",
    { ...contact, tick: tick + .25 }, world), null, "do not cut into an already-reserved mouth crossing");
});

test("a late 7.5m retreat holds its actual endpoint after the old burrow return was due", () => {
  const { entrance, member, home, time, read, world } = fixture(), tick = time(home.start - 1),
    ray = member.forage!;
  const event = planWarrenRetreat(entrance, member.rabbitCode, "controlled-outdoor-npc",
    { tick: tick - .25, separationM: 4, awayEast: ray.east, awayNorth: ray.north }, world);
  assert.ok(event?.route.path);
  const end = event.applyTick + event.route.path.travelSeconds;
  assert.ok(time(home.start) > tick && time(home.end) <= end);
  assert.equal(read(time(home.start)).phase, "returning");
  assert.equal(read(end).phase, "inside");
  const early = warrenRetreatStateAt(event, tick)!,
    before = warrenRetreatStateAt(event, end - 1)!,
    last = warrenRetreatStateAt(event, end)!;
  assert.equal(before.phase, "fleeing");
  assert.equal(last.phase, "retreat-hold");
  assert.ok(greatCircleDistance(before.position, last.position) < .09);
  assert.ok(Math.abs(greatCircleDistance(early.position, last.position) - 7.5) < .001);
  const recovered = JSON.parse(JSON.stringify(event)) as typeof event;
  assert.deepEqual(warrenRetreatStateAt(recovered, end + 1), last);
  assert.deepEqual(warrenRetreatStateAt(recovered, end + 100), last);
  assert.deepEqual(warrenRetreatStateAt(recovered, tick), early);
});

test("a blocked escape holds the legal current location without consuming a new mouth slot", () => {
  const { entrance, member, home, time, read, world } = fixture(), tick = time(home.start - 1),
    at = read(tick).position!,
    event = planWarrenRetreat(entrance, member.rabbitCode, "controlled-outdoor-npc",
      { tick, separationM: 4, awayEast: 1, awayNorth: 0 },
      { ...world, sample: p => ({ ...world.sample(at), dryNaturalGround: greatCircleDistance(p, at) < .1 }) });
  assert.ok(event);
  assert.equal(event.route.kind, "hold");
  const frozen = warrenRetreatStateAt(event, tick)!;
  assert.deepEqual(frozen.position, at);
  assert.deepEqual(warrenRetreatStateAt(event, time(home.end) + 1), frozen);
});

test("the retreating member returns continuously to its own landing and uses only a free mouth slot", async () => {
  const { planWarrenRecovery, warrenRecoveryStateAt } = await import("../src/rabbit-warren-recovery.ts");
  const { entrance, member, home, time, world } = fixture(),
    stock = rabbitCrossingsForDay(entrance, localDayIndex(time(home.start), entrance.mouth.lon)),
    exit = stock.filter(s => s.rabbitCode === member.rabbitCode && s.direction === "exit" && s.end < home.start).at(-1)!,
    tick = time(exit.end + 1), direction = member.forage!;
  const event = planWarrenRetreat(entrance, member.rabbitCode, "controlled-outdoor-npc",
    { tick, separationM: 4, awayEast: direction.east, awayNorth: direction.north }, world);
  assert.ok(event?.route.path);
  const safeAt = Math.max(time(home.end), event.applyTick + event.route.path.travelSeconds) + 20;
  const standalone = planWarrenRecovery(event, entrance, safeAt, world.sample);
  assert.ok(standalone);
  const occupied = [{ start: standalone.crossing.start, end: standalone.crossing.end + 15 }];
  const recovery = planWarrenRecovery(event, entrance, safeAt, world.sample, occupied);
  assert.ok(recovery);
  assert.ok(recovery.crossing.start >= occupied[0].end);
  for (const slot of stock)
    assert.ok(time(slot.end) <= recovery.crossing.start || time(slot.start) >= recovery.crossing.end);
  const read = (t: number) => warrenRecoveryStateAt(event, recovery, t)!;
  assert.deepEqual(read(recovery.walkStart).position, read(recovery.walkStart - 1).position);
  assert.equal(read(recovery.atLanding - 1).phase, "rejoining");
  assert.equal(read(recovery.atLanding).phase, "waiting");
  assert.deepEqual(read(recovery.atLanding).position, member.points.at(-1));
  assert.deepEqual(read(recovery.crossing.start).position, member.points.at(-1));
  assert.equal(read(recovery.crossing.end - 1).phase, "returning");
  assert.equal(read(recovery.crossing.end).phase, "inside");
  assert.equal(read(recovery.crossing.end).position, null);
  assert.equal(read(recovery.crossing.end + 1).phase, "inside");
  let maxStepM = 0;
  for (let t = recovery.walkStart + 1; t < recovery.crossing.end; t++)
    maxStepM = Math.max(maxStepM, greatCircleDistance(read(t - 1).position!, read(t).position!));
  assert.ok(maxStepM < .09);
  const revisit = warrenRecoveryStateAt(JSON.parse(JSON.stringify(event)), JSON.parse(JSON.stringify(recovery)), recovery.crossing.start + 15);
  assert.deepEqual(revisit, read(recovery.crossing.start + 15));
  assert.equal(planWarrenRecovery(event, entrance, safeAt,
    p => ({ ...world.sample(p), dryNaturalGround: greatCircleDistance(p, event.origin) < .1 })), null);
  assert.equal(planWarrenRecovery(event, entrance, safeAt, world.sample,
    [{ start: recovery.atLanding, end: recovery.atLanding + 3 * 86400 }]), null);
});
