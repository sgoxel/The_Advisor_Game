import assert from "node:assert/strict";
import { test } from "node:test";
import { localDayIndex, tickAtLocalTime } from "../src/clock.ts";
import { greatCircleDistance, SOURCE_PRESENTATION_WIDTH } from "../src/planet.ts";
import { sourceUnitsPerMetreAt } from "../src/physical-scale.ts";
import { resolveWildWolfPack, wildWolfPackAt, wolfPatrolLegSeconds, wolfPatrolStart, type WolfGround } from "../src/wild-wolf-pack.ts";
import { seededWolfHabitatForCell, wildWolfPackForCell } from "../src/world-wild-wolf.ts";

const cell = { x: -6112, z: 1451 };
function fixedWildSite() {
  const site = seededWolfHabitatForCell(cell.x, cell.z);
  assert.ok(site, "the pinned forest edge must be real SEED woodland");
  const territory = { id: "controlled-wolf-territory", habitatId: site.id, centre: site.centre,
    bearing: Math.PI / 2, distanceM: 24, packSize: 3 };
  const u = sourceUnitsPerMetreAt(site.centre.z);
  // Deliberately supplied clear rectangle in the fixed woodland frame, not
  // production swept obstacle evidence. Positive ground nodes still use the real world.
  const coverage: WolfGround["certifies"] = (a, b, radius) => {
    assert.equal(radius, .65);
    return [a, b].every(p => {
      const dx = (p.x - site.centre.x) / u.x, dz = (p.z - site.centre.z) / u.z;
      return dx - radius >= -2 && dx + radius <= 27 && Math.abs(dz) + radius <= 4;
    });
  };
  return { site, territory, coverage, u };
}

test("one fixed SEED woodland address admits three wolves only with matching declared territory and clearance", () => {
  const { site, territory, coverage, u } = fixedWildSite();
  assert.equal(site.terrain, "dry-woodland");
  assert.deepEqual(seededWolfHabitatForCell(cell.x + SOURCE_PRESENTATION_WIDTH / 8, cell.z), site);
  assert.equal(seededWolfHabitatForCell(-6120, 1451), null, "fixed settlement tile");
  assert.equal(seededWolfHabitatForCell(cell.x, 1e6), null);
  assert.equal(wildWolfPackForCell(cell.x, cell.z, null, coverage), null);
  assert.equal(wildWolfPackForCell(cell.x, cell.z, territory, null), null);
  const pack = wildWolfPackForCell(cell.x, cell.z, territory, coverage);
  assert.ok(pack);
  assert.equal(new Set(pack.members.map(w => w.code)).size, 3);
  assert.ok(pack.members.every(w => w.lane.length === 49));
  const fence = site.centre.x + 10.18 * u.x;
  assert.equal(wildWolfPackForCell(cell.x, cell.z, territory,
    (a, b, r) => coverage(a, b, r) && !(a.x < fence && b.x > fence)), null,
  "an obstacle between otherwise lawful endpoints denies the whole pack");
});

test("mates remain separate during staggered roam, watch, turn and exact return at authoritative ticks", () => {
  const { territory, coverage } = fixedWildSite(), make = () => wildWolfPackForCell(cell.x, cell.z, territory, coverage)!;
  const pack = make(), reconstructed = make();
  const tick = (second: number) => tickAtLocalTime(3, second, pack.lon), day = localDayIndex(tick(43200), pack.lon);
  const start = wolfPatrolStart(pack, day, "dawn"), n = wolfPatrolLegSeconds(pack);
  const settled = wildWolfPackAt(pack, tick(start - 1)), samples = [-1, 0, 1, 11, n, n + 8, n + 12, 2 * n + 12, 2 * n + 24];
  assert.deepEqual(wildWolfPackAt(pack, tick(start + 1)).map(p => p.action), ["roam", "rest", "rest"]);
  assert.ok(wildWolfPackAt(pack, tick(start + n + 8)).every(p => p.action === "watch"));
  const turnaround = wildWolfPackAt(pack, tick(start + n + 12))[0];
  assert.equal(turnaround.action, "return");
  assert.deepEqual(turnaround.position, wildWolfPackAt(pack, tick(start + n))[0].position);
  const lead = wildWolfPackAt(pack, tick(start + n))[0];
  assert.ok(greatCircleDistance(lead.position, settled[0].position) > 23.99);
  assert.ok(Math.abs(Math.abs(lead.bearing - turnaround.bearing) - Math.PI) < 1e-9);
  assert.deepEqual(wildWolfPackAt(pack, tick(start + 2 * n + 24)), settled);
  for (let i = -1; i <= 2 * n + 24; i++) {
    const states = wildWolfPackAt(pack, tick(start + i));
    for (const [k, w] of states.entries()) for (const b of states.slice(k + 1))
      assert.ok(greatCircleDistance(w.position, b.position) > 1.79, "parallel lanes never overlap");
  }
  assert.ok(wildWolfPackAt(pack, tick(wolfPatrolStart(pack, day, "dusk") + 1))[0].action === "roam");
  assert.deepEqual(wildWolfPackAt(pack, tick(86399)), wildWolfPackAt(pack, tick(86400)));
  for (const i of [...samples].reverse()) assert.deepEqual(wildWolfPackAt(reconstructed, tick(start + i)), wildWolfPackAt(pack, tick(start + i)));
  assert.throws(() => wildWolfPackAt(pack, Infinity), RangeError);
});

test("illegal registration, too-large packs, wet or unverified ground never create a pack", () => {
  const { site, territory } = fixedWildSite();
  const plain = { at: () => ({ terrain: site.terrain, elevation: 16, grade: 0, openCountry: true }), certifies: () => true };
  const build = (t: typeof territory, g: WolfGround = plain, seed = "seed-1") => resolveWildWolfPack(site, t, g, seed, "v5");
  assert.notEqual(build(territory)?.code, build(territory, plain, "seed-2")?.code);
  for (const bad of [{ habitatId: "" }, { distanceM: Infinity }, { distanceM: 54 }, { bearing: NaN },
    { centre: { ...site.centre, z: site.centre.z + .001 } }, { packSize: 6 }, { packSize: 1 }]) {
    assert.equal(build({ ...territory, ...bad }), null);
  }
  assert.equal(build(territory, { ...plain, at: () => null }), null);
  assert.equal(build(territory, { ...plain, at: () => ({ ...plain.at(), terrain: "lake" }) }), null);
  assert.equal(build(territory, { ...plain, at: () => ({ ...plain.at(), grade: .5 }) }), null);
  assert.equal(build(territory, { ...plain, at: () => ({ ...plain.at(), openCountry: false }) }), null);
});
