import { forestCoarseWeight, forestDetailZoomBand } from "../src/forest-detail-zoom.ts";
import { estimateGeometryBytes } from "../src/streaming.ts";
import { detailTerrainResolution } from "../src/geometry-core.ts";
import { test } from "node:test";
import { ResidentQueryQueue } from "../src/resident-query.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cameraElevationForHalfHeight, LOCAL_CAMERA_ELEVATION, viewBounds } from "../src/world-core.ts";
import {
  cellAt,
  finalSurfaceAt,
  finalSurfaceLocalSlopeAt,
  finalSurfaceRenderChannelsAt,
  finalSurfaceTelemetry,
  cellSeed,
  regionSeed,
  districtSeed,
  featuresFor,
  settlementFrontDoorWalkway,
  heightAt,
  selectTiles,
  tileAt,
  tileForPosition,
  finalSurfaceEvidenceAnchors,
  WORLD_SEED,
  WORLD_MIN,
  MAX_LEVEL,
} from "../src/world.ts";
import { buildTile } from "../src/geometry.ts";
import {
  continents,
  countries,
  cities,
  villages,
  places,
  nearestPlace,
  nearestSurfacePlace,
  roads,
  roadJunctions,
  roadNetworkTelemetry,
  roadDistanceAt,
} from "../src/geography.ts";
import { criticalSites, nearestCriticalSiteAt, nearbyCriticalSites, siteAccessRoads } from "../src/sites.ts";
import { roadFragmentsInBounds } from "../src/continuity-corridor.ts";
import { MACRO_PLAN, macroSampleAt } from "../src/macro-geography.ts";
import { WORLD_FOUNDATION_VERSION } from "../src/config.ts";
import {
  CANONICAL_PLANET_CIRCUMFERENCE,
  CANONICAL_PLANET_RADIUS,
  CANONICAL_METRES_PER_SOURCE_UNIT,
  SOURCE_PRESENTATION_WIDTH,
  greatCircleDistance,
  lonLatToSource,
  sourceToLonLat,
  wrapSourceX,
} from "../src/planet.ts";
import {
  DIFFICULT_TERRAIN_WALK_SPEED_MPS,
  GOOD_ROAD_WALK_SPEED_MPS,
  MIN_VILLAGE_FASTEST_DISTANCE_M,
  MIN_VILLAGE_WALK_FANTASY_SECONDS,
  OPEN_GROUND_WALK_SPEED_MPS,
  fantasyTravelSeconds,
  realSecondsForFantasy,
} from "../src/travel.ts";
import { LazySimulation, summaryAt, residentAt, populationOf } from "../src/simulation.ts";
import { FantasyClock, TIME_SCALE } from "../src/clock.ts";


import { terrainTint } from "../src/geometry-core.ts";

import { composeFinalSurface, type SurfaceBase, type SurfaceModifier } from "../src/final-surface.ts";
import { climateSampleAt } from "../src/climate.ts";
import { landformAt, wildernessTerrainAt } from "../src/wilderness-terrain.ts";
import { naturalSurfaceAt, naturalElevationAt, naturalWaterKindAt } from "../src/hydrology.ts";
import { sparseNaturalWildernessWaterKindAt } from "../src/natural-surface-mesh.ts";


test("WP #105 forest 64/128/256 LODs retain canonical pigment grid spacing", () => {
  const fine=64/detailTerrainResolution(64);
  const village=128/detailTerrainResolution(128);
  const province=256/detailTerrainResolution(256);
  assert.equal(fine,4);
  assert.equal(village,fine,
    "64→128 transition must not resample the forest stand pattern");
  assert.equal(province,village,
    "128→256 transition must not turn a 0.2% zoom into coarse forest polygons");
  assert.equal(detailTerrainResolution(32),16,
    "closer detail keeps its existing grid");
  assert.equal(detailTerrainResolution(512),16,
    "unobserved larger tile budgets and preview sampling remain unchanged");
});

test("opt-in low-angle relief expands real streamed camera footprint without changing zoom", () => {
  const ordinary = { x: 0, z: 0, halfHeight: 12, aspect: 1, yaw: 0, pixels: 1080 },
    normal = viewBounds(ordinary),
    relief = viewBounds({ ...ordinary, elevationAngle: Math.PI / 6 });
  assert.equal(relief.rx, normal.rx,
    "actual horizontal zoom/SEED coordinates remain unchanged");
  assert.ok(relief.rz > normal.rz,
    "real low-angle camera sees more terrain along its ground footprint");
  assert.deepEqual(viewBounds({ ...ordinary, elevationAngle: undefined }), normal,
    "return to standard map angle restores the original exact tile bounds");
});

test("pure zoom leaves the local camera pitch unchanged across Hero, Close and overview magnifications", () => {
  const initial = cameraElevationForHalfHeight(230);
  assert.equal(initial, LOCAL_CAMERA_ELEVATION);
  for (const halfHeight of [0.18, 0.2, 0.5, 1, 2, 4, 18, 70, 230, 900, 2000, 15000]) {
    assert.equal(cameraElevationForHalfHeight(halfHeight), initial,
      `zoom to halfHeight=${halfHeight} silently tilted the camera`);
  }
});

test("S009 dry grade excludes only provably out-of-range settlement pads", () => {
  // Independent original nearest choice remains authoritative if any nearby
  // pad or the offset keep could influence this source coordinate.
  for (const settlement of places.slice(0, 12))
    for (const dz of [-300, -110, -44, -28, 0, 44, 110, 300])
      for (const dx of [-120, 0, 120]) {
        const x = settlement.x + dx, z = settlement.z + dz,
          original = nearestPlace(x, z),
          filtered = nearestSurfacePlace(x, z);
        if (filtered) {
          assert.equal(filtered, original, "the original nearest-place tie/order must remain");
          continue;
        }
        if (!original) continue;
        const padRadius = original.kind === "city" ? 1400 : 420,
          padDistanceM = Math.hypot(
            wrapSourceX(x - original.x) * Math.cos(original.canonicalPosition.lat),
            z - original.z,
          ) * CANONICAL_METRES_PER_SOURCE_UNIT,
          keepDistance = Math.hypot(
            wrapSourceX(x - (original.x - 30)), z - (original.z - 28),
          );
        assert.ok(padDistanceM >= padRadius + 180,
          "excluded nearest place cannot own any settlement terrace");
        assert.ok(keepDistance >= 16,
          "excluded nearest place cannot own the offset keep pad");
      }
});

test("S009 terrain coverage reuses exact canonical surface for every vertex tint", () => {
  // The noncached API remains an independent reference. These same values
  // determine the actual coverage quad elevation and palette before/after reuse.
  const bridge = finalSurfaceEvidenceAnchors().bridge;
  const samples = [
    ...villages.slice(0, 4).map(({ x, z }) => ({ x, z })),
    bridge,
    { x: 0, z: 0 },
    { x: SOURCE_PRESENTATION_WIDTH / 4, z: -SOURCE_PRESENTATION_WIDTH / 6 },
    { x: -SOURCE_PRESENTATION_WIDTH / 4, z: SOURCE_PRESENTATION_WIDTH / 8 },
  ];
  for (const { x, z } of samples) {
    const surface = finalSurfaceRenderChannelsAt(x, z);
    for (const scale of [8, 64, 512]) {
      const height = surface.water.kind === "none" ? surface.groundHeight : surface.water.level;
      const step = scale / 8;
      assert.deepEqual(
        terrainTint(x, z, scale, height, step, false, surface),
        terrainTint(x, z, scale, height, step, false),
        `same opaque colour for exactly sampled coverage surface ${x}/${z} at ${scale}`,
      );
    }
  }
});


test("S009 immutable composed point reuse preserves exact slope, bridge and render authority", () => {
  const bridge = finalSurfaceEvidenceAnchors().bridge;
  const samples = [
    bridge,
    ...villages.slice(0, 3).map(({ x, z }) => ({ x: x + 0.125, z: z + 0.375 })),
    { x: 0.8125, z: 0.1875 },
  ];
  for (const { x, z } of samples) {
    // Exercise the render-first order that formerly recomposed everything
    // during the next full legal check, including its four slope probes.
    const render = finalSurfaceRenderChannelsAt(x, z);
    const ground = finalSurfaceAt(x, z);
    assert.deepEqual({
      groundHeight: render.groundHeight, groundMaterial: render.groundMaterial,
      water: render.water, vegetationDensityScale: render.vegetationDensityScale,
    }, {
      groundHeight: ground.groundHeight, groundMaterial: ground.groundMaterial,
      water: ground.water, vegetationDensityScale: ground.vegetationDensityScale,
    });
    const repeated = finalSurfaceRenderChannelsAt(x, z);
    assert.deepEqual(repeated, render);
    assert.deepEqual(finalSurfaceAt(x, z), ground,
      "cached composition must never change full walkability, traversal or bridge ownership");
  }
  const state = finalSurfaceTelemetry();
  assert.ok(state.composedCacheHits > 0,
    "second render or overlapping legal queries must reuse identical immutable composition");
  assert.ok(state.composedCacheSize <= state.composedCacheLimit,
    "composed surface cache must remain memory-bounded");
  assert.equal(state.composedCacheBytesEstimated, state.composedCacheSize * 1024);
});

test("S009 shoreline cut water-only probe exactly matches the natural surface", () => {
  const crossing = finalSurfaceEvidenceAnchors().bridge;
  const samples = [
    crossing,
    ...[-12, -6, -3, 0, 3, 6, 12].map(dx => ({ x: crossing.x + dx, z: crossing.z })),
    ...villages.slice(0, 8).map(({ x, z }) => ({ x, z })),
    ...[-1, 0, 1].flatMap(dx => [-1, 0, 1].map(dz => ({
      x: dx * SOURCE_PRESENTATION_WIDTH / 3,
      z: dz * SOURCE_PRESENTATION_WIDTH / 7,
    }))),
  ];
  let wet = 0, dry = 0;
  for (const { x, z } of samples) {
    const original = naturalSurfaceAt(x, z).water.kind,
      waterOnly = naturalWaterKindAt(x, z);
    assert.equal(waterOnly, original,
      `shoreline cut must use original natural-water truth at ${x}/${z}`);
    if (original === "none") dry++;
    else wet++;
  }
  assert.ok(wet > 0 && dry > 0, "probe must cover both legal dry ground and genuine water");
});

test("S009 wet route probes discard only site pads, never water or bridge authority", () => {
  const crossing = finalSurfaceEvidenceAnchors().bridge;
  const samples = [
    crossing,
    ...[-12, -6, -3, 0, 3, 6, 12].map(dx => ({ x: crossing.x + dx, z: crossing.z })),
    ...[-1, 0, 1].flatMap(dx => [-1, 0, 1].map(dz => ({
      x: dx * SOURCE_PRESENTATION_WIDTH / 3,
      z: dz * SOURCE_PRESENTATION_WIDTH / 7,
    }))),
  ];
  let wet = 0;
  for (const { x, z } of samples) {
    const water = wildernessTerrainAt(x, z, naturalSurfaceAt(x, z)).water;
    if (water.kind === "none") continue;
    wet++;
    const surface = finalSurfaceAt(x, z);
    assert.deepEqual(surface.water, water, "priority-9 site exclusion cannot rewrite natural water");
    for (const site of nearbyCriticalSites(x, z, 16, 1))
      assert.equal(surface.contributingModifierIds.includes(`${site.code}/PAD`), false,
        "a discarded wet site pad cannot become a canonical contributor");
    if (surface.deckHeight === null)
      assert.equal(surface.walkable, false, "unbridged wet ground remains blocked");
    else
      assert.equal(surface.traversal, "bridge", "a genuine deck remains the only wet passage");
  }
  assert.ok(wet > 0, "fixture must exercise real natural water");
});

test("S009 exact nearest-site hot path retains sorted winner at banks and wrap", () => {
  let checked = 0;
  for (const site of criticalSites.slice(0, 16)) {
    for (const offset of [0, 4, -6, 15.875, 16.125]) {
      for (const wrap of [-SOURCE_PRESENTATION_WIDTH, 0, SOURCE_PRESENTATION_WIDTH]) {
        const x = site.x + offset + wrap, z = site.z - offset / 5;
        assert.equal(nearestCriticalSiteAt(x, z, 16)?.code,
          nearbyCriticalSites(x, z, 16, 1)[0]?.code,
          `fast nearest-site winner must equal canonical sorted query at ${x}/${z}`);
        checked++;
      }
    }
  }
  for (const x of [0, SOURCE_PRESENTATION_WIDTH / 3, -SOURCE_PRESENTATION_WIDTH / 3])
    assert.equal(nearestCriticalSiteAt(x, SOURCE_PRESENTATION_WIDTH / 6, 16)?.code,
      nearbyCriticalSites(x, SOURCE_PRESENTATION_WIDTH / 6, 16, 1)[0]?.code,
      "empty or remote index lookup cannot invent a site");
  assert.ok(checked > 0, "test must include actual SEED-owned critical sites");
});

test("S009 wet neighbour ground never receives road or site earthwork", () => {
  // Independent composer contract behind the neighbour fast negative proof:
  // dry bank grading and optional wet bridge decks may change, but river,
  // ocean and lake beds retain the exact original SEED ground height.
  const modifiers: SurfaceModifier[] = [
    { id: "SEED/ROAD", priority: 8, weight: 1, targetGroundHeight:50,
      material:"Road", walkable:true, deckHeight:8 },
    { id: "SEED/SITE", priority: 9, weight: 1, targetGroundHeight:90,
      material:"Settlement", walkable:true },
  ];
  for (const kind of ["river", "lake", "ocean"] as const) {
    const base: SurfaceBase = {
      groundHeight:-2.25, material:kind==="river"?"River":kind==="lake"?"Lake":"Ocean",
      water:{kind,level:0,flowX:0,flowZ:0}, walkable:false,
      vegetationDensityScale:0,reservedUse:null,
    };
    for (const owners of [[], modifiers.slice(0,1), modifiers])
      assert.equal(composeFinalSurface(base, owners).groundHeight,base.groundHeight,
        `wet ${kind} natural bed may not be graded by road or site owners`);
    const crossing = composeFinalSurface(base,modifiers);
    assert.equal(crossing.surfaceHeight,8,"bridge top stays separate from wet bed");
    assert.equal(crossing.traversal,"bridge","original deck remains legal");
  }
});

test("S009 metre-grade neighbour height-only path equals four complete canonical surfaces", () => {
  const crossing = finalSurfaceEvidenceAnchors().bridge;
  const samples = [
    { x: crossing.x + 0.03125, z: crossing.z + 0.0625 },
    ...[0.125, 1.375, -4.125, 12.375].map(offset => ({
      x: crossing.x + offset, z: crossing.z - offset / 3,
    })),
    ...villages.slice(0, 4).map(({ x, z }) => ({
      x: x + 0.21875, z: z - 0.34375,
    })),
    { x: SOURCE_PRESENTATION_WIDTH / 3 + 0.125, z: -SOURCE_PRESENTATION_WIDTH / 8 },
    { x: -SOURCE_PRESENTATION_WIDTH / 3 - 0.125, z: SOURCE_PRESENTATION_WIDTH / 8 },
  ];
  for (const { x, z } of samples) {
    // Exercise the optimized first-use neighbour path before filling the full
    // composed-point cache via the independent original full-surface reference.
    const actual = finalSurfaceLocalSlopeAt(x, z),
      latitudeScale = Math.max(.1, Math.abs(Math.cos(sourceToLonLat(x, z).lat))),
      dx = 1 / (CANONICAL_METRES_PER_SOURCE_UNIT * latitudeScale),
      dz = 1 / CANONICAL_METRES_PER_SOURCE_UNIT,
      fullHeight = (sx: number, sz: number) =>
        finalSurfaceRenderChannelsAt(sx, sz).groundHeight,
      expected = Math.hypot(
        fullHeight(x + dx, z) - fullHeight(x - dx, z),
        fullHeight(x, z + dz) - fullHeight(x, z - dz),
      ) / 2;
    assert.equal(actual, expected,
      `ground-only neighbours must preserve exact full-surface metre grade at ${x}/${z}`);
    const full = finalSurfaceAt(x, z);
    assert.deepEqual(finalSurfaceAt(x, z), full,
      "partial neighbour probes must not corrupt full legal surface caching");
  }
});

test("S009 dry natural-surface elevation preserves independent canonical elevation", () => {
  // Independent elevation API stays the reference after per-query macro
  // reuse. River-bank grading is intentionally excluded from this fixture.
  let checked = 0;
  const samples = [
    ...villages.slice(0, 16).map(({ x, z }) => ({ x, z })),
    ...[-1, 0, 1].flatMap(dx => [-1, 0, 1].map(dz => ({
      x: dx * SOURCE_PRESENTATION_WIDTH / 4,
      z: dz * SOURCE_PRESENTATION_WIDTH / 16,
    }))),
  ];
  for (const { x, z } of samples) {
    const surface = naturalSurfaceAt(x, z);
    if (surface.water.kind !== "none" || surface.freshwaterDistanceSource < 20) continue;
    assert.equal(surface.groundHeight, naturalElevationAt(x, z),
      "dry canonical water-free material must retain exact elevation");
    checked++;
  }
  assert.ok(checked > 0, "fixture must exercise at least one dry-land station");
});

test("S009 early empty-tile water-only probe retains exact natural and local-lake classification", () => {
  const bridge = finalSurfaceEvidenceAnchors().bridge;
  const samples = [
    bridge,
    ...[-6, -2, 0, 2, 6].map(dx => ({ x: bridge.x + dx, z: bridge.z })),
    ...villages.slice(0, 8).map(({ x, z }) => ({ x, z })),
    ...[-1, 0, 1].map(v => ({
      x: v * SOURCE_PRESENTATION_WIDTH / 4,
      z: v * SOURCE_PRESENTATION_WIDTH / 11,
    })),
  ];
  for (const { x, z } of samples)
    assert.equal(
      sparseNaturalWildernessWaterKindAt(x, z),
      wildernessTerrainAt(x, z, naturalSurfaceAt(x, z)).water.kind,
      `8x8 early-exit probe must retain identical wilderness water at ${x}/${z}`,
    );
  const seam = samples.at(-1)!;
  assert.equal(
    sparseNaturalWildernessWaterKindAt(seam.x + SOURCE_PRESENTATION_WIDTH, seam.z),
    wildernessTerrainAt(seam.x + SOURCE_PRESENTATION_WIDTH, seam.z,
      naturalSurfaceAt(seam.x + SOURCE_PRESENTATION_WIDTH, seam.z)).water.kind,
    "source-wrap water membership must remain unchanged",
  );
});

test("S009 fast featureless-tile water probe preserves fully composed SEED water", () => {
  // Composition never changes base water, including a river deck and the
  // resident settlement. Release tests exercise the exact fast-path premise.
  const samples = [
    villages[0],
    finalSurfaceEvidenceAnchors().bridge,
    ...[[-1, 0], [0, 0], [1, .5], [-.75, -.5]].map(([x, z]) =>
      ({ x: x * SOURCE_PRESENTATION_WIDTH / 8,
        z: z * SOURCE_PRESENTATION_WIDTH / 8 })),
  ];
  for (const { x, z } of samples)
    assert.deepEqual(
      wildernessTerrainAt(x, z, naturalSurfaceAt(x, z)).water,
      finalSurfaceRenderChannelsAt(x, z).water,
      "fast negative proof must use the exact composed final-surface water channel",
    );
});

test("S009 adaptive clipped road fragments reuse canonical metric identity without changing distances", () => {
  const allRoads = [...roads, ...siteAccessRoads],
    byLine = new Map(allRoads
      .filter(road => road.centerline && road.centerline.length > 1)
      .map(road => [road.centerline!, road] as const)),
    bridge = finalSurfaceEvidenceAnchors().bridge;
  let reused = 0, checked = 0;
  for (const focus of [villages[0], bridge]) for (const level of [9, 11]) {
    const tile = tileForPosition(focus.x, focus.z, level);
    for (const fragment of roadFragmentsInBounds(allRoads, tile.minX, tile.minZ, tile.size)) {
      const source = fragment.centerline ? byLine.get(fragment.centerline) ?? fragment : fragment;
      if (source !== fragment) reused++;
      for (const point of [
        { x: tile.minX + tile.size / 2, z: tile.minZ + tile.size / 2 },
        { x: fragment.fromX, z: fragment.fromZ },
        { x: fragment.toX + SOURCE_PRESENTATION_WIDTH, z: fragment.toZ },
      ]) {
        assert.equal(roadDistanceAt(point.x, point.z, fragment),
          roadDistanceAt(point.x, point.z, source),
          "canonical road and tile fragment must preserve exact seam-safe polyline distance");
        checked++;
      }
    }
  }
  assert.ok(reused > 0, "real world adaptive tiles must exercise canonical polyline metric reuse");
  assert.ok(checked > 0);
});

test("S009 first validated resident preview never completes or accepts a stale worker shard", () => {
  const q = new ResidentQueryQueue(120, 60),
    request = { key: "start-village", placeCode: "start", x: 12, z: 18, radius: 5, limit: 8, tick: 300 };
  q.offer(request);
  const first = q.take()!;
  assert.ok(q.acceptsPreview(first.id, 300));
  assert.equal(q.busy, true, "the resident shard continues until the full deterministic batch");
  q.offer({ ...request, key: "new-focus", tick: 300 });
  assert.equal(q.acceptsPreview(first.id, 300), false, "a pan must reject the prior view's preview");
  q.offer(request);
  assert.equal(q.acceptsPreview(first.id, 421), false, "expired Simulation time rejects late preview");
  assert.ok(q.acceptsPreview(first.id, 300));
  const empty = { residents: [], query: { settlements: 1, candidateResidents: 1, evaluatedResidents: 1, returnedResidents: 0 } };
  assert.ok(q.complete(first.id, empty, 300), "only the actual full batch completes its flight");
  assert.equal(q.acceptsPreview(first.id, 300), false);
  assert.equal(q.busy, false);
});

test("S009 tile grid surface/tint reuse preserves both original mesh sampling paths", () => {
  // Each original detail corner used a fresh composed surface; each coverage
  // corner already cached the point but recomputed the tint's surface. Reusing
  // the exact same SEED channels must preserve all ground/water heights and
  // pigment values at their unchanged grid coordinates and footprint widths.
  for (const tile of [tileAt(8, 128, 128), tileAt(11, 1024, 1024), tileAt(8, 128, 64)]) {
    for (const terrainOnly of [false, true]) {
      const resolution = Math.min(terrainOnly ? 8 : 16, tile.size / 2),
        step = tile.size / resolution;
      for (const ix of [0, 1, resolution])
        for (const iz of [0, 1, resolution]) {
          const x = tile.minX + ix * step, z = tile.minZ + iz * step,
            channels = finalSurfaceRenderChannelsAt(x, z),
            y = terrainOnly && channels.water.kind !== "none"
              ? channels.water.level : channels.groundHeight,
            footprint = terrainOnly ? step : 0,
            expected = terrainTint(x, z, tile.size, y, footprint, !terrainOnly),
            reused = terrainTint(x, z, tile.size, y, footprint, !terrainOnly, channels);
          assert.deepEqual(reused, expected,
            `same SEED pigment at ${tile.key} ${ix}/${iz} coverage=${terrainOnly}`);
          assert.deepEqual(finalSurfaceRenderChannelsAt(x, z), channels,
            "tile grid tint must not change canonical surface authority");
        }
    }
  }
});

test("S009 constant surface pigments keep the exact seeded lake, river and road colours", () => {
  const anchors = [
    ...MACRO_PLAN.lakes.slice(0, 6).map(p => lonLatToSource(p.center.lon, p.center.lat)),
    ...MACRO_PLAN.continents.slice(0, 3).map(p => lonLatToSource(p.center.lon, p.center.lat)),
    ...roads.slice(0, 15).flatMap(p => [
      { x: p.fromX, z: p.fromZ },
      { x: p.toX, z: p.toZ },
    ]),
    ...villages.slice(0, 5).map(p => ({ x: p.x, z: p.z })),
  ];
  let uniformWater = 0;
  for (const { x, z } of anchors) {
    const surface = finalSurfaceRenderChannelsAt(x, z);
    let expected: number[] | undefined;
    if (surface.water.kind === "lake") {
      expected = [70, 124, 151];
      uniformWater++;
    } else if (surface.water.kind === "river") {
      const fall = landformAt(x, z);
      expected = fall?.f.kind === "waterfall" && Math.abs(fall.b) < 6
        ? [211, 232, 228] : [76, 128, 148];
      uniformWater++;
    } else if (surface.water.kind === "none" && surface.groundMaterial === "Road") {
      expected = [112, 92, 62];
    }
    if (!expected) continue;
    assert.deepEqual(terrainTint(x, z, 32, undefined, 0, true, surface), expected,
      `SEED material at ${x}/${z}`);
    assert.deepEqual(terrainTint(x, z, 32, undefined, 0, true), expected,
      `uncached SEED material at ${x}/${z}`);
  }
  assert.ok(uniformWater > 0, "seeded fixture must verify actual natural water pigments");
});

test("S009 climate reuses the exact canonical macro recipe without changing seeded material", () => {
  const anchors = [
    ...villages.slice(0, 5).map(p => ({ x: p.x, z: p.z })),
    ...roads.slice(0, 5).map(p => ({ x: p.fromX, z: p.fromZ })),
    ...MACRO_PLAN.lakes.slice(0, 3).map(p => lonLatToSource(p.center.lon, p.center.lat)),
    ...MACRO_PLAN.continents.slice(0, 3).map(p => lonLatToSource(p.center.lon, p.center.lat)),
    { x: 0, z: -SOURCE_PRESENTATION_WIDTH / 4 },
    { x: 0, z: SOURCE_PRESENTATION_WIDTH / 4 },
    { x: SOURCE_PRESENTATION_WIDTH / 2, z: 0 },
    { x: -SOURCE_PRESENTATION_WIDTH / 2, z: 0 },
    { x: SOURCE_PRESENTATION_WIDTH / 2 - 0.01, z: 1410 },
    { x: -SOURCE_PRESENTATION_WIDTH / 2 + 0.01, z: 1410 },
  ];
  for (const { x, z } of anchors) {
    const position = sourceToLonLat(x, z);
    const expected = climateSampleAt(position);
    const reused = climateSampleAt(position, undefined, macroSampleAt(position));
    assert.deepEqual(reused, expected, `canonical climate at ${x}/${z}`);
    // The render calls still resolve exactly identical pigments on this SEED.
    const surface = finalSurfaceRenderChannelsAt(x, z);
    assert.deepEqual(
      terrainTint(x, z, 32, undefined, 0, false, surface),
      terrainTint(x, z, 32, undefined, 0, false),
      `canonical pigment at ${x}/${z}`,
    );
  }
});

test("S009 emitted mesh tint reuses identical SEED final-surface channels", () => {
  // All values are actual canonical coordinates, including wet coast/lake,
  // dry settlement/road and polar samples. Renderer reuse changes no pigment.
  const anchors = [
    ...villages.slice(0, 3).map(p => ({ x: p.x, z: p.z })),
    ...roads.slice(0, 3).map(p => ({ x: p.fromX, z: p.fromZ })),
    ...MACRO_PLAN.lakes.slice(0, 2).map(p => lonLatToSource(p.center.lon, p.center.lat)),
    ...MACRO_PLAN.continents.slice(0, 2).map(p => lonLatToSource(p.center.lon, p.center.lat)),
    lonLatToSource(0, Math.PI / 2),
  ];
  for (const { x, z } of anchors) {
    const channels = finalSurfaceRenderChannelsAt(x, z);
    const before = terrainTint(x, z, 32, undefined, 0, false);
    const reused = terrainTint(x, z, 32, undefined, 0, false, channels);
    assert.deepEqual(reused, before, `same canonical pigment at ${x}/${z}`);
    assert.deepEqual(finalSurfaceRenderChannelsAt(x, z), channels,
      "render-only channel reuse cannot modify SEED composition");
  }
});

test("S009 render-only mesh channels match canonical water, height and material without changing legal traversal", () => {
  const anchors = [
    ...villages.slice(0, 3).map(place => ({ x: place.x, z: place.z })),
    ...roads.slice(0, 3).map(road => ({ x: road.fromX, z: road.fromZ })),
    ...MACRO_PLAN.continents.slice(0, 2).map(item => lonLatToSource(item.center.lon, item.center.lat)),
    ...MACRO_PLAN.lakes.slice(0, 2).map(item => lonLatToSource(item.center.lon, item.center.lat)),
    lonLatToSource(0, Math.PI / 2),
  ];
  let wet = 0;
  for (const { x, z } of anchors) {
    const sampled = finalSurfaceRenderChannelsAt(x, z);
    const authoritative = finalSurfaceAt(x, z);
    assert.deepEqual(
      { groundHeight: sampled.groundHeight, groundMaterial: sampled.groundMaterial, water: sampled.water },
      { groundHeight: authoritative.groundHeight, groundMaterial: authoritative.groundMaterial, water: authoritative.water },
      `renderer and Simulation must share exact SEED channels at ${x},${z}`,
    );
    if (sampled.water.kind !== "none") wet++;
    assert.deepEqual(finalSurfaceAt(x, z), authoritative,
      "render-only query cannot mutate cached traversal or walkability");
  }
  assert.ok(wet > 0, "test must include canonical natural water");
});

test("real front-wall doorstep approaches never enter a house or jump to a side street", () => {
  const metre = 1 / (2 * Math.PI * 637100 / 262144);
  const door = { x: 0, z: 0 };
  const street = (x: number, z: number) => ({ x: x * metre, z: z * metre, width: 2 * metre });
  const front = settlementFrontDoorWalkway(door, 0, street(0, 8));
  assert.ok(front, "a genuine street ahead of the painted wall admits an outward walkway");
  assert.ok(Math.abs(front.x) < 1e-9 && Math.abs(front.z / metre - 3.5) < 1e-6,
    "walkway is centred between the actual front-wall entrance and road edge");
  assert.ok(Math.abs(front.length / metre - 7) < 1e-6,
    "length excludes the road surface, never the width of the house");
  assert.equal(settlementFrontDoorWalkway(door, 0, street(8, 0)), null,
    "nearby junction side street may not draw a path through the house");
  assert.equal(settlementFrontDoorWalkway(door, 0, street(0, -8)), null,
    "road behind the building cannot become its front-wall approach");
  assert.ok(settlementFrontDoorWalkway(door, Math.PI / 2, street(8, 0)),
    "a correctly rotated SEED house keeps a corresponding legal frontage");
  const highLat = { x: 120, z: 24000 }, cosLat = Math.cos(24000 / 262144 * 2 * Math.PI),
    eastEightMetres = 8 * metre / cosLat;
  const polarFront = settlementFrontDoorWalkway(highLat, Math.PI / 2,
    { x: highLat.x + eastEightMetres, z: highLat.z, width: 2 * metre });
  assert.ok(polarFront && Math.abs(polarFront.length / metre - (8 - cosLat)) < .001,
    "high-latitude approach ends at the street edge in source space");
  assert.equal(settlementFrontDoorWalkway(door, 0, street(0, 1)), null,
    "sub-metre gaps do not add a decorative walkway into a street");
});

test("reloading cells in reverse order preserves all canonical content", () => {
  const coords = [
    [-203, -201],
    [-1, -1],
    [0, 0],
    [199, 199],
    [200, 200],
    [819, 1337],
  ];
  const baseline = coords.map(([x, z]) => cellAt(x, z));
  for (let i = coords.length - 1; i >= 0; i--)
    assert.deepEqual(cellAt(...(coords[i] as [number, number])), baseline[i]);
  assert.equal(new Set(baseline.map((c) => c.code)).size, coords.length);
  assert.equal(cellAt(-0.1, -0.1).x, -1);
  assert.match(
    cellAt(1, 1).code,
    /L1\/0\/0\/L2\/0\/0\/L3\/0\/0\/L4\/0\/0\/L5\/0\/0$/,
  );
});
test("all five source-detail seed levels compose correctly across negative boundaries", () => {
  for (const cx of [-101, -100, -11, -10, -1, 0, 9, 10, 99, 100])
    for (const cz of [-101, -1, 0, 100]) {
      const c = cellSeed(cx, cz),
        p = c.parent,
        d = p.parent,
        r = d.parent;
      assert.ok(c.x >= 0 && c.x < 2 && c.z >= 0 && c.z < 2);
      assert.ok(p.x >= 0 && p.x < 5 && p.z >= 0 && p.z < 5);
      assert.ok(d.x >= 0 && d.x < 10 && d.z >= 0 && d.z < 10);
      assert.equal(r.x * 100 + d.x * 10 + p.x * 2 + c.x, cx);
      assert.equal(r.z * 100 + d.z * 10 + p.z * 2 + c.z, cz);
      assert.ok(c.code.startsWith(p.code));
      assert.ok(p.code.startsWith(d.code));
      assert.ok(d.code.startsWith(r.code));
      assert.ok(r.code.startsWith(r.parent.code));
      assert.equal(d.code, districtSeed(cx, cz).code);
      assert.equal(r.code, regionSeed(cx, cz).code);
    }
});
test("source-detail regions inherit seeded macro land, island, lake and ocean authority", () => {
  const anchors = [
    ...MACRO_PLAN.continents.map((item) => item.center),
    ...MACRO_PLAN.islands.slice(0, 6).map((item) => item.center),
    ...MACRO_PLAN.lakes.slice(0, 3).map((item) => item.center),
    { lon: 0, lat: Math.PI / 2 },
  ];
  const seen = new Set<string>();
  for (const anchor of anchors) {
    const source = lonLatToSource(anchor.lon, anchor.lat),
      region = regionSeed(source.x / 2, source.z / 2),
      center = sourceToLonLat(region.x * 200 + 100, region.z * 200 + 100),
      macro = macroSampleAt(center),
      h = heightAt(source.x, source.z);
    seen.add(macro.domain);
    assert.equal(region.landform, macro.domain);
    if (macroSampleAt(anchor).land) assert.ok(h > 0);
    else assert.ok(h < 0);
  }
  assert.ok(seen.has("Mainland"));
  assert.ok(seen.has("Island"));
  assert.ok(seen.has("Lake"));
  assert.ok(seen.has("Ocean"));
});
test("render tiles cover the view without overlapping parent and child areas", () => {
  for (const halfHeight of [28, 97, 500, 3000]) {
    const view = { x: 0, z: 0, halfHeight, aspect: 1.7, yaw: 0, pixels: 768 };
    const tiles = selectTiles(view);
    assert.ok(tiles.length > 0 && tiles.length < 230);
    for (let i = 0; i < tiles.length; i++)
      for (let j = i + 1; j < tiles.length; j++) {
        const a = tiles[i],
          b = tiles[j];
        assert.ok(
          a.minX + a.size <= b.minX ||
            b.minX + b.size <= a.minX ||
            a.minZ + a.size <= b.minZ ||
            b.minZ + b.size <= a.minZ,
        );
      }
    for (let z = -halfHeight; z <= halfHeight; z += halfHeight / 5)
      for (
        let x = -halfHeight * 1.7;
        x <= halfHeight * 1.7;
        x += halfHeight / 5
      ) {
        if (
          x >= WORLD_MIN &&
          x < -WORLD_MIN &&
          z >= WORLD_MIN &&
          z < -WORLD_MIN
        )
          assert.ok(
            tiles.some(
              (t) =>
                x >= t.minX &&
                x < t.minX + t.size &&
                z >= t.minZ &&
                z < t.minZ + t.size,
            ),
          );
      }
  }
});
test("feature identity survives LOD changes and adjacent tile ownership is unique", () => {
  const parent = tileAt(12, 2048, 2048),
    a = tileAt(13, 4096, 4096),
    b = tileAt(13, 4097, 4096),
    c = tileAt(13, 4096, 4097),
    d = tileAt(13, 4097, 4097);
  const coarse = featuresFor(parent);
  const fine = [a, b, c, d].flatMap(featuresFor);
  assert.equal(new Set(fine.map((f) => f.code)).size, fine.length);
  assert.deepEqual(
    [...coarse].sort((a, b) => a.code.localeCompare(b.code)),
    fine.sort((a, b) => a.code.localeCompare(b.code)),
  );
  const mesh = buildTile(a),
    again = buildTile(a);
  assert.deepEqual(mesh, again);
  assert.ok(mesh.terrain.positions.every(Number.isFinite));
  assert.ok(mesh.terrain.positions.length > 0);
});

test("S009 only omits base terrain when canonical natural replacement actually exists", async () => {
  const { rebuildNaturalSurface } = await import("../src/natural-surface-mesh.ts");
  const { registerContinuityPatch } = await import("../src/continuity-runtime.ts");
  const empty = { positions:new Float32Array(), normals:new Float32Array(),
    colors:new Uint8Array(), indices:new Uint32Array() };
  const cases = [
    { tile:tileForPosition(villages[0].x,villages[0].z,10), replaces:true },
    { tile:tileAt(13,4096,4096), replaces:false },
  ];
  for (const {tile,replaces} of cases) {
    const original = buildTile(tile), expected = rebuildNaturalSurface(tile,original.terrain);
    registerContinuityPatch(tile.minX+tile.size/2,tile.minZ+tile.size/2);
    const preflight = rebuildNaturalSurface(tile,empty);
    assert.equal(preflight.replaced,replaces,
      "fixture must cover both adaptive replacement and mandatory coarse fallback");
    assert.equal(preflight.replaced,expected.replaced);
    const optimized = buildTile(tile,{skipBaseTerrain:preflight.replaced});
    if (preflight.replaced) {
      assert.equal(optimized.terrain.positions.length,0,
        "only adaptive detail tiles avoid the disposable base surface");
      optimized.terrain=preflight.geometry;
      original.terrain=expected.geometry;
    }
    assert.deepEqual(optimized,original,
      "all output terrain/roads/water/structures and mandatory fallback stay byte-identical");
  }
});

test("Alderwick retains legal S004 morphology across tile ownership", async () => {
  const { villages } = await import("../src/geography.ts");
  const { canonicalSettlementPopulation, settlementExteriorFor } = await import("../src/settlement-exterior.ts");
  const { finalSurfaceAt, tileForPosition, resolvedSettlementHomeDoorFor } = await import("../src/world.ts");
  const place = villages[0], tiles = new Map<string, ReturnType<typeof tileForPosition>>(),
    coarseTiles = new Map<string, ReturnType<typeof tileForPosition>>();
  for (let dz = -192; dz <= 192; dz += 32) for (let dx = -192; dx <= 192; dx += 32) {
    const tile = tileForPosition(place.x + dx, place.z + dz, 13), coarse = tileForPosition(place.x + dx, place.z + dz, 11);
    tiles.set(tile.key, tile); coarseTiles.set(coarse.key, coarse);
  }
  const marker = `/F/${place.id}/`, population = canonicalSettlementPopulation(place),
    // flatMap(featuresFor) would pass the array index as includeFpsHomes.
    features = [...tiles.values()].flatMap(tile=>featuresFor(tile,false)).filter((feature) => feature.code.includes(marker)),
    residences = features.filter((feature) => feature.kind === "residence");
  assert.equal(new Set(features.map((feature) => feature.code)).size, features.length);
  assert.ok(residences.length > 0, "starting village must materialize visible canonical residences");
  // The whole fine L13 envelope contains every lawful Alderwick household
  // after #1482. Preserve the actual owner, resolved doorway and no duplicates.
  const indexOfHome=(home:typeof residences[number])=>Number(home.ownerId?.split("/").at(-1));
  assert.equal(residences.length,population,"complete fine footprint must cover all lawful canonical households");
  assert.deepEqual(residences.map(r=>r.ownerId).sort(),Array.from({length:population},(_,index)=>`${place.code}/RESIDENT/${index}`).sort());
  for(const r of residences){
    const door=resolvedSettlementHomeDoorFor(place,indexOfHome(r));assert.ok(door,r.code);
    assert.deepEqual({x:r.entranceX,z:r.entranceZ},door,r.code+" exact native owner doorway");
  }
  // Retain the bounded below-population invariant on a real coarse map L11
  // covering the same settlement; ordinary stride2 excludes odd homes, while
  // existing actual guard reservations are deliberately kept at this LOD.
  const coarseFeatures=[...coarseTiles.values()].flatMap(tile=>featuresFor(tile,false)).filter(f=>f.code.includes(marker)),
    coarseHomes=coarseFeatures.filter(f=>f.kind==="residence"),
    guardEnd=6+settlementExteriorFor(place).gates.reduce((sum,gate)=>sum+gate.guardPosts.length*2,0),
    expected=residences.filter(r=>{const index=indexOfHome(r);return index%2===0||(index>=6&&index<guardEnd);});
  assert.equal(new Set(coarseFeatures.map(f=>f.code)).size,coarseFeatures.length);
  assert.ok(coarseHomes.length>0&&coarseHomes.length<population,"coarse map homes must remain bounded below canonical population");
  const identity=(r:typeof residences[number])=>({code:r.code,owner:r.ownerId,x:r.x,z:r.z,entranceX:r.entranceX,entranceZ:r.entranceZ});
  assert.ok(coarseHomes.every(r=>!r.fpsSupplement));
  assert.deepEqual(coarseHomes.map(identity).sort((a,b)=>a.code.localeCompare(b.code)),expected.map(identity).sort((a,b)=>a.code.localeCompare(b.code)));
  for (const kind of ["keep", "field", "service", "street", "gate"])
    assert.ok(features.some((feature) => feature.kind === kind), `missing ${kind}`);
  for (const feature of features.filter((item) => ["residence", "service", "keep", "field"].includes(item.kind))) {
    const surface = finalSurfaceAt(feature.x, feature.z);
    assert.equal(surface.water.kind, "none", `${feature.kind} must remain dry`);
    assert.ok(surface.walkable, `${feature.kind} must remain walkable`);
  }
});
test("S006 legally resolved guard homes remain rendered at coarser Street LOD", async () => {
  const { resolvedSettlementHomeDoorFor, tileForPosition } = await import("../src/world.ts");
  const { metresToSource } = await import("../src/physical-scale.ts");
  const place = villages[0], index = 7, door = resolvedSettlementHomeDoorFor(place, index);
  assert.ok(door, "fixture requires a physical SEED-owned guard doorway");
  // Level 11 is 128 source units and ordinary village home stride is 2.
  // Guard index 7 used to be removed solely by its odd index, even after its
  // actual lawful SEED frontage and possible replacement lot were resolved.
  const tiles = new Map<string, ReturnType<typeof tileForPosition>>();
  for (const dx of [-metresToSource(12), metresToSource(12)])
    for (const dz of [-metresToSource(12), metresToSource(12)]) {
      const tile = tileForPosition(door.x + dx, door.z + dz, 11);
      tiles.set(tile.key, tile);
    }
  const visible = [...tiles.values()].flatMap(featuresFor).filter(feature =>
    feature.kind === "residence" && feature.ownerId === `${place.code}/RESIDENT/${index}`);
  assert.equal(visible.length, 1, "a legal guard door must have exactly one rendered SEED-owned home at the same LOD");
  assert.equal(new Set(visible.map(feature => feature.code)).size, 1, "adjacent LOD tile ownership stays unique");
});

test("application source contains no random-number API or clock-driven world generation", () => {
  for (const file of [
    "world.ts",
    "geometry.ts",
    "geography.ts",
    "macro-geography.ts",
    "climate.ts",
    "simulation.ts",
    "tile-worker.ts",
    "main.ts",
    "travel.ts",
  ]) {
    const source = readFileSync(
      new URL(`../src/${file}`, import.meta.url),
      "utf8",
    );
    assert.doesNotMatch(
      source,
      /Math\.random\s*\(|getRandomValues\s*\(|randomUUID\s*\(/,
    );
    if (file !== "main.ts")
      assert.doesNotMatch(source, /Date\.now\s*\(|new Date\s*\(/);
  }
  assert.equal(WORLD_SEED, "ADVISOR-0126-ALDERWICK");
});
test("three continents preserve owner minimum country, city and village counts", () => {
  assert.equal(continents.length, 3);
  assert.ok(countries.length >= 30);
  assert.ok(cities.length >= 90);
  assert.ok(villages.length >= 270);
  for (const continent of continents)
    assert.ok(countries.some((c) => c.continent === continent.id));
  for (const country of countries)
    assert.ok(
      cities.some(
        (c) => c.continent === country.continent && c.country === country.id,
      ),
    );
  for (const city of cities)
    assert.ok(villages.some((v) => v.id.startsWith(city.id + "/")));
  for (const place of [...cities, ...villages])
    assert.ok(
      heightAt(place.x, place.z) > 0.1,
      `${place.name} must be on land`,
    );
  assert.equal(SOURCE_PRESENTATION_WIDTH / 2 ** MAX_LEVEL, 2);
  assert.notEqual(SOURCE_PRESENTATION_WIDTH, CANONICAL_PLANET_CIRCUMFERENCE);
});

test("canonical scale/travel foundation is versioned and all village pairs satisfy the fastest-speed minimum", () => {
  assert.equal(WORLD_FOUNDATION_VERSION, "v5");
  assert.equal(CANONICAL_PLANET_RADIUS, 637_100);
  assert.equal(GOOD_ROAD_WALK_SPEED_MPS, 1);
  assert.equal(OPEN_GROUND_WALK_SPEED_MPS, 5 / 6);
  assert.ok(DIFFICULT_TERRAIN_WALK_SPEED_MPS < OPEN_GROUND_WALK_SPEED_MPS);
  assert.equal(MIN_VILLAGE_FASTEST_DISTANCE_M, 3600);
  assert.equal(MIN_VILLAGE_WALK_FANTASY_SECONDS, 3600);
  let pairs = 0,
    shortest = Infinity;
  for (let i = 0; i < villages.length; i++)
    for (let j = i + 1; j < villages.length; j++) {
      const distance = greatCircleDistance(
        villages[i].canonicalPosition,
        villages[j].canonicalPosition,
      );
      shortest = Math.min(shortest, distance);
      assert.ok(
        distance >= MIN_VILLAGE_FASTEST_DISTANCE_M,
        `${villages[i].code} ↔ ${villages[j].code} is only ${distance.toFixed(2)} m`,
      );
      pairs++;
    }
  assert.equal(pairs, (villages.length * (villages.length - 1)) / 2);
  assert.ok(shortest >= MIN_VILLAGE_FASTEST_DISTANCE_M);
});

test("physical road edges expose canonical distance and route-derived fantasy time", () => {
  for (const road of roads) {
    const expectedDistance = road.centerline
      ? road.centerline.slice(1).reduce((sum, point, index) => sum + greatCircleDistance(sourceToLonLat(road.centerline![index].x,road.centerline![index].z), sourceToLonLat(point.x,point.z)), 0)
      : greatCircleDistance(road.fromPosition, road.toPosition);
    assert.ok(Math.abs(road.surfaceLengthM - expectedDistance) < 1e-7);
    assert.ok(road.presentationLengthSourceUnits > 0);
    assert.equal(road.walkSurface, "good-road");
    assert.equal(road.walkSpeedMps, GOOD_ROAD_WALK_SPEED_MPS);
    assert.equal(road.fantasyWalkSeconds, road.surfaceLengthM);
    assert.equal(road.realWalkSeconds, road.fantasyWalkSeconds / TIME_SCALE);
    // Physical shared trunks may be short; the village-pair minimum is proven above.
    assert.ok(road.fantasyWalkSeconds > 0);
    assert.ok(
      fantasyTravelSeconds(road.surfaceLengthM, "open-ground") >
        road.fantasyWalkSeconds,
    );
    assert.ok(
      fantasyTravelSeconds(road.surfaceLengthM, "difficult-terrain") >
        fantasyTravelSeconds(road.surfaceLengthM, "open-ground"),
    );
    assert.equal(
      realSecondsForFantasy(road.fantasyWalkSeconds),
      road.realWalkSeconds,
    );
    for (let step = 0; step <= 10; step++) {
      const t = step / 10, station=road.centerline ? t*(road.centerline.length-1) : t,
        index=road.centerline ? Math.min(road.centerline.length-2,Math.floor(station)) : 0,
        from=road.centerline?.[index] || {x:road.fromX,z:road.fromZ},
        to=road.centerline?.[index+1] || {x:road.toX,z:road.toZ}, localT=road.centerline ? station-index : t,
        x = wrapSourceX(from.x+(to.x-from.x)*localT),
        z = from.z+(to.z-from.z)*localT;
      // Prototype records are candidate distance bounds, not a bypass of terrain truth.
      // The dedicated continuity corridor and routing suites prove actual legal travel.
      const cell=cellAt(x,z);
      const surface=finalSurfaceAt(Math.floor(x/2)*2+1,Math.floor(z/2)*2+1);
      if(surface.water.kind!=='none')assert.equal(cell.walkable,surface.deckHeight!==null,`${road.code} must not bypass water`);
    }
  }
});

test("active scale/travel source and UI contain no legacy physical-truth assumptions", () => {
  const sources = [
    "../src/config.ts",
    "../src/geography.ts",
    "../src/simulation.ts",
    "../src/travel.ts",
    "../src/travel-ui.ts",
    "../index.html",
  ].map((path) => readFileSync(new URL(path, import.meta.url), "utf8"));
  const combined = sources.join("\n");
  assert.doesNotMatch(combined, /\bVILLAGE_SPACING_M\b/);
  assert.doesNotMatch(combined, /\bWALK_SPEED_MPS\b/);
  assert.doesNotMatch(combined, /420 m by road/i);
  assert.doesNotMatch(combined, /1\.4\s*m\/s/i);
  assert.doesNotMatch(combined, /Five minutes on foot/i);
  assert.match(combined, /WORLD_FOUNDATION_VERSION/);
  assert.match(combined, /canonical route distance and fantasy travel time/i);
});

test("fantasy epoch maps 2026 to 0126 and advances one day per real hour, including offline", () => {
  const epoch = Date.parse("2026-10-07T08:48:29Z"),
    clock = new FantasyClock(epoch);
  assert.equal(clock.labelAt(epoch), "07.10.0126 · 11:48");
  assert.equal(clock.tickAt(epoch + 3600000), 86400);
  assert.equal(clock.labelAt(epoch + 3600000), "08.10.0126 · 11:48");
  assert.equal(clock.tickAt(epoch + 86400000), 24 * 86400);
  assert.equal(
    new FantasyClock(epoch).tickAt(epoch + 86400000),
    clock.tickAt(epoch + 86400000),
  );
  assert.equal(clock.tickAt(epoch - 1000), 0);
  assert.equal(TIME_SCALE, 24);
});
test("lazy country simulation catches up identically regardless of interest or elapsed steps", () => {
  const a = new LazySimulation(),
    b = new LazySimulation();
  a.setFocus(villages[0]);
  b.setFocus(villages[0]);
  for (let i = 0; i <= 10; i++) a.advance(i);
  b.advance(10);
  assert.deepEqual(a.residents, b.residents);
  assert.deepEqual(
    a.summaries.get(a.activeCountry),
    summaryWithLive(a.activeCountry, 10),
  );
  assert.ok(a.stats.residents > 0);
  assert.equal(a.stats.liveCountries, 1);
  const far = countries.find((c) => c.continent === 1)!;
  a.setInterest(far.code);
  a.advance(3600);
  assert.equal(
    a.summaries.get(far.code)!.grain,
    summaryAt(far.code, 3600).grain,
  );
  a.setFocus(villages.find((v) => v.continent === 1)!);
  a.advance(3601);
  assert.equal(a.stats.liveCountries, 1);
  assert.ok(a.stats.residents > 0);
  const home = a.residents.get(a.activeCountry)![0],
    place = [...cities, ...villages].find((p) => p.id === home.settlement)!;
  assert.deepEqual(home, residentAt(place, home.index, 3601));
  function summaryWithLive(code: string, tick: number) {
    return { ...summaryAt(code, tick), tier: "live" };
  }
});


test("larger country populations remain analytical with a bounded focused resident pool",()=>{
  const sim=new LazySimulation();
  for(const country of countries){
    const place=cities.find(c=>c.continent===country.continent&&c.country===country.id)!;
    sim.setFocus(place);sim.advance(sim.tick+1);
    assert.equal(sim.stats.activeScheduleRecords,0);
    assert.equal(sim.residents.size,1);
    assert.equal(sim.stats.residents,summaryAt(country.code,sim.tick).population);
    assert.ok(sim.stats.logicalResidents>0);
    // Off-screen residents retain exact SEED/time identities without resident records.
    assert.ok(!sim.residents.get(sim.activeCountry)!.some(r=>r.index===populationOf(place)-1));
    const remote=residentAt(place,populationOf(place)-1,sim.tick);
    assert.equal(remote.settlement,place.id);
    assert.ok(Number.isFinite(remote.position.lon)&&Number.isFinite(remote.position.lat));
  }
});

test('every generated fork has three separated nonparallel physical approach segments',()=>{
 const arms=new Map(roadJunctions.map(j=>[j.id,[] as {lon:number;lat:number}[]]));
 for(const road of roads){
  for(let i=1;i<road.centerline.length;i++)assert.ok(Math.abs(road.centerline[i].x-road.centerline[i-1].x)<SOURCE_PRESENTATION_WIDTH/2,road.code+' seam continuity');
  arms.get(road.from)?.push(road.centerline[1].position);
  arms.get(road.to)?.push(road.centerline.at(-2)!.position);
 }
 const azimuth=(p:{lon:number;lat:number},q:{lon:number;lat:number})=>Math.atan2(Math.sin(q.lon-p.lon)*Math.cos(q.lat),Math.cos(p.lat)*Math.sin(q.lat)-Math.sin(p.lat)*Math.cos(q.lat)*Math.cos(q.lon-p.lon));
 for(const j of roadJunctions){
  const rays=arms.get(j.id)!;assert.equal(rays.length,3,j.id);
  for(let i=0;i<3;i++)for(let k=i+1;k<3;k++){
   const d=azimuth(j.canonicalPosition,rays[i])-azimuth(j.canonicalPosition,rays[k]),angle=Math.abs(Math.atan2(Math.sin(d),Math.cos(d)))*180/Math.PI;
   assert.ok(angle>=45,`${j.id}: actual first-segment angle ${angle}`);
  }
 }
 for(let i=0;i<roadJunctions.length;i++)for(let k=i+1;k<roadJunctions.length;k++)assert.ok(greatCircleDistance(roadJunctions[i].canonicalPosition,roadJunctions[k].canonicalPosition)>=(roadJunctions[i].id.startsWith("J/LOCAL/")||roadJunctions[k].id.startsWith("J/LOCAL/")?1:300));
 assert.ok(roadNetworkTelemetry.maximumForkAttempts<=12);
});

test('all actual domestic settlement departures share stems below 45 degrees',()=>{
 const incident=new Map<string,{lon:number;lat:number}[]>(),
  az=(p:{lon:number;lat:number},q:{lon:number;lat:number})=>Math.atan2(Math.sin(q.lon-p.lon)*Math.cos(q.lat),Math.cos(p.lat)*Math.sin(q.lat)-Math.sin(p.lat)*Math.cos(q.lat)*Math.cos(q.lon-p.lon)),
  origins=new Map<string,{lon:number;lat:number}>();
 for(const r of roads.filter(r=>r.code.includes('/macro-roads-v2/')))for(const [id,p,q]of [[r.from,r.centerline[0],r.centerline[1]],[r.to,r.centerline.at(-1)!,r.centerline.at(-2)!]] as const){
  const rays=incident.get(id)||[];rays.push(q.position);incident.set(id,rays);origins.set(id,p.position);
 }
 for(const [id,rays]of incident)for(let i=0;i<rays.length;i++)for(let j=i+1;j<rays.length;j++){
  const d=az(origins.get(id)!,rays[i])-az(origins.get(id)!,rays[j]),angle=Math.abs(Math.atan2(Math.sin(d),Math.cos(d)))*180/Math.PI;
  assert.ok(angle>=45-1e-6,`${id}: unmerged actual departure ${angle}`);
 }
});


test("S009 bounded road polyline rejects only impossible Z extents, preserving exact SEED distance", () => {
  // Independent pre-optimization reference: scan every canonical segment in
  // order, including seam wrapping and each segment's own latitude metric.
  const reference = (x: number, z: number, road: (typeof roads)[number], limit: number) => {
    const points = road.centerline && road.centerline.length > 1 ? road.centerline
      : [{ x: road.fromX, z: road.fromZ }, { x: road.toX, z: road.toZ }];
    let distance = limit, found = false;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i],
        scale = Math.cos(sourceToLonLat(a.x, a.z).lat),
        dx = wrapSourceX(b.x - a.x) * scale, dz = b.z - a.z,
        minZ = Math.min(a.z, b.z), maxZ = Math.max(a.z, b.z);
      if (z < minZ - distance || z > maxZ + distance) continue;
      const qx = wrapSourceX(x - a.x) * scale, qz = z - a.z;
      if (qx < Math.min(0, dx) - distance || qx > Math.max(0, dx) + distance) continue;
      const length = dx * dx + dz * dz,
        t = length ? Math.max(0, Math.min(1, (qx * dx + qz * dz) / length)) : 0,
        candidate = Math.hypot(qx - dx * t, qz - dz * t);
      if (candidate <= distance) { distance = candidate; found = true; }
    }
    return found ? distance : Infinity;
  };
  for (const road of [roads[0], roads[Math.floor(roads.length / 2)], roads[roads.length - 1], siteAccessRoads[0]]) {
    if (!road) continue;
    const points = road.centerline && road.centerline.length > 1 ? road.centerline
      : [{ x: road.fromX, z: road.fromZ }, { x: road.toX, z: road.toZ }];
    for (const anchor of [points[0], points[Math.floor(points.length / 2)], points[points.length - 1]]) {
      // Exact reference comparison across Z-bucket edges, seam wrapping,
      // first-use and warmed immutable indices, and finite/whole-road bounds.
      for (const dz of [-512, -32, -16, -1, 0, 1, 16, 32, 512])
        for (const dx of [0, 11, SOURCE_PRESENTATION_WIDTH])
          for (const limit of [0, .001, 2, 24, 128, Infinity]) {
            const x = anchor.x + dx, z = anchor.z + dz;
            assert.equal(roadDistanceAt(x, z, road, limit), reference(x, z, road, limit),
              `SEED road ${road.code} x=${x} z=${z} limit=${limit}`);
          }
    }
  }
});

const nearForestView = {x:-43690.66666666662,z:47331.55555555556,halfHeight:42.77591692293144,pixels:844,aspect:390/844,yaw:-.22};

test("near forest fades the coarse pigment between real camera handoffs", () => {
  const band = forestDetailZoomBand(nearForestView,44);
  assert.equal(forestCoarseWeight(42.861554394248614, band),0);
  assert.equal(forestCoarseWeight(94.09409562913704, band),1);
  assert.equal(forestCoarseWeight(94.28247219696314, band),1);
  assert.ok(forestCoarseWeight(64,band)>0);
  assert.ok(forestCoarseWeight(72,band)<1);
  let last=0;
  for(let h=42;h<=95;h+=.05){
    const weight=forestCoarseWeight(h,band);
    assert.ok(weight>=last && weight-last<.01);
    last=weight;
  }
});

test("middle conifer pigment starts fine and finishes coarse before the adjacent handoff", () => {
  const band = forestDetailZoomBand(nearForestView, 44, 512);
  assert.equal(forestCoarseWeight(445.19856027822914, band), 0);
  assert.equal(forestCoarseWeight(979.3451452558985, band), 1);
  const middle = forestCoarseWeight((band[0] + band[1]) / 2, band);
  assert.ok(Math.abs(middle - 0.5) < 1e-8);
  let last = 0;
  for (let height = 444; height <= 981; height++) {
    const current = forestCoarseWeight(height, band);
    assert.ok(current >= last && current - last < 0.01);
    last = current;
  }
});

test("only dry near conifer detail adds an accounted bounded secondary tint buffer", () => {
  const tile = tileForPosition(nearForestView.x,nearForestView.z,12);
  const mesh = buildTile(tile).terrain;
  const coarse = mesh.forestCoarseTint;
  assert.ok(coarse);
  assert.equal(coarse.length,mesh.colors.length);
  assert.ok(coarse.byteLength <= (32*32*6+32*4*6)*4);
  const {forestCoarseTint,...old}=mesh;
  assert.equal(estimateGeometryBytes({mesh})-estimateGeometryBytes({old}),coarse.byteLength);
  assert.ok(mesh.colors.some((c,i)=>i%4!==3 && c!==coarse[i]));
  assert.equal(buildTile(tile,{terrainOnly:true}).terrain.forestCoarseTint,undefined);
  assert.equal(buildTile(tileForPosition(nearForestView.x,nearForestView.z,11)).terrain.forestCoarseTint,undefined);
  assert.equal(buildTile(tileForPosition(0,0,12)).terrain.forestCoarseTint,undefined);
});
