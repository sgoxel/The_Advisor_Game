import {roadWidthM,roadNormalSource} from "../src/road-dimensions.ts";
import assert from "node:assert/strict";
import test from "node:test";
import {naturalSurfaceAt} from "../src/hydrology.ts";
import { places, roads, villages, roadDistanceAt } from "../src/geography.ts";
import { WORLD_BUILDING_PRIORITIES, composeFinalSurface } from "../src/final-surface.ts";
import { buildTile } from "../src/geometry.ts";
import { REFINED_BRIDGE_HALF_WIDTH_SOURCE, selectedRoadBridgeDeck } from "../src/surface-refinement.ts";
import { sampledBridgeCrossingPass, transportBridgeSpanAt, transportBridgeSurfaceAt, transportRoadArcStations } from "../src/transport-bridge-surface.ts";
import { freshwaterCrossingAt } from "../src/hydrology.ts";
import { transportNetwork } from "../src/transport-network.ts";
import { sourceToLonLat, lonLatToSource, greatCircleDistance, CANONICAL_METRES_PER_SOURCE_UNIT, wrapSourceX } from "../src/planet.ts";
import {
  RURAL_BRIDGE_MAX_LENGTH_M,
  finalSurfaceEvidenceAnchors,
  finalSurfaceAt,
  finalSurfaceDebugAt,
  finalSurfaceTelemetry,
  tileForPosition,
  resetFinalSurfaceTelemetry,
} from "../src/world.ts";

import { finalSurfaceRenderChannelsAt, roadTangentAt } from "../src/world-core.ts";

const EPS = 1e-9;

test("S005 road support and physical bank lookup agree at latitude and wrap", () => {
  const northSouth = (latitude: number, x = 0) => {
    const z = lonLatToSource(0, latitude).z;
    return {
      fromX: x, fromZ: z - 10, toX: x, toZ: z + 10,
      centerline: [{ x, z: z - 10 }, { x, z: z + 10 }],
    } as unknown as (typeof roads)[number];
  };
  const equator = northSouth(0), highLatitude = northSouth(Math.PI / 3);
  const expectedPhysicalEast = (road: (typeof roads)[number], offset: number) =>
    offset * Math.cos(sourceToLonLat(road.fromX, road.fromZ).lat);
  assert.ok(Math.abs(roadDistanceAt(3, equator.fromZ + 10, equator) -
    expectedPhysicalEast(equator, 3)) < 1e-8);
  assert.ok(Math.abs(roadDistanceAt(3, highLatitude.fromZ + 10, highLatitude) -
    expectedPhysicalEast(highLatitude, 3)) < 1e-8,
    "road carriageway/shoulder distances must use the same physical east scale as the bridge inspector");
  const seam = northSouth(Math.PI / 3, 131071.5);
  assert.ok(Math.abs(roadDistanceAt(-131070.5, seam.fromZ + 10, seam) -
    expectedPhysicalEast(seam, 2)) < 1e-8,
    "a seam-wrapped two-source-unit east offset must obey physical latitude scaling");
});

test("S005 final road profile uses latitude-correct physical nearest segment", () => {
  const mockRoadAt = (latitude: number) => {
    const z = lonLatToSource(0, latitude).z;
    return {
      fromX: 0, fromZ: z + 1, toX: 10, toZ: z + 11,
      centerline: [{ x: 0, z: z + 1 }, { x: 10, z: z + 1 }, { x: 10, z: z + 11 }],
    } as unknown as (typeof roads)[number];
  };
  const equator = mockRoadAt(0),
    polar = mockRoadAt(Math.PI / 3);
  assert.equal(roadTangentAt(5, equator.fromZ + 4, equator).segment, 0,
    "at the equator the four-source-unit north gap is the nearest segment");
  assert.equal(roadTangentAt(5, polar.fromZ + 4, polar).segment, 1,
    "at sixty degrees the east gap is physically shorter than the north gap");
  assert.deepEqual(roadTangentAt(5, polar.fromZ + 4, polar),
    roadTangentAt(5, polar.fromZ + 4, polar), "road-profile selection must be stable");
});

test("settlement terraces use one bounded priority-7 final-surface modifier", () => {
  const village = villages[0];
  assert.ok(village);
  const debug = finalSurfaceDebugAt(village.x, village.z),
    pad = debug.modifiers.find((modifier) => modifier.id === `${village.code}/PAD`);
  assert.ok(pad, "village centre must expose its canonical pad modifier");
  assert.equal(pad.priority, WORLD_BUILDING_PRIORITIES.village);
  const delta = debug.final.groundHeight - debug.base.groundHeight;
  assert.ok(delta >= -3 - EPS && delta <= 3 + EPS, `village terrace delta ${delta} exceeded ±3m`);
  assert.equal(debug.final.vegetationDensityScale, 0);
});

test("priority-9 keep site is inspectable and wins the reserved-use channel", () => {
  const place = places[0];
  assert.ok(place);
  const debug = finalSurfaceDebugAt(place.x - 30, place.z - 28),
    site = debug.modifiers.find((modifier) => modifier.id === `${place.code}/SITE/KEEP`);
  assert.ok(site, "representative keep must expose a priority-9 site modifier");
  assert.equal(site.priority, WORLD_BUILDING_PRIORITIES.site);
  assert.equal(debug.final.reservedUse, `${place.code}/SITE/KEEP`);
  assert.equal(debug.final.vegetationDensityScale, 0);
});

test("road cut/fill is bounded, priority-8, and includes real cut evidence", () => {
  let checked = 0,
    deepestCut = 0,
    highestFill = 0;
  for (const road of roads.slice(0, 24)) {
    for (let index = 1; index < 10; index++) {
      const t = index / 10,
        x = road.fromX + (road.toX - road.fromX) * t,
        z = road.fromZ + (road.toZ - road.fromZ) * t,
        debug = finalSurfaceDebugAt(x, z),
        modifier = debug.modifiers.find((candidate) => candidate.id === road.code);
      if (!modifier || debug.base.water.kind !== "none") continue;
      assert.equal(modifier.priority, WORLD_BUILDING_PRIORITIES.road);
      const delta = debug.final.groundHeight - debug.base.groundHeight;
      assert.ok(delta >= -4 - EPS, `road cut ${delta} exceeded 4m at ${road.code}`);
      assert.ok(delta <= 3 + EPS, `road fill ${delta} exceeded 3m at ${road.code}`);
      deepestCut = Math.min(deepestCut, delta);
      highestFill = Math.max(highestFill, delta);
      checked++;
    }
  }
  assert.ok(checked >= 24, `expected representative dry road samples, got ${checked}`);
  assert.ok(deepestCut < -0.05, `expected a visible road cut, deepest was ${deepestCut}m`);
  assert.ok(highestFill >= 0, "road earthwork scan must remain numerically sane");
});

test("bridge deck preserves authoritative water and obeys the 120m rural cap", () => {
  const anchors=finalSurfaceEvidenceAnchors();
  assert.ok(anchors.bridgeSpanM>0&&anchors.bridgeSpanM<=RURAL_BRIDGE_MAX_LENGTH_M);
  const bridge=finalSurfaceDebugAt(anchors.bridge.x,anchors.bridge.z);
  assert.notEqual(bridge.base.water.kind, "none");
  assert.equal(bridge.final.water.kind, bridge.base.water.kind);
  assert.equal(bridge.final.groundHeight, bridge.base.groundHeight);
  assert.equal(bridge.final.groundMaterial, bridge.base.material);
  assert.equal(bridge.final.material, "Bridge");
  assert.equal(bridge.final.deckMaterial, "Bridge");
  assert.ok(bridge.final.deckOwnerIds.length > 0, "a physical deck must have a canonical owner");
  assert.equal(bridge.final.traversal, "bridge");
  assert.ok(bridge.final.deckHeight! >= bridge.base.water.level + 1);
});

test("S005 coarse bridge matches source-owned seven-metre deck and graded endpoint heights", () => {
  const evidence = finalSurfaceEvidenceAnchors(),
    road = roads.find(candidate => candidate.code === evidence.roadCode);
  assert.ok(road, "the known real bridge retains its canonical road owner");
  const tile = tileForPosition(evidence.bridge.x, evidence.bridge.z, 14),
    geometry = buildTile(tile).structures,
    originX = tile.minX + tile.size / 2,
    originZ = tile.minZ + tile.size / 2;
  let sampledDeckVertices = 0;
  for (let vertex = 0; vertex < geometry.positions.length / 3; vertex++) {
    const c = vertex * 4;
    // The coarse bridge material is replaced by refinement only after streaming.
    if (geometry.colors[c] !== 115 || geometry.colors[c + 1] !== 88 ||
        geometry.colors[c + 2] !== 56) continue;
    const p = vertex * 3,
      x = originX + geometry.positions[p],
      z = originZ + geometry.positions[p + 2];
    if (Math.hypot(wrapSourceX(x - evidence.bridge.x), z - evidence.bridge.z) > 6) continue;
    const sourceDistance = roadDistanceAt(x, z, road!),
      surface = finalSurfaceAt(x, z),
      emittedMetres = geometry.positions[p + 1] * CANONICAL_METRES_PER_SOURCE_UNIT,
      expectedMetres = (surface.deckHeight ?? surface.groundHeight) + 0.1;
    assert.ok(sourceDistance <= REFINED_BRIDGE_HALF_WIDTH_SOURCE + 0.07,
      "coarse bridge must not paint the old multi-source-unit wide ribbon");
    assert.ok(surface.contributingModifierIds.includes(road!.code),
      "coarse bridge geometry must belong to the selected canonical road");
    assert.ok(Math.abs(emittedMetres - expectedMetres) < 0.18,
      "coarse deck endpoints must follow the final-surface heights, not a flat midpoint");
    sampledDeckVertices++;
  }
  assert.ok(sampledDeckVertices >= 6, "the true coarse crossing must remain visibly bridged");
});

test("S005 bridge owner is its actual top deck, not any overlapping road", () => {
  const base = {
    groundHeight: 0, material: "River" as const,
    water: { kind: "river" as const, level: 0, flowX: 0, flowZ: 0 },
    walkable: false, vegetationDensityScale: 1, reservedUse: null,
  };
  const deck = composeFinalSurface(base, [
    { id: "ROAD-A", priority: WORLD_BUILDING_PRIORITIES.road, walkable: true },
    { id: "ROAD-B", priority: WORLD_BUILDING_PRIORITIES.road, deckHeight: 2, walkable: true },
  ]);
  assert.deepEqual(deck.contributingModifierIds, ["ROAD-A", "ROAD-B"]);
  assert.deepEqual(deck.deckOwnerIds, ["ROAD-B"]);
  assert.equal(selectedRoadBridgeDeck(deck, "ROAD-A"), false);
  assert.equal(selectedRoadBridgeDeck(deck, "ROAD-B"), true);
  const higher = composeFinalSurface(base, [
    { id: "ROAD-A", priority: WORLD_BUILDING_PRIORITIES.road, deckHeight: 1.5 },
    { id: "ROAD-B", priority: WORLD_BUILDING_PRIORITIES.road, deckHeight: 2 },
  ]);
  assert.deepEqual(higher.deckOwnerIds, ["ROAD-B"], "a lower deck cannot claim the traversed surface");
  const shared = composeFinalSurface(base, [
    { id: "ROAD-A", priority: WORLD_BUILDING_PRIORITIES.road, deckHeight: 2 },
    { id: "ROAD-B", priority: WORLD_BUILDING_PRIORITIES.road, deckHeight: 2 },
  ]);
  assert.deepEqual(shared.deckOwnerIds, ["ROAD-A", "ROAD-B"]);
});

test("S005 refined bridge refuses another road's legal deck", () => {
  const evidence = finalSurfaceEvidenceAnchors();
  const deck = finalSurfaceAt(evidence.bridge.x, evidence.bridge.z);
  assert.ok(selectedRoadBridgeDeck(deck, evidence.roadCode),
    "the known legal bridge must remain visible in refined geometry");
  assert.equal(selectedRoadBridgeDeck(deck, `${evidence.roadCode}/UNRELATED`), false,
    "a nearby road must not paint the existing legal deck as its own bridge");
  assert.equal(selectedRoadBridgeDeck(finalSurfaceAt(villages[0].x, villages[0].z), evidence.roadCode), false,
    "dry ground may not produce an unrelated bridge ribbon");
  assert.equal(selectedRoadBridgeDeck({ ...deck, walkable: false }, evidence.roadCode), false,
    "an unwalkable deck cannot be displayed as an open crossing");
});

test("S005 bridge inspector distinguishes final-surface deck truth from a crossing record", () => {
  const evidence = finalSurfaceEvidenceAnchors(), anchor = evidence.bridge;
  const valid = transportBridgeSurfaceAt(anchor.x, anchor.z, evidence.roadCode);
  assert.equal(valid.centerDeckWalkable, true, "legal observed bridge must have a walkable final-surface deck");
  assert.ok(valid.deckHeight !== null);
  assert.equal(valid.traversal, "bridge");
  assert.equal(transportBridgeSurfaceAt(anchor.x, anchor.z, `${evidence.roadCode}/UNRELATED`).centerDeckWalkable, false,
    "a real nearby bridge cannot certify a different selected road's deck");

  const village = villages[0];
  const dry = transportBridgeSurfaceAt(village.x, village.z, evidence.roadCode);
  assert.equal(dry.centerDeckWalkable, false, "an ordinary dry world point must not be labeled a walkable bridge");
});

test("S005 on-demand bridge span probe matches source crossing and rejects false bridge identities", () => {
  const evidence = finalSurfaceEvidenceAnchors(), point = evidence.bridge,
    crossing = freshwaterCrossingAt(point.x, point.z, evidence.bridgeTangent.x, evidence.bridgeTangent.z),
    edge = transportNetwork.roadEdges.find(candidate => candidate.code === evidence.roadCode);
  assert.ok(crossing, "known legal bridge must have a source-owned natural crossing");
  assert.ok(edge, "known legal physical bridge must retain its graph edge");
  const bridge = {
    code: `${edge!.code}/BRIDGE/TEST`, roadCode: edge!.code,
    position: sourceToLonLat(point.x, point.z),
    x: point.x, z: point.z, spanM: crossing!.spanM, drainageCode: crossing!.code,
  };
  const observed = transportBridgeSpanAt(bridge, edge!);
  assert.equal(observed.matchingCrossing, true);

  const otherwisePass = {
    ...observed, matchingCrossing: true, deckStationsWalkable: true,
    bankStationsWalkable: true, approachStationsWalkable: true,
    approachGradeWithinLimit: true, routeStationsWalkable: true,
    routeGradeWithinLimit: true, routeStationsTopLegal: true,
    approachStationsTopLegal: true,
  };
  assert.equal(sampledBridgeCrossingPass(true, otherwisePass), true,
    "a genuinely passing selected-road sample remains a grade-pass");
  assert.equal(sampledBridgeCrossingPass(true, { ...otherwisePass, approachGradeWithinLimit: false }), false,
    "a steep dry-bank approach must prevent the prominent grade-pass badge");
  assert.equal(sampledBridgeCrossingPass(false, otherwisePass), false,
    "a missing source-owned wet deck must never certify a crossing");
  assert.equal(sampledBridgeCrossingPass(true, { ...otherwisePass, routeStationsTopLegal: false }), false,
    "a locally unsafe selected-road surface cannot pass despite legal span-average grades");
  assert.equal(sampledBridgeCrossingPass(true, { ...otherwisePass, approachStationsTopLegal: false }), false,
    "an unsafe dry-bank local top surface must fail despite a walkable centre deck");

  const displacedBridge = {
    ...bridge,
    x: bridge.x - evidence.bridgeTangent.z * 0.5,
    z: bridge.z + evidence.bridgeTangent.x * 0.5,
  };
  const offRoad = transportBridgeSpanAt(displacedBridge, edge!);
  assert.equal(offRoad.matchingCrossing, false,
    "a bridge more than 2 m off its recorded road cannot pass the physical anchor match");
  assert.equal(offRoad.wetStations, 0, "off-road evidence must not sample an unrelated river deck");
  assert.equal(observed.wetStations, 5, "the selected bridge, not the full atlas, gets bounded wet-span sampling");
  assert.equal(observed.approachStations, 10, "probe only two bounded five-station bank approaches");
  assert.ok(observed.routeStations > 10 && observed.routeStations <= 49,
    "selected-bridge road/deck/bank sampling must be dense but strictly bounded");
  assert.equal(typeof observed.routeStationsOnRoad, "boolean");
  assert.equal(typeof observed.routeStationsSurfaceOwned, "boolean");
  assert.equal(typeof observed.routeStationsTopLegal, "boolean");
  assert.equal(typeof observed.approachStationsTopLegal, "boolean");
  assert.equal(observed.routeFirstUnsafeCause === null, observed.routeFirstUnsafeStation === null,
    "selected bridge explains exactly the first unsafe route station, if any");
  assert.equal(observed.approachFirstUnsafeCause === null, observed.approachFirstUnsafeBank === null,
    "selected bridge explains exactly the first unsafe bank station, if any");
  assert.ok(observed.routeStationsTopLegal || observed.routeFirstUnsafeStation !== null || !observed.routeStationsOnRoad,
    "locally invalid top-road samples must expose a bounded first failing station");
  assert.ok(observed.approachStationsTopLegal || observed.approachFirstUnsafeBank !== null || !observed.approachStationsOnRoad,
    "uncertified dry-bank top surfaces must identify their failing approach");
  if (!observed.routeStationsSurfaceOwned) assert.equal(observed.routeStationsWalkable, false,
    "samples without the actual selected road modifier cannot certify traversal");
  if (!observed.routeStationsOnRoad) assert.equal(observed.routeStationsWalkable, false,
    "off-road bridge stations cannot prove connected walkability");
  const unownedEdge = { ...edge!, code: `${edge!.code}/UNRECORDED` };
  const unownedSpan = transportBridgeSpanAt({ ...bridge, roadCode: unownedEdge.code }, unownedEdge);
  assert.equal(unownedSpan.matchingCrossing, true, "identical geometry still intersects the recorded river");
  assert.equal(unownedSpan.routeStationsSurfaceOwned, false,
    "a different graph road ID cannot claim the actual walkable road surface");
  assert.equal(unownedSpan.routeFirstUnsafeCause, "selected road modifier absent",
    "on-demand bridge evidence must name missing selected-road ownership, not mislabel it as grade");
  assert.equal(unownedSpan.deckStationsWalkable, false,
    "another road's wet bridge stations cannot certify the selected graph edge");
  assert.equal(unownedSpan.routeStationsWalkable, false);
  assert.equal(unownedSpan.routeGradeWithinLimit, false);
  assert.equal(observed.routeGradeWithinLimit,
    observed.routeStationsWalkable && observed.routeMaxSampledGrade! <= .08);
  assert.ok(observed.routeMaxSampledGrade !== null && Number.isFinite(observed.routeMaxSampledGrade));
  // Final-surface road difficulty uses a separate local four-neighbour grade,
  // never the bridge's averaged 4 m interval grade. Only measure it on demand
  // when an actual difficult station fails; do not promote interval PASS.
  for (const [cause, localGrade] of [
    [observed.routeFirstUnsafeCause, observed.routeFirstUnsafeLocalGrade],
    [observed.approachFirstUnsafeCause, observed.approachFirstUnsafeLocalGrade],
  ] as const) {
    if (cause === "unsafe local road slope") {
      assert.ok(localGrade !== null && Number.isFinite(localGrade) && localGrade > .08,
        "a difficult canonical road station reports its exact unsafe local slope");
    } else assert.equal(localGrade, null,
      "a wet, unowned or off-road failure must not invent a local slope measurement");
  }
  // Each physical grade interval is the actual spherical distance along the
  // selected curved road, not the nominal crossing length divided evenly.
  const measuredStations = transportRoadArcStations(edge!.centerline, bridge.x, bridge.z,
    crossing!.lo * crossing!.metresPerUnit - 18,
    crossing!.hi * crossing!.metresPerUnit + 18, observed.routeStations - 1);
  assert.equal(measuredStations.length, observed.routeStations);
  const measuredGrade = Math.max(...measuredStations.slice(1).map((current, index) => {
    const previous = measuredStations[index],
      separation = greatCircleDistance(sourceToLonLat(previous.x, previous.z), sourceToLonLat(current.x, current.z)),
      rise = Math.abs(finalSurfaceAt(current.x, current.z).surfaceHeight -
        finalSurfaceAt(previous.x, previous.z).surfaceHeight);
    return separation > 0 ? rise / separation : Infinity;
  }));
  assert.ok(Math.abs(observed.routeMaxSampledGrade! - measuredGrade) < 1e-9,
    "sampled bridge grade must use each actual canonical geodesic station distance");

  assert.equal(typeof observed.approachStationsOnRoad, "boolean");
  if (!observed.approachStationsOnRoad) assert.equal(observed.approachStationsWalkable, false,
    "off-road tangent samples can never certify a physical road approach");
  assert.ok(observed.approachMaxSampledGrade !== null &&
    Number.isFinite(observed.approachMaxSampledGrade) && observed.approachMaxSampledGrade >= 0);
  assert.equal(observed.approachGradeWithinLimit, observed.approachStationsOnRoad && observed.approachMaxSampledGrade! <= .08);
  // A real selected bridge previously showed ~26% grade at the dry banks.
  // Certify actual final-surface station heights, never just the deck centre.
  assert.ok(observed.approachGradeWithinLimit,
    `real bridge bank grade ${(observed.approachMaxSampledGrade! * 100).toFixed(2)}% exceeds 8%`);
  assert.ok(observed.routeGradeWithinLimit,
    `real bridge route grade ${(observed.routeMaxSampledGrade! * 100).toFixed(2)}% exceeds 8%`);
  assert.deepEqual(transportBridgeSpanAt(bridge, edge!), observed, "sampled verdict must be deterministic");

  // A short graph segment can point across the same river without covering the
  // tangent extrapolation 18 m beyond both banks. Never certify those off-road samples.
  const tangent = evidence.bridgeTangent, magnitude = Math.hypot(tangent.x, tangent.z),
    halfUnit = .5 / CANONICAL_METRES_PER_SOURCE_UNIT,
    shortStations = [-1, 1].map(sign => {
      const x = point.x + sign * tangent.x / magnitude * halfUnit,
        z = point.z + sign * tangent.z / magnitude * halfUnit;
      return { ...edge!.centerline[0], x, z, position: sourceToLonLat(x, z) };
    }),
    shortEdge = { ...edge!, centerline: shortStations };
  const shortSpan = transportBridgeSpanAt(bridge, shortEdge);
  assert.equal(shortSpan.matchingCrossing, true, "matched river record alone cannot prove road extent");
  assert.equal(shortSpan.approachStationsOnRoad, false, "road must extend to the sampled bank stations");
  assert.equal(shortSpan.approachStationsWalkable, false, "walkable off-road ground is not a road approach");
  assert.equal(shortSpan.routeStationsOnRoad, false, "a short road cannot cover the recorded whole crossing");
  assert.equal(shortSpan.routeStationsTopLegal, false, "missing physical road extent is not a legal top-surface crossing");
  assert.equal(shortSpan.approachStationsTopLegal, false, "missing bank road extent cannot be certified");
  assert.equal(shortSpan.routeStationsSurfaceOwned, false);
  assert.equal(shortSpan.routeStationsWalkable, false, "missing source-owned road prevents sampled route certification");
  assert.equal(shortSpan.routeGradeWithinLimit, false, "off-road stations cannot certify grade");

  const falseSpan = transportBridgeSpanAt({ ...bridge, spanM: bridge.spanM + 500 }, edge!);
  assert.equal(falseSpan.matchingCrossing, false, "a wrong graph span must never be certified by a nearby deck");
  assert.equal(falseSpan.wetStations, 0);
  assert.equal(falseSpan.deckStationsWalkable, false);
  assert.equal(falseSpan.bankStationsWalkable, false);
  assert.equal(falseSpan.approachStations, 0);
  assert.equal(falseSpan.approachStationsOnRoad, false);
  assert.equal(falseSpan.routeStations, 0);
  assert.equal(falseSpan.routeStationsOnRoad, false);
  assert.equal(falseSpan.routeStationsSurfaceOwned, false);
  assert.equal(falseSpan.routeStationsWalkable, false);
  assert.equal(falseSpan.routeMaxSampledGrade, null);
  assert.equal(falseSpan.routeGradeWithinLimit, false);
  assert.equal(falseSpan.approachMaxSampledGrade, null);
  assert.equal(falseSpan.approachStationsWalkable, false);
  assert.equal(falseSpan.approachGradeWithinLimit, false);
});

test("outside all modifier support, final ground/material/water channels are unchanged", () => {
  const probes = [
    [-60_000, 18_000],
    [60_000, -18_000],
    [-48_000, -32_000],
    [48_000, 32_000],
    [0, 48_000],
  ] as const;
  const debug = probes
    .map(([x, z]) => finalSurfaceDebugAt(x, z))
    .find((sample) => sample.modifiers.length === 0);
  assert.ok(debug, "expected an unmodified representative probe");
  assert.equal(debug.final.groundHeight, debug.base.groundHeight);
  assert.equal(debug.final.groundMaterial, debug.base.material);
  assert.deepEqual(debug.final.water, debug.base.water);
  assert.equal(debug.final.vegetationDensityScale, debug.base.vegetationDensityScale);
  assert.equal(debug.final.reservedUse, debug.base.reservedUse);
});

test("final-surface memoization is bounded and exposes deterministic hit/miss telemetry", () => {
  resetFinalSurfaceTelemetry();
  const first = finalSurfaceAt(12_345.25, -4_321.75),
    second = finalSurfaceAt(12_345.25, -4_321.75),
    telemetry = finalSurfaceTelemetry();
  assert.deepEqual(second, first);
  assert.equal(telemetry.queries, 2);
  assert.equal(telemetry.cacheMisses, 1);
  assert.equal(telemetry.cacheHits, 1);
  assert.ok(telemetry.cacheSize <= telemetry.cacheLimit);
  assert.ok(telemetry.worstModifierCandidates <= 128, `unbounded modifier candidates: ${telemetry.worstModifierCandidates}`);
});

test("a legal deck has one cross-road stage instead of separate side profiles", () => {
  const anchors = finalSurfaceEvidenceAnchors();
  const road = roads.find(r => r.code === anchors.roadCode)!;
  const {x:dx,z:dz}=anchors.bridgeTangent,normal=roadNormalSource(dx,dz,anchors.bridge.z,roadWidthM(road)*.4);
  const centre=finalSurfaceAt(anchors.bridge.x,anchors.bridge.z);
  for(const offset of [-1,1]) {
    const side=finalSurfaceAt(anchors.bridge.x+normal.x*offset,anchors.bridge.z+normal.z*offset);
    assert.ok(side.deckHeight!==null,"crossing width must retain its explicit deck");
    assert.ok(Math.abs(side.deckHeight!-centre.deckHeight!)<1e-6,"deck stage must agree across its width");
  }
});


test("the real crossing bank overlap cannot create a shelf over its channel", () => {
  // Fixed natural-bank regression from the pre-macro-migration accepted bridge.
  // Its drainage geometry is unchanged even when a new road becomes the first fixture.
  const p={x:-48043.193970910186,z:9479.86581568643};
  const channel=naturalSurfaceAt(p.x,p.z);
  const bank=naturalSurfaceAt(p.x+3.75,p.z+6.75);
  assert.equal(channel.water.kind,"river");
  assert.equal(bank.material,"Riverbank");
  assert.equal(bank.water.kind,"none");
  assert.ok(bank.groundHeight>=channel.water.level);
  assert.ok(bank.groundHeight<=channel.water.level+1,"overlapping banks conceal the real crossing");
});


test("broad village and city clearances do not stamp the natural woodland pigment", () => {
  for (const kind of ["village", "city"] as const) {
    const place = places.find(p => p.kind === kind)!;
    assert.ok(place);
    const radiusM = kind === "city" ? 1_000 : 300;
    let points = 0;
    for (let i = 0; i < 12; i++) {
      const angle = (i + 0.33) * Math.PI / 6;
      const x = place.x + Math.cos(angle) * radiusM / (CANONICAL_METRES_PER_SOURCE_UNIT * Math.cos(place.canonicalPosition.lat));
      const z = place.z + Math.sin(angle) * radiusM / CANONICAL_METRES_PER_SOURCE_UNIT;
      const state = finalSurfaceDebugAt(x, z);
      if (state.final.water.kind !== "none" || state.final.deckHeight !== null ||
          state.base.vegetationDensityScale <= 0 || state.modifiers.length !== 1 ||
          state.modifiers[0]?.id !== `${place.code}/PAD`) continue;
      points++;
      const render = finalSurfaceRenderChannelsAt(x, z);
      assert.equal(state.final.vegetationDensityScale, 0, "tree meshes still respect the reservation");
      assert.equal(render.vegetationDensityScale, 0, "physical clearance is unchanged");
      assert.equal(render.forestPigmentDensityScale, state.base.vegetationDensityScale);
      assert.equal(render.groundHeight, state.final.groundHeight);
      assert.equal(render.groundMaterial, state.final.groundMaterial);
    }
    assert.ok(points > 0, `expected dry ${kind} ground owned only by its broad reserve`);
  }
});
