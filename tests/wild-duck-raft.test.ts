import assert from "node:assert/strict";
import test from "node:test";
import { localDayIndex, tickAtLocalTime } from "../src/clock.ts";
import { WORLD_FOUNDATION_VERSION, WORLD_SEED } from "../src/config.ts";
import { CANONICAL_PLANET_RADIUS as R, greatCircleDistance, type LonLat } from "../src/planet.ts";
import { resolveWildDuckRaft, wildDucksAt, type DuckShore } from "../src/wild-duck-raft.ts";
import { wildDuckModel } from "../src/wild-duck-model.ts";

const shore = { lon: 0.3, lat: 0 };
const anchor = { shore, inwardBearing: 0, lakeId: "controlled-lake" };
const bank: DuckShore = { terrain: "grassland", gradient: 0.05, clearOfReservations: true, water: null };
const lake: DuckShore = { terrain: "lake", gradient: 0, clearOfReservations: true,
  water: { kind: "lake", id: anchor.lakeId, surfaceElevation: 14.8, depthM: .65 } };
const northM = ({ lat }: LonLat) => lat * R;
const sample = (p: LonLat) => northM(p) >= 1.2 ? lake : bank;
const resolve = (probe = sample, seed = WORLD_SEED) => resolveWildDuckRaft(anchor, seed, WORLD_FOUNDATION_VERSION, probe);
const day = localDayIndex(86_400, shore.lon) - localDayIndex(0, shore.lon) + 1;
const tickAt = (s: number) => tickAtLocalTime(day, s, shore.lon);

test("canonical identities, bounded wet lanes and water-surface rather than lake-bed elevation", () => {
  const raft = resolve()!;
  assert.ok(raft && raft.members.length >= 3 && raft.members.length <= 5);
  assert.deepEqual(resolve(), raft);
  assert.notEqual(resolve(sample, "alternative-test-seed")!.code, raft.code);
  assert.equal(new Set(raft.members.map(d => d.code)).size, raft.members.length);
  const actions = new Set<string>();
  let northernmost = -Infinity;
  let southernmost = Infinity;
  for (let s = 0; s < 120; s++) {
    const members = wildDucksAt(raft, tickAt(s));
    for (const [i, a] of members.entries()) {
      const n = northM(a.position);
      assert.equal(a.code, raft.members[i].code);
      assert.equal(a.position.elevation, lake.water!.surfaceElevation);
      assert.equal(sample(a.position).water!.id, anchor.lakeId);
      for (const b of members.slice(i + 1)) assert.ok(greatCircleDistance(a.position, b.position) >= 1.24);
      northernmost = Math.max(northernmost, n);
      southernmost = Math.min(southernmost, n);
      actions.add(a.action);
    }
  }
  assert.ok(Math.abs(northernmost - southernmost - 6) < 0.0001);
  assert.deepEqual([...actions].sort(), ["dabble", "preen", "swim"]);
});

test("rejects dry, desert, tundra, steep and occupied shores", () => {
  assert.equal(resolve(() => bank), null);
  for (const terrain of ["desert", "tundra"] as const)
    assert.equal(resolve(p => northM(p) < 1.2 ? { ...bank, terrain } : lake), null);
  assert.equal(resolve(p => northM(p) < 1.2 ? { ...bank, gradient: 0.2 } : lake), null);
  assert.equal(resolve(p => northM(p) < 1.2 ? { ...bank, clearOfReservations: false } : lake), null);
});

test("rejects a dry interruption, reservation, shallow strip, foreign lake or inconsistent water plane", () => {
  for (const bad of [bank, { ...lake, clearOfReservations: false },
    { ...lake, water: { ...lake.water!, depthM: 0.1 } },
    { ...lake, water: { ...lake.water!, id: "other" } },
    { ...lake, water: { ...lake.water!, surfaceElevation: 15 } }]) {
    assert.equal(resolve(p => Math.abs(northM(p) - 4.6) < .14 ? bad : sample(p)), null);
  }
});

test("skipping observations and changing query order gives the same state at the same tick", () => {
  const raft = resolve()!;
  const times = [24, 40, 58, 90, 105, 121, 430];
  const uninterrupted = new Map(times.map(s => [s, wildDucksAt(raft, tickAt(s))]));
  const fresh = resolve()!;
  for (const s of [430, 90, 24, 121, 40, 105, 58])
    assert.deepEqual(wildDucksAt(fresh, tickAt(s)), uninterrupted.get(s));
  assert.throws(() => wildDucksAt(raft, -1), RangeError);
});

test("the per-day stagger does not snap ducks across the lake at midnight", () => {
  const raft = resolve()!;
  const before = wildDucksAt(raft, tickAt(86_399));
  const midnight = wildDucksAt(raft, tickAt(86_400));
  assert.deepEqual(midnight, before);
  assert.ok(midnight.every(a => a.action === "preen"));
});

test("the same swimmer faces opposite ways on outward and return legs", () => {
  const raft=resolve()!;
  for(let i=0;i<raft.members.length;i++) {
    const frames=Array.from({length:120},(_,s)=>wildDucksAt(raft,tickAt(s))[i]);
    const went=frames.find((x,j)=>j>0 && x.action==="swim" && northM(x.position)>northM(frames[j-1].position))!;
    const back=frames.find((x,j)=>j>0 && x.action==="swim" && northM(x.position)<northM(frames[j-1].position))!;
    assert.ok(went && back);
    assert.equal(back.bearing-went.bearing,Math.PI);
  }
});

test("each authored duck tier and pose straddles the waterline in metres", () => {
  for(const pose of ["swim","dabble","preen"] as const) {
    const hero=wildDuckModel("hero",pose),close=wildDuckModel("close",pose);
    assert.ok(close.triangles<hero.triangles && hero.triangles<900);
    for(const m of [hero,close]) {
      const y=Array.from(m.positions).filter((_,i)=>i%3===1);
      assert.ok(Math.min(...y)<-.03 && Math.max(...y)>.16 && Math.max(...y)<.36);
      assert.equal(m.colors.length,m.triangles*12);
    }
  }
});
