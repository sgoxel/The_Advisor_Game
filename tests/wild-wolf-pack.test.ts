import assert from "node:assert/strict";
import { test } from "node:test";
import { localDayIndex, tickAtLocalTime } from "../src/clock.ts";
import { greatCircleDistance, sourceToLonLat, SOURCE_PRESENTATION_WIDTH } from "../src/planet.ts";
import { sourceUnitsPerMetreAt } from "../src/physical-scale.ts";
import { resolveWildWolfPack, wildWolfPackAt, wolfLanePointAt, wolfPatrolLegSeconds, wolfPatrolStart, type WolfGround } from "../src/wild-wolf-pack.ts";
import { resolveWolfChase, wildWolfPackWithChaseAt, type WolfPreySample } from "../src/wolf-chase.ts";
import { roads } from "../src/geography.ts";
import { roadNormalSource } from "../src/road-dimensions.ts";
import { wrapSourceX } from "../src/planet.ts";
import { seededWolfHabitatForCell, wildWolfPackForCell, wolfRoadSafeCertificate, worldWolfChaseAt } from "../src/world-wild-wolf.ts";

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

test("fixed preview times show staggered pack members and opposite headings", () => {
  const { territory, coverage } = fixedWildSite();
  const pack = wildWolfPackForCell(cell.x, cell.z, territory, coverage)!;
  const tick = (s: number) => tickAtLocalTime(3, s, pack.lon);
  const start = wolfPatrolStart(pack, localDayIndex(tick(43200), pack.lon), "dawn");
  const a = wildWolfPackAt(pack, tick(start + 16)), b = wildWolfPackAt(pack, tick(start + 28));
  assert.deepEqual(a.map(w => w.action), ["watch", "roam", "roam"]);
  assert.deepEqual(b.map(w => w.action), ["return", "watch", "watch"]);
  assert.deepEqual(a.map(w => w.code), b.map(w => w.code));
  assert.ok(Math.abs(Math.abs(b[0].bearing - b[1].bearing) - Math.PI) < 1e-9);
  assert.deepEqual(wildWolfPackAt(pack, tick(start + 16)), a);
});

function fixedChase() {
  const { territory, coverage, site, u } = fixedWildSite();
  const pack = wildWolfPackForCell(cell.x, cell.z, territory, coverage)!;
  const tick = (s: number) => tickAtLocalTime(3, s, pack.lon);
  const start = wolfPatrolStart(pack, localDayIndex(tick(43200), pack.lon), "dawn");
  const slot = tick(start + wolfPatrolLegSeconds(pack) + 1 + start % 3);
  // An intentionally scheduled isolated smaller animal, not a normal-game
  // spawn or a search for a naturally occurring overlap.
  const prey = (at: number): WolfPreySample => {
    const laneMetres = 19 - (at - slot) * 1.75;
    const p = wolfLanePointAt(pack.members[0].lane, laneMetres / pack.distanceM);
    return { laneMetres, position: { ...sourceToLonLat(p.x, p.z), elevation: p.elevation },
      code: "controlled-small-wildlife", alive: true, eligible: true, territoryId: territory.id };
  };
  return { pack, slot, prey, coverage, site, u };
}

test("only the lead pursues across a scheduled eight-second window, then resumes the exact original patrol", () => {
  const { pack, slot, prey, coverage } = fixedChase();
  const event = resolveWolfChase(pack, slot, prey, coverage);
  assert.ok(event);
  assert.equal(event.preyCode, prey(slot).code);
  const read = (t: number) => wildWolfPackWithChaseAt(pack, t, event);
  const baseline = (t: number) => wildWolfPackAt(pack, t);
  assert.deepEqual(read(slot - 1), baseline(slot - 1));
  assert.deepEqual(read(slot)[0].position, baseline(slot)[0].position);
  for (let dt = 0; dt < 8; dt++) {
    const w = read(slot + dt);
    assert.equal(w[0].action, dt < 4 ? "pursue" : "recover");
    assert.deepEqual(w.slice(1), baseline(slot + dt).slice(1));
    if (dt <= 4) assert.ok(greatCircleDistance(w[0].position, prey(slot + dt).position) > 2.99);
  }
  assert.ok(greatCircleDistance(read(slot)[0].position, read(slot + 4)[0].position) > 8.99);
  assert.deepEqual(read(slot + 8), baseline(slot + 8));
  assert.equal(resolveWolfChase(pack, slot, t => ({ ...prey(t), code: "other-small-wildlife" }), coverage)?.id, event.id);
  assert.deepEqual(wildWolfPackWithChaseAt(pack, slot + 2, { ...event, startTick: slot + 1 }), baseline(slot + 2));
  assert.deepEqual(wildWolfPackWithChaseAt(pack, slot + 2, { ...event, id: "incorrect-slot" }), baseline(slot + 2));
  const copy = fixedChase();
  assert.deepEqual(resolveWolfChase(copy.pack, copy.slot, copy.prey, copy.coverage), event);
  const rehydrated = JSON.parse(JSON.stringify(event));
  for (const dt of [7, 0, 6, 2, 8, 2])
    assert.deepEqual(wildWolfPackWithChaseAt(copy.pack, slot + dt, rehydrated), read(slot + dt));
});

test("unscheduled, absent, late, substituted, stationary, out-of-lane or blocked prey cannot cause a chase", () => {
  const { pack, slot, prey, coverage, site, u } = fixedChase();
  assert.equal(resolveWolfChase(pack, slot - 1, prey, coverage), null);
  assert.equal(resolveWolfChase(pack, slot + 1, prey, coverage), null);
  assert.equal(resolveWolfChase(pack, slot, () => null, coverage), null);
  assert.equal(resolveWolfChase(pack, slot, t => t === slot ? null : prey(t), coverage), null);
  assert.equal(resolveWolfChase(pack, slot, t => ({ ...prey(t), code: String(t) }), coverage), null);
  assert.equal(resolveWolfChase(pack, slot, () => prey(slot), coverage), null);
  assert.equal(resolveWolfChase(pack, slot, t => ({ ...prey(t), alive: false }), coverage), null);
  assert.equal(resolveWolfChase(pack, slot, t => ({ ...prey(t), territoryId: "foreign" }), coverage), null);
  assert.equal(resolveWolfChase(pack, slot, t => ({ ...prey(t), laneMetres: prey(t).laneMetres - 1 }), coverage), null);
  const fence = site.centre.x + 20.18 * u.x;
  assert.equal(resolveWolfChase(pack, slot, prey,
    (a, b, r) => coverage(a, b, r) && !(a.x < fence && b.x > fence)), null);
  assert.deepEqual(wildWolfPackWithChaseAt(pack, slot + 2, null), wildWolfPackAt(pack, slot + 2));
});


test("world wolf clearance cannot authorize a road crossing, but the fixed safe chase still works",()=>{
  const {pack,slot,prey,coverage}=fixedChase();
  assert.ok(worldWolfChaseAt(pack,slot,prey,coverage));
  assert.equal(worldWolfChaseAt(pack,slot,prey,null),null);
  const [a,b]=roads[0].centerline!, dx=wrapSourceX(b.x-a.x),dz=b.z-a.z,
    x=wrapSourceX(a.x+dx*.5),z=a.z+dz*.5, normal=roadNormalSource(dx,dz,z,60);
  const west={x:wrapSourceX(x-normal.x),z:z-normal.z,elevation:0},
    east={x:wrapSourceX(x+normal.x),z:z+normal.z,elevation:0};
  let approvals=0;
  const authorized=wolfRoadSafeCertificate(()=>{approvals++;return true;});
  assert.equal(authorized(west,west,.65),true);
  assert.equal(authorized(east,east,.65),true);
  assert.equal(authorized(west,east,.65),false);
  assert.equal(approvals,2);
});
