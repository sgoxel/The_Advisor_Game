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
