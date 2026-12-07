import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TERRAIN_PALETTE } from "../src/climate.ts";

const doc = readFileSync(new URL("../docs/FAUNA_ARCHITECTURE.md", import.meta.url), "utf8");
const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");

/** Every owner-requested species for WP-S010-009-002. */
const SPECIES = [
  "goats", "sheep", "pigs", "horses", "gazelles", "crows", "eagles",
  "pigeons", "rabbits", "cows", "buffaloes", "ducks", "frogs",
] as const;

const heading = (title: string) => {
  const start = doc.indexOf(`## ${title}`);
  assert.ok(start >= 0, `FAUNA_ARCHITECTURE.md has no heading starting "## ${title}"`);
  const next = doc.indexOf("\n## ", start + 3);
  return doc.slice(start, next < 0 ? undefined : next);
};

test("the fauna architecture covers all thirteen owner-requested species in one habitat matrix", () => {
  const matrix = heading("6. Species habitat matrix");
  for (const species of SPECIES) {
    // A matrix row must both name the species and carry a habitat cell.
    const row = matrix.split("\n").find((line) => line.startsWith(`| ${species} |`));
    assert.ok(row, `habitat matrix has no row for ${species}`);
    assert.match(row!, /`[a-z-]+`/, `${species} row has no terrain class`);
  }
  // The matrix must be exactly the requested roster, with no invented species rows.
  const rows = matrix.split("\n").filter((line) => /^\| [a-z]+ \|/.test(line));
  assert.equal(rows.length, SPECIES.length, `expected ${SPECIES.length} species rows, found ${rows.length}`);
});

test("every terrain class named in the matrix is a real TerrainClass value", () => {
  const matrix = heading("6. Species habitat matrix");
  const real = new Set(Object.keys(TERRAIN_PALETTE));
  const claimed = new Set<string>();
  for (const match of matrix.matchAll(/`([a-z][a-z-]*)`/g)) {
    const token = match[1];
    // Skip prose tokens that are not terrain classes.
    if (["required", "none", "never", "drove", "allowed", "wild", "domestic"].includes(token)) continue;
    if (real.has(token)) { claimed.add(token); continue; }
    // A backticked token in the matrix must be a terrain class or a known keyword.
    assert.fail(`matrix names "${token}", which is not a TerrainClass`);
  }
  // The matrix must exercise the real taxonomy rather than a private vocabulary.
  for (const required of ["grassland", "meadow", "highland", "cliff", "lake", "dryland", "temperate-forest"])
    assert.ok(claimed.has(required), `matrix never uses the real terrain class "${required}"`);
});

test("the SEED / Simulation / renderer authority contract is stated", () => {
  for (const phrase of [
    /Campaign SEED[^\n]*fixes/i,
    /Simulation[^\n]*authorizes/i,
    /Presentation[^\n]*only draws/i,
  ]) assert.match(doc, phrase, `missing authority statement ${phrase}`);

  // The invariants must include the non-negotiable ones.
  for (const invariant of ["I1", "I2", "I3", "I4", "I5", "I6", "I7", "I8", "I9", "I10"])
    assert.match(doc, new RegExp(`\\*\\*${invariant}\\.`), `missing invariant ${invariant}`);

  // It must agree with the immutable README core rule rather than inventing a new one.
  assert.match(readme, /Player advises . AI Character decides . Simulation validates . World reacts?/i,
    "README core authority rule changed or moved");
});

test("hard negatives, persistence and no-camera-spawning are specified", () => {
  assert.match(doc, /Hard negatives \(tested\)/i, "no explicit illegal-habitat negatives");
  for (const negative of ["ducks on", "Cows inside", "Eagles on", "Gazelles on"])
    assert.ok(doc.includes(negative), `missing hard negative "${negative}"`);
  assert.match(doc, /No camera spawning|no "spawn when looked at"/i, "camera-authored life is not forbidden");
  assert.match(doc, /Persistence/i, "persistence contract missing");
});

test("the 3D asset plan stays inside the measured PlayCanvas batch limits", () => {
  // R4 facts that a naive plan would violate.
  assert.match(doc, /65535/, "batch vertex ceiling not recorded");
  assert.match(doc, /128 instances on low-end \/ 1024 on high-end/, "instance limits not recorded");
  // Skinning would exclude instances from batching, so the plan must say so.
  assert.match(doc, /No per-animal skeletal skinning/i, "skinning ban missing");
  assert.match(doc, /one \[?\*?static mesh|One low-poly static mesh/i, "static mesh rule missing");
});

test("all thirteen species have concrete acceptance scenes and testable contracts", () => {
  const scenes = heading("10. Concrete acceptance scenes");
  assert.ok(scenes.split("\n").filter((line) => line.startsWith("| ") && !line.startsWith("|---")).length >= 7,
    "expected at least 7 acceptance scenes");
  const contracts = heading("11. Testable contracts");
  for (const contract of ["Determinism", "Habitat legality", "Ownership", "No camera spawning", "No teleport", "Persistence", "Budget", "Accessibility"])
    assert.ok(contracts.includes(contract), `missing contract "${contract}"`);
});

test("the document cites dated public sources", () => {
  const references = heading("13. References");
  const urls = references.match(/https?:\/\/[^\s)]+/g) ?? [];
  assert.ok(urls.length >= 5, `expected at least 5 cited URLs, found ${urls.length}`);
  assert.match(references, /doi:10\.1146\/annurev\.ecolsys\.110308\.120159/, "Elith & Leathwick citation missing");
  assert.match(references, /doi:10\.1111\/j\.1461-0248\.2008\.01277\.x/, "Kearney & Porter citation missing");
  assert.match(references, /doi:10\.1145\/37401\.37406/, "Reynolds boids citation missing");
});

test("the historical research WP is honestly labelled, not runtime evidence", () => {
  assert.match(doc, /VISUAL: N\/A \(research-only; no runtime visuals modified\)/);
  assert.match(doc, /does \*\*not\*\* claim that any animal exists/i);
});

const goodRabbitSite = { terrain: "meadow" as const, dryNaturalGround: true, outsideSettlement: true,
  waterClearanceM: 41, gradient: .2, elevation: 12 };

test("rabbit habitat fails closed on water, housing, poor terrain, steep slopes and missing measurements", async () => {
  const { isRabbitHabitat } = await import("../src/rabbit-warren.ts");
  assert.equal(isRabbitHabitat(goodRabbitSite), true);
  for (const invalid of [
    { ...goodRabbitSite, terrain: "tundra" as const },
    { ...goodRabbitSite, dryNaturalGround: false },
    { ...goodRabbitSite, outsideSettlement: false },
    { ...goodRabbitSite, waterClearanceM: 40 },
    { ...goodRabbitSite, waterClearanceM: NaN },
    { ...goodRabbitSite, gradient: .47 },
    { ...goodRabbitSite, elevation: NaN },
  ]) assert.equal(isRabbitHabitat(invalid), false);
});

test("a rabbit warren is keyed to its SEED territory and cannot invent a third valid animal", async () => {
  const { resolveRabbitWarren } = await import("../src/rabbit-warren.ts");
  const point = { lon: .001, lat: .001 }, sample = () => ({ ...goodRabbitSite }),
    warren = resolveRabbitWarren(point, "first-seed", "v1", sample);
  assert.ok(warren);
  assert.equal(warren.rabbits.length, 3);
  assert.equal(new Set(warren.rabbits.map(rabbit => rabbit.code)).size, 3);
  assert.ok(Object.isFrozen(warren.rabbits[0].position));
  assert.deepEqual(resolveRabbitWarren(warren.rabbits[2].position, "first-seed", "v1", sample), warren);
  const nextSeed = resolveRabbitWarren(point, "second-seed", "v1", sample);
  assert.notEqual(nextSeed?.code, warren.code);
  let probes = 0;
  assert.equal(resolveRabbitWarren(point, "first-seed", "v1", () =>
    ({ ...goodRabbitSite, dryNaturalGround: ++probes <= 2 })), null);
  assert.equal(probes, 9);
});

test("real SEED wilderness near Deep Sablewell resolves three rabbits with stable anchors and Fantasy actions", async () => {
  const [
    { rabbitActionAt, isRabbitHabitat },
    { seededRabbitWarrenAt, rabbitSiteAt },
    { places },
    { tickAtLocalTime },
  ] = await Promise.all([
    import("../src/rabbit-warren.ts"), import("../src/world-rabbit-warrens.ts"),
    import("../src/geography.ts"), import("../src/clock.ts"),
  ]);
  const wilderness = { lon: -3.036333503656097, lat: .6626764002659757 },
    warren = seededRabbitWarrenAt(wilderness);
  assert.ok(warren);
  assert.equal(warren.territory, "ADVISOR-0126-ALDERWICK/PLANET/v5/F5/L12/2264/3655");
  assert.equal(warren.rabbits.length, 3);
  assert.equal(seededRabbitWarrenAt(places[0].canonicalPosition), null, "no wild warren in a real city");
  assert.deepEqual(seededRabbitWarrenAt(warren.rabbits[1].position), warren,
    "reading through a different point in the territory does not move or replace animals");
  for (const rabbit of warren.rabbits) {
    assert.equal(isRabbitHabitat(rabbitSiteAt(rabbit.position)), true);
    assert.equal(rabbit.position.elevation, rabbitSiteAt(rabbit.position).elevation);
    const morning = tickAtLocalTime(2, 6 * 3600, rabbit.position.lon),
      night = tickAtLocalTime(2, 23 * 3600, rabbit.position.lon);
    assert.equal(rabbitActionAt(rabbit, morning), "forage");
    assert.equal(rabbitActionAt(rabbit, night), "rest");
    assert.equal(rabbitActionAt(rabbit, morning), "forage", "out-of-order reads retain identical activity");
  }
});

test("the baked rabbit GLBs use grounded metric geometry and fit both triangle tiers", async () => {
  const { parseGlb } = await import("../src/asset-meshes.ts");
  for (const [tier, minimum, maximum] of [["hero", 350, 900], ["close", 180, 450]] as const) {
    const file = readFileSync(new URL(`../src/models/rabbit_${tier}.glb`, import.meta.url)),
      bytes = Uint8Array.from(file), mesh = parseGlb(bytes.buffer);
    assert.ok(mesh.triangles >= minimum && mesh.triangles <= maximum, tier);
    assert.equal(mesh.indices.length, mesh.triangles * 3);
    assert.equal(mesh.colors.length, mesh.triangles * 3);
    assert.ok(mesh.indices.every(index => index < mesh.positions.length / 3));
    const heights = Array.from(mesh.positions).filter((_, i) => i % 3 === 1),
      forward = Array.from(mesh.positions).filter((_, i) => i % 3 === 2);
    assert.ok(mesh.positions.every(Number.isFinite));
    assert.equal(Math.min(...heights), 0, "feet contact the origin");
    assert.ok(Math.max(...heights) > .3 && Math.max(...heights) < .5, "rabbit is not inflated for visibility");
    assert.ok(Math.max(...forward) - Math.min(...forward) > .40 &&
      Math.max(...forward) - Math.min(...forward) < .46);
    const jsonBytes = new DataView(bytes.buffer).getUint32(12, true);
    const spec = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonBytes)));
    assert.deepEqual(spec.nodes, [{ mesh: 0 }], "loader ignores node transforms; geometry must already be baked");
    assert.equal(spec.skins, undefined);
    assert.equal(spec.animations, undefined);
    assert.equal(spec.textures, undefined);
  }
});

test("rabbit scene reads bounded canonical territory data and cancels stale queued view work", async () => {
  const [{ createRabbitSceneQuery, rabbitTerritoriesNear }, { resolveRabbitWarren }, config] = await Promise.all([
    import("../src/rabbit-scene-query.ts"), import("../src/rabbit-warren.ts"), import("../src/config.ts"),
  ]);
  const near = { lon: -3.036145383153004, lat: .6628480840180732 },
    far = { lon: 0, lat: 0 },
    territory = rabbitTerritoriesNear(near).keys().next().value;
  assert.ok(territory);
  const resolved = resolveRabbitWarren(near, config.WORLD_SEED, config.WORLD_FOUNDATION_VERSION, () => goodRabbitSite);
  assert.ok(resolved);
  let calls = 0;
  const queue: (() => void)[] = [], q = createRabbitSceneQuery(p => {
    calls++;
    return rabbitTerritoriesNear(p).keys().next().value === territory ? resolved : null;
  }, callback => queue.push(callback));
  q.request(near);
  q.step(); q.step();
  assert.equal(queue.length, 1, "one outstanding territory resolution");
  q.request(null); queue.shift()!();
  assert.equal(calls, 0, "departing far view never resolves the stale territory");
  q.request(near);
  for (let i = 0; i < 12; i++) { q.step(); queue.shift()?.(); }
  assert.equal(calls, rabbitTerritoriesNear(near).size);
  assert.ok(calls <= 9);
  const before = q.visible(near);
  assert.ok(before.length > 0);
  q.request(far);
  assert.deepEqual(q.visible(far), []);
  q.request(near); q.step();
  assert.deepEqual(q.visible(near), before, "view changes preserve canonical identity and grounded anchors");
  assert.equal(queue.length, 0);
  const seam = rabbitTerritoriesNear({ lon: Math.PI / 4, lat: 0 });
  assert.ok(seam.size <= 9);
  assert.ok(new Set([...seam.keys()].map(id => id.split("/L")[0])).size > 1,
    "close-band territory sampling crosses the cube seam");
});

test("foraging lowers a real mesh head in both LODs while leaving the feet, rear and topology intact", async () => {
  const [{ parseGlb }, { rabbitPoseMesh }] = await Promise.all([
    import("../src/asset-meshes.ts"), import("../src/rabbit-pose.ts"),
  ]);
  for (const tier of ["hero", "close"]) {
    const bytes = Uint8Array.from(readFileSync(new URL(`../src/models/rabbit_${tier}.glb`, import.meta.url))),
      rest = parseGlb(bytes.buffer), forage = rabbitPoseMesh(rest, "forage");
    assert.equal(rabbitPoseMesh(rest, "rest"), rest);
    assert.equal(forage.triangles, rest.triangles);
    assert.equal(forage.indices, rest.indices);
    assert.equal(forage.colors, rest.colors);
    let loweredNose = 0, contacts = 0;
    const welded = new Map<string, string>();
    for (let i = 0; i < rest.positions.length; i += 3) {
      const start = rest.positions.subarray(i, i + 3), end = forage.positions.subarray(i, i + 3);
      assert.ok(end.every(Number.isFinite) && end[1] >= 0, "mesh stays above its planted origin");
      if (start[1] < .105 || start[2] < -.012) assert.deepEqual(start, end);
      if (start[1] === 0) contacts++;
      if (start[2] > .13 && start[1] - end[1] > .06) loweredNose++;
      const key = start.join(), value = end.join();
      if (welded.has(key)) assert.equal(welded.get(key), value, "no cracks at palette boundaries");
      else welded.set(key, value);
    }
    assert.ok(loweredNose >= 3 && contacts >= 1, tier);
  }
});

test("rabbit forage travel is bounded, deterministic, and returns home at the end of each local window", async () => {
  const [{ rabbitStateAt, resolveRabbitWarren }, { tickAtLocalTime }, { greatCircleDistance }] = await Promise.all([
    import("../src/rabbit-warren.ts"), import("../src/clock.ts"), import("../src/planet.ts"),
  ]);
  const p = { lon: .001, lat: .001 }, warren = resolveRabbitWarren(p, "seed", "v1", () => goodRabbitSite);
  assert.ok(warren);
  const rabbit = warren.rabbits[0];
  assert.equal(rabbit.foragePath?.heights.length, 31);
  const duration = rabbit.foragePath!.travelSeconds;
  const at = (time: number) => rabbitStateAt(rabbit, tickAtLocalTime(2, time, rabbit.position.lon));
  for (const [begin, end] of [[5, 8], [16, 20]]) {
    const start = Array.from({ length: 601 }, (_, i) => begin * 3600 - 300 + i).find(t => at(t).action === "forage")!;
    const before = at(start - 1), leave = at(start), halfway = at(start + duration / 2), eating = at(start + duration),
      returning = at(start + (end - begin) * 3600 - duration / 2), back = at(start + (end - begin) * 3600);
    assert.equal(before.position, rabbit.position);
    assert.equal(leave.travel, "outbound");
    assert.ok(Math.abs(greatCircleDistance(rabbit.position, halfway.position) - 3.75) < .001);
    assert.ok(Math.abs(greatCircleDistance(rabbit.position, eating.position) - 7.5) < .001);
    assert.equal(eating.travel, null);
    assert.equal(returning.travel, "returning");
    assert.deepEqual(returning.position, halfway.position);
    assert.equal(returning.yaw, (halfway.yaw + 180) % 360);
    assert.equal(back.position, rabbit.position);
    assert.equal(back.action, "rest");
    assert.deepEqual(at(start + duration / 2), halfway, "replay must not depend on query order");
  }
  for (const blocked of [
    { ...goodRabbitSite, dryNaturalGround: false },
    { ...goodRabbitSite, outsideSettlement: false },
    { ...goodRabbitSite, waterClearanceM: 39 },
    { ...goodRabbitSite, elevation: goodRabbitSite.elevation + .5 },
  ]) {
    let queries = 0;
    const result = resolveRabbitWarren(p, "seed", "v1", () => (++queries <= 3 || queries % 2 === 0)
      ? goodRabbitSite : blocked);
    assert.ok(result);
    assert.deepEqual(result.rabbits.map(r => r.code), warren.rabbits.map(r => r.code));
    for (const r of result.rabbits) {
      assert.equal(r.foragePath, undefined, "a safe endpoint cannot authorize an unsafe interior sample");
      assert.equal(rabbitStateAt(r, tickAtLocalTime(2, 6 * 3600, r.position.lon)).position, r.position);
    }
    assert.ok(queries <= 9 + 3 * 5 * 30);
  }
});

test("all three real Deep Sablewell rabbit forage routes remain on dry final terrain", async () => {
  const [{ rabbitStateAt, isRabbitHabitat }, { rabbitSiteAt, seededRabbitWarrenAt }, { tickAtLocalTime }] = await Promise.all([
    import("../src/rabbit-warren.ts"), import("../src/world-rabbit-warrens.ts"), import("../src/clock.ts"),
  ]);
  const warren = seededRabbitWarrenAt({ lon: -3.036333503656097, lat: .6626764002659757 });
  assert.ok(warren);
  for (const rabbit of warren.rabbits) {
    assert.ok(rabbit.foragePath);
    assert.ok(Math.hypot(rabbit.foragePath.east, rabbit.foragePath.north) >= 5);
    const begin = tickAtLocalTime(2, 5 * 3600 - 301, rabbit.position.lon);
    const first = Array.from({ length: 602 }, (_, i) => begin + i)
      .find(t => rabbitStateAt(rabbit, t).travel === "outbound")!;
    for (let i = 0; i <= rabbit.foragePath.travelSeconds; i += 4) {
      const p = rabbitStateAt(rabbit, first + i).position, site = rabbitSiteAt(p);
      assert.ok(isRabbitHabitat(site));
      assert.ok(Math.abs(p.elevation - site.elevation) < .01, "canonical render anchor must stay within 1 cm of sampled ground");
    }
  }
});

test("a flooded ring shortens the route instead of jumping to distant dry ground", async () => {
  const [{ resolveRabbitWarren }, { greatCircleDistance }] = await Promise.all([
    import("../src/rabbit-warren.ts"), import("../src/planet.ts"),
  ]);
  const p = { lon: .001, lat: .001 },
    dry = resolveRabbitWarren(p, "seed", "v1", () => goodRabbitSite);
  assert.ok(dry);
  const flooded = resolveRabbitWarren(p, "seed", "v1", point => {
    const nearest = Math.min(...dry.rabbits.map(rabbit => greatCircleDistance(rabbit.position, point)));
    return nearest > 2.01 && nearest < 4 ? { ...goodRabbitSite, dryNaturalGround: false } : goodRabbitSite;
  });
  assert.ok(flooded);
  assert.deepEqual(flooded.rabbits.map(r => ({ code: r.code, position: r.position })), dry.rabbits.map(r => ({
    code: r.code, position: r.position,
  })));
  for (const rabbit of flooded.rabbits) {
    const path = rabbit.foragePath;
    assert.ok(path);
    assert.ok(Math.abs(Math.hypot(path.east, path.north) - 2) < .01);
  }
});

test("Deep Sablewell has one SEED-stable shared mouth and four or five legal distinct approaches", async () => {
  const [{ seededRabbitEntranceAt, seededRabbitWarrenAt, rabbitSiteAt }, { isRabbitHabitat }, { greatCircleDistance }] = await Promise.all([
    import("../src/world-rabbit-warrens.ts"), import("../src/rabbit-warren.ts"), import("../src/planet.ts"),
  ]);
  const point = { lon: -3.036333503656097, lat: .6626764002659757 },
    warren = seededRabbitWarrenAt(point), entrance = seededRabbitEntranceAt(point);
  assert.ok(warren && entrance);
  assert.equal(entrance.code, warren.code + "/ENTRANCE/0");
  assert.ok([4, 5].includes(entrance.approaches.length));
  assert.equal(new Set(entrance.approaches.map(p => p.rabbitCode)).size, entrance.approaches.length);
  assert.deepEqual(entrance.approaches.slice(0, 3).map(p => p.rabbitCode), warren.rabbits.map(r => r.code));
  assert.deepEqual(seededRabbitEntranceAt(entrance.mouth), entrance, "same territory queried in a different order");
  for (const { points } of entrance.approaches) {
    assert.equal(points[0], entrance.mouth);
    assert.equal(points.length, 9);
    for (const p of points) {
      const site = rabbitSiteAt(p);
      assert.ok(isRabbitHabitat(site));
      assert.equal(p.elevation, site.elevation);
    }
    assert.ok(Math.abs(points.slice(1).reduce((m, p, i) => m + greatCircleDistance(p, points[i]), 0) - 2) < .001);
    for (const other of entrance.approaches) if (other.points !== points)
      assert.ok(greatCircleDistance(points.at(-1)!, other.points.at(-1)!) >= .7);
  }
});

test("unsafe approach interiors cannot be skipped to create a partial or disconnected warren layout", async () => {
  const [{ proveRabbitEntrance }, { resolveRabbitWarren }, { greatCircleDistance }] = await Promise.all([
    import("../src/rabbit-warren-entrance.ts"), import("../src/rabbit-warren.ts"), import("../src/planet.ts"),
  ]);
  const warren = resolveRabbitWarren({ lon: .001, lat: .001 }, "seed", "v1", () => goodRabbitSite);
  assert.ok(warren);
  assert.ok(proveRabbitEntrance(warren, "seed", "v1", () => goodRabbitSite));
  for (const bad of [{ dryNaturalGround: false }, { outsideSettlement: false }, { elevation: 12.5 }]) {
    let samples = 0;
    const result = proveRabbitEntrance(warren, "seed", "v1", p => {
      samples++;
      const d = Math.min(...warren.rabbits.map(r => greatCircleDistance(p, r.position)));
      return d > .24 && d < 1.25 ? { ...goodRabbitSite, ...bad } : goodRabbitSite;
    });
    assert.equal(result, null);
    assert.ok(samples <= 39, "rejects at the first bad sample of each candidate fan");
  }
});

test("the shared approach arbitrates simultaneous arriving and leaving rabbits independent of input order", async () => {
  const { reserveRabbitCrossings } = await import("../src/rabbit-warren-crossing.ts");
  const requests = [
    { rabbitCode: "a", direction: "return" as const, due: 100 },
    { rabbitCode: "b", direction: "exit" as const, due: 100 },
    { rabbitCode: "c", direction: "return" as const, due: 101 },
  ];
  const schedule = reserveRabbitCrossings(requests);
  assert.deepEqual(reserveRabbitCrossings([...requests].reverse()), schedule);
  assert.deepEqual(schedule.map(c => [c.rabbitCode, c.start, c.end]), [
    ["a", 100, 188], ["b", 188, 276], ["c", 276, 364],
  ]);
});

test("a real shared warren varies its states while preserving identity and separation across arbitrary time queries", async () => {
  const [{ seededRabbitEntranceAt }, { reserveRabbitCrossings, rabbitCrossingsForDay, rabbitEntranceStatesAt },
    { localDayIndex, tickAtLocalTime }, { greatCircleDistance }] = await Promise.all([
    import("../src/world-rabbit-warrens.ts"), import("../src/rabbit-warren-crossing.ts"),
    import("../src/clock.ts"), import("../src/planet.ts"),
  ]);
  const entrance = seededRabbitEntranceAt({ lon: -3.036333503656097, lat: .6626764002659757 });
  assert.ok(entrance);
  const lon = entrance.mouth.lon, tick = (second: number) => tickAtLocalTime(2, second, lon);
  const day = localDayIndex(tick(12000), lon), schedule = rabbitCrossingsForDay(entrance, day);
  const at = (second: number) => rabbitEntranceStatesAt(entrance, tick(second));
  const first = schedule[0], firstStep = at(first.start + 16);
  assert.equal(firstStep.find(r => r.phase === "exiting")?.rabbitCode, first.rabbitCode);
  assert.ok(firstStep.some(r => r.phase === "inside" && r.position === null));
  assert.ok(at(23 * 3600).every(r => r.phase === "inside"));
  assert.deepEqual(at(first.start + 16), firstStep, "direct revisit after time jumps has no previous-view dependency");
  assert.deepEqual(rabbitEntranceStatesAt({ ...entrance, approaches: [...entrance.approaches].reverse() }, tick(first.start + 16)), firstStep);
  const available = new Set<string>();
  for (const event of schedule) {
    for (const second of [event.start - 1, event.start, event.start + 16, event.start + 32, event.end - 1, event.end]) {
      const states = at(second);
      for (const state of states) available.add(state.phase);
      assert.ok(states.filter(r => r.phase === "exiting" || r.phase === "returning").length <= 1);
      const visible = states.flatMap(r => r.position ? [r.position] : []);
      for (let i = 0; i < visible.length; i++) for (let j = i + 1; j < visible.length; j++)
        assert.ok(greatCircleDistance(visible[i], visible[j]) >= .7);
    }
  }
  for (const required of ["inside", "exiting", "linger", "returning"]) assert.ok(available.has(required), required);
  assert.deepEqual(reserveRabbitCrossings(schedule.map(({ rabbitCode, direction, due }) => ({ rabbitCode, direction, due }))), schedule);
});

test("a returning rabbit delayed by an occupied approach waits on its own legal landing", async () => {
  const [{ seededRabbitEntranceAt }, { rabbitCrossingsForDay, rabbitEntranceStatesAt },
    { localDayIndex, tickAtLocalTime }] = await Promise.all([
    import("../src/world-rabbit-warrens.ts"), import("../src/rabbit-warren-crossing.ts"), import("../src/clock.ts"),
  ]);
  const entrance = seededRabbitEntranceAt({ lon: -3.036333503656097, lat: .6626764002659757 });
  assert.ok(entrance);
  const lon = entrance.mouth.lon;
  for (let day = 2; day < 9; day++) {
    const time = (second: number) => tickAtLocalTime(day, second, lon);
    const plan = rabbitCrossingsForDay(entrance, localDayIndex(time(0), lon));
    const queued = plan.find(c => c.direction === "return" && c.start > c.due);
    if (!queued) continue;
    const check = (second: number) => rabbitEntranceStatesAt(entrance, time(second))
      .find(r => r.rabbitCode === queued.rabbitCode)!;
    assert.equal(check(queued.due).phase, "waiting");
    assert.deepEqual(check(queued.start - 1).position,
      entrance.approaches.find(p => p.rabbitCode === queued.rabbitCode)!.points.at(-1));
    assert.equal(check(queued.start).phase, "returning");
    assert.equal(check(queued.end).position, null);
    return;
  }
  assert.fail("expected a deterministic busy-mouth case on the reference SEED");
});

test("the exterior entrance remains a small 3D recess with earthen lip and dark end wall", async () => {
  const { rabbitEntranceMesh } = await import("../src/rabbit-entrance-mesh.ts");
  const mesh = rabbitEntranceMesh();
  assert.ok(mesh.triangles <= 110);
  assert.equal(mesh.colors.length, mesh.triangles * 3);
  for (let i = 0; i < mesh.triangles; i++) {
    const p = mesh.positions.subarray(i * 9, i * 9 + 9);
    const x = [p[0], p[3], p[6]], y = [p[1], p[4], p[7]], z = [p[2], p[5], p[8]];
    assert.ok(p.every(Number.isFinite) && x.every(v => Math.abs(v) < .8) &&
      y.every(v => v >= -.25 && v < .65) && z.every(v => v >= -1 && v < .75));
    if (mesh.colors[i * 3] === 3) assert.ok(z.every(v => v <= .121 && v >= -.401));
  }
  assert.equal(mesh.colors.filter((v, i) => i % 3 === 0 && v === 3).length, 16);
});

test("the exterior banks and worn soil follow a sloped canonical surface without opening vertex seams", async () => {
  const { rabbitEntranceMesh } = await import("../src/rabbit-entrance-mesh.ts");
  const flat = rabbitEntranceMesh();
  let calls = 0;
  const slope = (x: number, z: number) => .2 * x - .15 * z;
  const planted = rabbitEntranceMesh((x, z) => { calls++; return slope(x, z); });
  assert.deepEqual(planted.colors, flat.colors);
  assert.deepEqual(planted.indices, flat.indices);
  assert.ok(calls < flat.positions.length / 3, "shared coordinates do not re-query composed terrain");
  for (let i = 0; i < flat.positions.length; i += 3) {
    const [x, y, z] = flat.positions.subarray(i, i + 3);
    assert.ok(Math.abs(planted.positions[i + 1] - y - slope(x, z)) < 1e-7);
  }
});

test("the grounded entrance mesh binds to the same real Deep Sablewell site", async () => {
  const { seededRabbitSceneWarrenAt } = await import("../src/world-rabbit-warrens.ts");
  const warren = seededRabbitSceneWarrenAt({ lon: -3.036333503656097, lat: .6626764002659757 });
  assert.ok(warren && "entranceMesh" in warren);
  assert.equal(warren.entrance.code, warren.code + "/ENTRANCE/0");
  assert.equal(warren.entranceMesh.triangles, 106);
  assert.ok(warren.entranceMesh.positions.every(Number.isFinite));
});

test("both low passage poses retain their planted feet and keep the folded silhouette below 30 cm", async () => {
  const [{ parseGlb }, { rabbitPoseMesh }] = await Promise.all([
    import("../src/asset-meshes.ts"), import("../src/rabbit-pose.ts"),
  ]);
  for (const tier of ["hero", "close"]) {
    const bytes = Uint8Array.from(readFileSync(new URL(`../src/models/rabbit_${tier}.glb`, import.meta.url)));
    const source = parseGlb(bytes.buffer), tucked = rabbitPoseMesh(source, "tucked");
    assert.equal(tucked.triangles, source.triangles);
    const y = [...tucked.positions].filter((_, i) => i % 3 === 1);
    assert.equal(Math.min(...y), 0);
    assert.ok(Math.max(...y) < .30);
    for (let i = 0; i < tucked.positions.length; i += 3) {
      assert.equal(tucked.positions[i], source.positions[i]);
      assert.equal(tucked.positions[i + 2], source.positions[i + 2]);
      if (source.positions[i + 1] <= .08) assert.equal(tucked.positions[i + 1], source.positions[i + 1]);
    }
  }
});

test("a shared warren never emits the old independent anchors when the camera moves away from its mouth", async () => {
  const [{ seededRabbitSceneWarrenAt }, { createRabbitSceneQuery }, { greatCircleDistance }] = await Promise.all([
    import("../src/world-rabbit-warrens.ts"), import("../src/rabbit-scene-query.ts"), import("../src/planet.ts"),
  ]);
  const warren = seededRabbitSceneWarrenAt({ lon: -3.036333503656097, lat: .6626764002659757 });
  assert.ok(warren && "entrance" in warren);
  const previous = warren.rabbits.map(r => r.position).find(p => greatCircleDistance(p, warren.entrance.mouth) > 90);
  assert.ok(previous);
  const queue: (() => void)[] = [];
  const query = createRabbitSceneQuery(() => warren, fn => queue.push(fn));
  query.request(previous);
  for (let i = 0; i < 9; i++) { query.step(); queue.shift()?.(); }
  assert.deepEqual(query.entrances(previous), []);
  assert.deepEqual(query.visible(previous), []);
});

test("the first passage anchor is physically below ground so the low pose cannot appear over the rear bank", async () => {
  const { seededRabbitEntranceAt, rabbitSiteAt } = await import("../src/world-rabbit-warrens.ts");
  const entrance = seededRabbitEntranceAt({ lon: -3.036333503656097, lat: .6626764002659757 });
  assert.ok(entrance);
  assert.ok(rabbitSiteAt(entrance.throat[0]).elevation - entrance.throat[0].elevation > .40);
  assert.ok(entrance.mouth.elevation > entrance.throat[2].elevation);
});

test("five delayed exits with early return requests still allow the whole forage loop", async () => {
  const { reserveRabbitOutings } = await import("../src/rabbit-warren-crossing.ts");
  const outings = Array.from({ length: 5 }, (_, i) => ({ rabbitCode: `rabbit/${i}`, depart: 180,
    preferredReturn: 780, outsideSeconds: 2 * 240 + 120 }));
  const plan = reserveRabbitOutings(outings);
  assert.deepEqual(plan, reserveRabbitOutings([...outings].reverse()));
  const late = plan.filter(c => c.rabbitCode === "rabbit/4");
  assert.deepEqual(late.map(c => [c.direction, c.due, c.start, c.end]), [
    ["exit", 180, 532, 620], ["return", 1220, 1220, 1308],
  ]);
});

test("the shared warren forages over dry ground and reaches its own landing before entering", async () => {
  const [{ seededRabbitEntranceAt, rabbitSiteAt }, { rabbitCrossingsForDay, rabbitEntranceStatesAt }, { isRabbitHabitat },
    { localDayIndex, tickAtLocalTime }, { greatCircleDistance }] = await Promise.all([
    import("../src/world-rabbit-warrens.ts"), import("../src/rabbit-warren-crossing.ts"), import("../src/rabbit-warren.ts"),
    import("../src/clock.ts"), import("../src/planet.ts"),
  ]);
  const entrance = seededRabbitEntranceAt({ lon: -3.036333503656097, lat: .6626764002659757 });
  assert.ok(entrance);
  const time = (second: number) => tickAtLocalTime(2, second, entrance.mouth.lon),
    plan = rabbitCrossingsForDay(entrance, localDayIndex(time(0), entrance.mouth.lon));
  assert.ok(entrance.approaches.every(p => p.forage && Math.hypot(p.forage.east, p.forage.north) >= 5));
  for (const approach of entrance.approaches) {
    const { rabbitCode, forage } = approach;
    const exit = plan.find(c => c.rabbitCode === rabbitCode && c.direction === "exit");
    if (!exit) continue;
    const home = plan.find(c => c.rabbitCode === rabbitCode && c.direction === "return")!,
      at = (seconds: number) => rabbitEntranceStatesAt(entrance, time(seconds)).find(s => s.rabbitCode === rabbitCode)!,
      landing = approach.points.at(-1)!, retreat = at(home.due - forage!.travelSeconds),
      arrives = at(home.due);
    assert.equal(retreat.phase, "forage-inbound");
    assert.ok(Math.abs(greatCircleDistance(landing, retreat.position!) - Math.hypot(forage!.east, forage!.north)) < .01);
    assert.equal(greatCircleDistance(landing, arrives.position!), 0);
    for (let t = exit.end; t < home.start; t += 8) {
      const p = at(t).position!;
      for (const other of rabbitEntranceStatesAt(entrance, time(t)))
        if (other.rabbitCode !== rabbitCode && other.position) assert.ok(greatCircleDistance(other.position, p) >= .70);
      const site = rabbitSiteAt(p);
      assert.ok(isRabbitHabitat(site));
      assert.ok(Math.abs(site.elevation - p.elevation) < .01);
    }
    assert.deepEqual(at(home.due - forage!.travelSeconds), retreat);
  }
});

test("shared-warren hop is deterministic, grounded at either end and never plays in the passage", async () => {
  const [{ rabbitForageHop, rabbitPoseMesh }, { seededRabbitEntranceAt }, { rabbitCrossingsForDay, rabbitEntranceStatesAt },
    { localDayIndex, tickAtLocalTime }, { parseGlb }] = await Promise.all([
    import("../src/rabbit-pose.ts"), import("../src/world-rabbit-warrens.ts"), import("../src/rabbit-warren-crossing.ts"),
    import("../src/clock.ts"), import("../src/asset-meshes.ts"),
  ]);
  const entrance = seededRabbitEntranceAt({ lon: -3.036333503656097, lat: .6626764002659757 });
  assert.ok(entrance);
  const time = (second: number) => tickAtLocalTime(2, second, entrance.mouth.lon),
    events = rabbitCrossingsForDay(entrance, localDayIndex(time(0), entrance.mouth.lon)),
    exit = events.find(e => e.direction === "exit")!,
    home = events.find(e => e.direction === "return" && e.rabbitCode === exit.rabbitCode)!,
    at = (t: number) => rabbitEntranceStatesAt(entrance, time(t)).find(s => s.rabbitCode === exit.rabbitCode)!;
  assert.equal(at(exit.start + 5).forageStride, undefined);
  assert.equal(at(home.start + 5).forageStride, undefined);
  const seen = new Set();
  for (let t = exit.end; t < home.start; t++) {
    const s = at(t);
    if (!s.forageStride) continue;
    const { elapsed, duration } = s.forageStride, hop = rabbitForageHop(elapsed, duration);
    assert.ok(elapsed >= 0 && elapsed < duration);
    assert.ok(hop.liftM >= 0 && hop.liftM <= .106);
    assert.equal(hop.liftM > 0, hop.pose === "hop-flight");
    if (elapsed === 0) assert.equal(hop.pose, "rest");
    assert.equal(rabbitForageHop(duration, duration).liftM, 0);
    seen.add(s.phase + "/" + hop.pose);
    assert.deepEqual(at(t), s);
  }
  for (const direction of ["outbound", "inbound"]) for (const pose of ["hop-gather", "hop-flight", "hop-land"])
    assert.ok(seen.has(`forage-${direction}/${pose}`));
  for (const tier of ["hero", "close"]) {
    const raw = Uint8Array.from(readFileSync(new URL(`../src/models/rabbit_${tier}.glb`, import.meta.url)));
    const source = parseGlb(raw.buffer);
    for (const pose of ["hop-gather", "hop-flight", "hop-land"] as const) {
      const mesh = rabbitPoseMesh(source, pose);
      assert.equal(mesh.triangles, source.triangles);
      assert.notDeepEqual(mesh.positions, source.positions);
      if (pose !== "hop-flight") {
        for (let i = 1; i < source.positions.length; i += 3)
          if (source.positions[i] <= .055) assert.equal(mesh.positions[i], source.positions[i]);
      }
    }
  }
});
