import {CANONICAL_METRES_PER_SOURCE_UNIT, wrapSourceX} from "../src/planet.ts";
import {captureInspectionTileSource} from "../src/inspection-detail-cache.ts";
import {convertTileGeometryToEnu} from "../src/render-frame.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { buildTile, terrainTint } from "../src/geometry.ts";
import { roads, roadDistanceAt } from "../src/geography.ts";
import { siteAccessRoads } from "../src/sites.ts";
import {
  BRIDGE_FASCIA_RGB,
  BRIDGE_END_RGB,BRIDGE_DECK_DEPTH_M,BRIDGE_RAIL_RIM_RGB,
  BRIDGE_UNDERSIDE_RGB,
  REFINED_BRIDGE_HALF_WIDTH_SOURCE,
  REFINED_BRIDGE_RGB,
  REFINED_ROAD_HALF_WIDTH_SOURCE,
  roadBaseTint,
  refineTileSurfacePresentation,
  refinementResolutionForTile,
  stripLegacyBridgeDeck,
} from "../src/surface-refinement.ts";
import {
  finalSurfaceAt,
  finalSurfaceRenderChannelsAt,
  finalSurfaceEvidenceAnchors,
  tileAt,
  tileForPosition,
} from "../src/world.ts";

const hasVertexColor = (colors: Uint8Array, rgb: readonly number[]) => {
  for (let i = 0; i < colors.length; i += 4)
    if (
      colors[i] === rgb[0] &&
      colors[i + 1] === rgb[1] &&
      colors[i + 2] === rgb[2]
    )
      return true;
  return false;
};

test("S009 refined ground tint reuses the identical SEED surface channels", () => {
  const site = siteAccessRoads[0];
  assert.ok(site.centerline && site.centerline.length > 1);
  const bridge = finalSurfaceEvidenceAnchors().bridge;
  const examples = [
    site.centerline[0],
    site.centerline[Math.floor(site.centerline.length / 2)],
    site.centerline[site.centerline.length - 1],
    bridge,
    { x: bridge.x + .25, z: bridge.z + .25 },
  ];
  for (const { x, z } of examples) {
    const reused = terrainTint(x, z, 32, undefined, 0, true,
      finalSurfaceRenderChannelsAt(x, z));
    assert.deepEqual(reused, terrainTint(x, z),
      "fine terrain must retain the exact original material color at every canonical coordinate");
  }
});

test("S009 per-tile road base tints are byte-identical to uncached SEED queries", () => {
  // Ground overlay quads repeat source coordinates across two triangles and
  // adjacent cells. Compare the same original road-albedo expression while
  // requiring a single cached result for every repeated exact coordinate.
  const road = siteAccessRoads[0];
  assert.ok(road.centerline && road.centerline.length > 1);
  const crossing = finalSurfaceEvidenceAnchors().bridge;
  const points = [
    road.centerline[0],
    road.centerline[Math.floor(road.centerline.length / 2)],
    road.centerline[road.centerline.length - 1],
    crossing,
    { x: crossing.x + 0.25, z: crossing.z - 0.25 },
  ];
  const cache = new Map<string, ReturnType<typeof terrainTint>>();
  const expectedUnique = new Set(points.map(p => `${p.x}/${p.z}`)).size;
  for (let pass = 0; pass < 3; pass++)
    for (const { x, z } of points) {
      const result = roadBaseTint(cache, x, z);
      assert.deepEqual(result, terrainTint(x, z, 32, undefined, 0, false),
        "cached overlay RGB must equal the original exact canonical color");
      assert.strictEqual(roadBaseTint(cache, x, z), result,
        "repeated triangle corners must reuse one immutable tint array");
    }
  assert.equal(cache.size, expectedUnique,
    "a fine tile retains no more ground tints than unique exact road vertices");
});

test("surface refinement remains bounded by tile size", () => {
  assert.equal(refinementResolutionForTile(tileAt(11, 0, 0), true, true), 0);
  assert.equal(refinementResolutionForTile(tileAt(10, 0, 0), false, true), 0);
  assert.equal(refinementResolutionForTile(tileAt(9, 0, 0), false, true), 0);
  assert.equal(refinementResolutionForTile(tileAt(8, 0, 0), false, true), 0);
  assert.equal(refinementResolutionForTile(tileAt(7, 0, 0), false, true), 0);
  assert.equal(refinementResolutionForTile(tileAt(6, 0, 0), false, true), 0);
  assert.equal(refinementResolutionForTile(tileAt(12, 0, 0), true, false), 32);
  assert.equal(refinementResolutionForTile(tileAt(14, 0, 0), false, true), 16);
  assert.equal(refinementResolutionForTile(tileAt(14, 0, 0), false, false), 0);
});

test("S005 critical-site access uses fine ground refinement from its physical road", () => {
  const branch = siteAccessRoads[0];
  assert.ok(branch.centerline && branch.centerline.length > 2);
  const station = branch.centerline[Math.floor(branch.centerline.length / 2)];
  assert.equal(finalSurfaceAt(station.x, station.z).water.kind, "none",
    "canonical site access midpoint must stay on dry land");
  const tile = tileForPosition(station.x, station.z, 15),
    base = buildTile(tile),
    before = base.terrain.positions.length,
    refined = refineTileSurfacePresentation(tile, base);
  assert.ok(refined.terrain.positions.length > before,
    "critical-site access branch must enable close-range terrain refinement");
  assert.equal(refined.terrain.uvs?.length, refined.terrain.positions.length / 3 * 2,
    "refined access terrain must retain canonical projection UVs");
});

test("S005 close dry-road coverage follows the same canonical centerline as inspection", () => {
  const road = siteAccessRoads[0];
  assert.ok(road.centerline && road.centerline.length > 2);
  let middle: { x: number; z: number } | undefined;
  for (let i = 1; i < road.centerline.length; i++) {
    const a = road.centerline[i - 1], b = road.centerline[i],
      x = wrapSourceX(a.x + wrapSourceX(b.x - a.x) / 2),
      z = (a.z + b.z) / 2,
      surface = finalSurfaceAt(x, z);
    if (surface.water.kind === "none" && surface.walkable &&
        surface.groundMaterial === "Road" && surface.contributingModifierIds.includes(road.code)) {
      middle = { x, z };
      break;
    }
  }
  assert.ok(middle, "a real site access edge must retain dry canonical road support");
  const tile = tileForPosition(middle.x, middle.z, 15),
    base = buildTile(tile),
    originalVertices = base.terrain.positions.length / 3,
    refined = refineTileSurfacePresentation(tile, base, true);
  let added = 0;
  const ox = tile.minX + tile.size / 2, oz = tile.minZ + tile.size / 2;
  for (let vertex = originalVertices; vertex < refined.terrain.positions.length / 3; vertex++) {
    const p = vertex * 3, x = ox + refined.terrain.positions[p],
      z = oz + refined.terrain.positions[p + 2],
      surface = finalSurfaceAt(x, z);
    assert.equal(refined.terrain.colors[vertex * 4 + 3], 255,
      "only road-coverage triangles may be appended in preserve-ground mode");
    assert.equal(surface.water.kind, "none", "ground road coverage must never cover real water");
    assert.ok(surface.walkable, "ground road coverage must never invent blocked traversal");
    // Other canonically connected roads can share this tile; select only the
    // known site branch when certifying exact recorded-centerline alignment.
    if (roadDistanceAt(x, z, road) > REFINED_ROAD_HALF_WIDTH_SOURCE + 0.05) continue;
    assert.ok(surface.contributingModifierIds.includes(road.code),
      "site road strip must never invent an unowned physical connection");
    added++;
  }
  assert.ok(added >= 6, "close road must expose a visible bounded canonical strip");
  assert.equal(refined.terrain.uvs?.length, refined.terrain.positions.length / 3 * 2,
    "road coverage retains the same projection UVs as the final ground");
});

test("an actual natural-water road crossing refines to a narrow authoritative deck", () => {
  const evidence = finalSurfaceEvidenceAnchors(),
    road = roads.find((candidate) => candidate.code === evidence.roadCode);
  assert.ok(road, `missing evidence road ${evidence.roadCode}`);
  assert.ok(evidence.bridgeSpanM > 0 && evidence.bridgeSpanM <= 120);

  const x = evidence.bridge.x,
    z = evidence.bridge.z,
    tile = tileForPosition(x, z, 14),
    base = buildTile(tile),
    terrainVertices = base.terrain.positions.length,
    refined = refineTileSurfacePresentation(tile, base);
  assert.ok(
    refined.terrain.positions.length > terrainVertices,
    "natural bank must receive finer canonical samples",
  );
  assert.ok(refined.terrain.uvs);
  assert.equal(
    refined.terrain.uvs!.length,
    (refined.terrain.positions.length / 3) * 2,
  );
  assert.ok(
    hasVertexColor(refined.structures.colors, REFINED_BRIDGE_RGB),
    "refined deck must be rendered at the actual natural crossing",
  );
  assert.equal(
    hasVertexColor(refined.structures.colors, [115, 88, 56]),
    false,
    "legacy wide slab must be removed",
  );

  // Upright guardrails add real height, not a 6 cm floating line.
  let railTopVertices = 0;
  const railColumns = new Map<string, { low: number; high: number }>();
  for (let vertex = 0; vertex < refined.structures.positions.length / 3; vertex++) {
    const c = vertex * 4;
    if (refined.structures.colors[c] !== 181 || refined.structures.colors[c + 1] !== 143 ||
        refined.structures.colors[c + 2] !== 92) continue;
    const p = vertex * 3,
      key = `${refined.structures.positions[p].toFixed(4)}/${refined.structures.positions[p + 2].toFixed(4)}`,
      y = refined.structures.positions[p + 1],
      column = railColumns.get(key),
      normalY = refined.structures.normals[p + 1];
    if (Math.abs(normalY) > 0.8) {
      assert.ok(normalY > 0, "timber rail tops must face upward after moving away from the lane");
      railTopVertices++;
    }
    if (column) {
      column.low = Math.min(column.low, y);
      column.high = Math.max(column.high, y);
    } else railColumns.set(key, { low: y, high: y });
  }
  assert.ok(railTopVertices > 0, "bridge must include visible top rail faces");
  // Geometry positions use render units; the 1.1 m rail requirement is physical.
  assert.ok([...railColumns.values()].some(({ low, high }) =>
    (high - low) * CANONICAL_METRES_PER_SOURCE_UNIT >= 1.1),
    "canonical bridge must visibly have >=1.1 m upright guardrail faces");

  // River-side rails need front-facing triangles, not only inward-facing
  // walls that get culled outside the road. Both sides must remain visible
  // without changing the traversed deck or its canonical dimensions.
  const tangent = evidence.bridgeTangent,
    tangentLength = Math.hypot(tangent.x, tangent.z),
    outerNormalX = -tangent.z / tangentLength,
    outerNormalZ = tangent.x / tangentLength;
  let outerLeft = 0, outerRight = 0;
  for (let vertex = 0; vertex < refined.structures.positions.length / 3; vertex++) {
    const c = vertex * 4;
    if (refined.structures.colors[c] !== 153 || refined.structures.colors[c + 1] !== 112 ||
        refined.structures.colors[c + 2] !== 65) continue;
    const p = vertex * 3,
      normalDot = refined.structures.normals[p] * outerNormalX +
        refined.structures.normals[p + 2] * outerNormalZ;
    if (normalDot > 0.7) outerLeft++;
    if (normalDot < -0.7) outerRight++;
  }
  assert.ok(outerLeft > 0 && outerRight > 0,
    "both river-facing guardrail sides must have outward-pointing visible normals");

  // Readable upright posts must be actual bounded 3D timber attached to
  // the selected source-owned bridge; a bright flat stripe is insufficient.
  assert.ok(hasVertexColor(refined.structures.colors, [147, 106, 61]),
    "bridge rail must render physical timber upright sides");
  assert.ok(hasVertexColor(refined.structures.colors, [218, 180, 116]),
    "bridge rail uprights need visible upper caps");
  const upwardCapNormals = new Set<string>();
  for (let vertex = 0; vertex < refined.structures.positions.length / 3; vertex++) {
    const c = vertex * 4, p = vertex * 3;
    if (refined.structures.colors[c] !== 218 || refined.structures.colors[c + 1] !== 180 ||
        refined.structures.colors[c + 2] !== 116) continue;
    assert.ok(refined.structures.normals[p + 1] > 0.99,
      "each timber cap must actually face upward on WebGPU and WebGL2");
    upwardCapNormals.add(refined.structures.positions[p + 2] > 0 ? "+" : "-");
  }
  assert.ok(upwardCapNormals.size > 0);
  const postColumns = new Map<string, { low: number; high: number }>();
  for (let vertex = 0; vertex < refined.structures.positions.length / 3; vertex++) {
    const colorIndex = vertex * 4;
    if (refined.structures.colors[colorIndex] !== 147 ||
        refined.structures.colors[colorIndex + 1] !== 106 ||
        refined.structures.colors[colorIndex + 2] !== 61) continue;
    const p = vertex * 3,
      key = `${refined.structures.positions[p].toFixed(4)}/${refined.structures.positions[p + 2].toFixed(4)}`,
      y = refined.structures.positions[p + 1],
      column = postColumns.get(key);
    if (column) { column.low = Math.min(column.low, y); column.high = Math.max(column.high, y); }
    else postColumns.set(key, { low: y, high: y });
  }
  assert.ok([...postColumns.values()].some(({ low, high }) =>
    (high - low) * CANONICAL_METRES_PER_SOURCE_UNIT >= 1.64),
  "at least one physical post must rise 1.65m in the 3D render frame");
  assert.ok(postColumns.size <= 256,
    "only a finite local segment set receives paired timber uprights");

  const vx = evidence.bridgeTangent.x,
    vz = evidence.bridgeTangent.z,
    length = Math.hypot(vx, vz),
    ux = vx / length,
    uz = vz / length,
    originX = tile.minX + tile.size / 2,
    originZ = tile.minZ + tile.size / 2;
  let maxAcross = 0,
    matched = 0;
  const physicalDeckChecks: {vertex:number;metres:number}[]=[];
  for (let vertex = 0; vertex < refined.structures.positions.length / 3; vertex++) {
    const c = vertex * 4;
    if (
      refined.structures.colors[c] !== REFINED_BRIDGE_RGB[0] ||
      refined.structures.colors[c + 1] !== REFINED_BRIDGE_RGB[1] ||
      refined.structures.colors[c + 2] !== REFINED_BRIDGE_RGB[2]
    )
      continue;
    const p = vertex * 3,
      px = originX + refined.structures.positions[p],
      pz = originZ + refined.structures.positions[p + 2],
      dx = px - x,
      dz = pz - z,
      across = Math.abs(dx * -uz + dz * ux);
    const expected=finalSurfaceAt(px,pz).deckHeight;
    if(expected!==null)physicalDeckChecks.push({vertex,metres:expected+.1});
    maxAcross = Math.max(maxAcross, across);
    matched++;
  }
  assert.ok(matched > 0);
  assert.ok(
    maxAcross <= REFINED_BRIDGE_HALF_WIDTH_SOURCE + 0.05,
    `bridge half-width ${maxAcross} exceeded ${REFINED_BRIDGE_HALF_WIDTH_SOURCE}`,
  );
  convertTileGeometryToEnu(tile,refined);
  assert.ok(physicalDeckChecks.length>1);
  for(const check of physicalDeckChecks) {
    assert.ok(Math.abs(refined.structures.positions[check.vertex*3+1]*CANONICAL_METRES_PER_SOURCE_UNIT-check.metres)<.015,"rendered deck must agree with canonical metre height");
  }
});


test("bridge stripping avoids ordinary-tile copying and retains exact legacy removal", () => {
  const positions = new Float32Array([
    0, 0, 0, 1, 0, 0, 0, 0, 1,
    10, 0, 0, 11, 0, 0, 10, 0, 1,
  ]);
  const normals = new Float32Array(18).fill(1);
  const mixedColors = new Uint8Array([
    115, 88, 56, 255, 115, 88, 56, 255, 115, 88, 57, 255,
    108, 79, 45, 255, 108, 79, 45, 255, 108, 79, 45, 255,
  ]);
  const base = { positions, normals, colors: mixedColors, indices: new Uint32Array([0, 1, 2, 3, 4, 5]) };
  assert.strictEqual(stripLegacyBridgeDeck(base), base,
    "partially matching colors must not allocate, rewrite or remove ordinary geometry");
  const legacyColors = new Uint8Array(mixedColors);
  legacyColors[10] = 56;
  const legacy = { ...base, colors: legacyColors };
  const result = stripLegacyBridgeDeck(legacy);
  assert.notStrictEqual(result, legacy);
  assert.deepEqual([...result.positions], [...positions.slice(9)]);
  assert.deepEqual([...result.normals], [...normals.slice(9)]);
  assert.deepEqual([...result.colors], [...legacyColors.slice(12)]);
  assert.deepEqual([...result.indices], [0, 1, 2]);
});

test("bridge refinement preserves only intact platform/stair receipts when the structure indices compact", () => {
  const {bridge}=finalSurfaceEvidenceAnchors(), tile=tileForPosition(bridge.x,bridge.z), data=buildTile(tile);
  const positions=new Float32Array([0,0,0, 0,0,1, 1,0,0, 2,0,0, 2,0,1, 3,0,0, 4,0,0, 4,0,1, 5,0,0]);
  data.structures={positions,normals:new Float32Array(positions.length).fill(1),
    indices:Uint32Array.from([0,1,2,3,4,5,6,7,8]),
    colors:Uint8Array.from([...[0,1,2].flatMap(()=>[115,88,56,255]),
      ...[0,1,2,3,4,5].flatMap(()=>[154,132,83,255])])};
  data.inspectionGroundOverlays=[[0,6]];
  data.inspectionStairTreads=[[0,6],[6,9]];
  const refined=refineTileSurfacePresentation(tile,data,true);
  assert.deepEqual(refined.inspectionGroundOverlays,[[0,3]],"plain overlay still remaps its surviving face");
  assert.deepEqual(refined.inspectionStairTreads,[[3,6]],"one changed tread is rejected; the exact later tread follows its rendered face");
  assert.deepEqual([...refined.structures.positions.slice(9,18)],[...positions.slice(18,27)]);
});

test("refined bridge shell joins the owned top without adding a second floor", () => {
  const { bridge } = finalSurfaceEvidenceAnchors();
  const tile = tileForPosition(bridge.x, bridge.z);
  const data = refineTileSurfacePresentation(tile, buildTile(tile));
  const mesh = data.structures;
  const {inspectionBridgeTops: tops, inspectionBridgeShell: shells} = data;
  assert.ok(tops?.length);
  assert.equal(shells?.length, tops.length*2);
  const inspection = captureInspectionTileSource(data.terrain.positions.length / 3, data);
  assert.ok(inspection);
  const layer = inspection.layerArgs[2][0];
  assert.deepEqual(layer.groundOverlays, [...(data.inspectionGroundOverlays ?? []), ...shells!]);
  assert.deepEqual(layer.bridgeTops, tops, "only the existing top remains walkable");

  const position = (i: number) => [...mesh.positions.subarray(mesh.indices[i] * 3, mesh.indices[i] * 3 + 3)];
  const normal = (i: number) => [...mesh.normals.subarray(mesh.indices[i] * 3, mesh.indices[i] * 3 + 3)];
  const rgb = (i: number) => [...mesh.colors.subarray(mesh.indices[i] * 4, mesh.indices[i] * 4 + 3)];
  for (const [i, [topFrom, topTo]] of tops.entries()) {
    const [from, to] = shells![i*2];
    const [rimFrom,rimTo]=shells![i*2+1];
    assert.equal(rimFrom,to);assert([24,36,48].includes(rimTo-rimFrom));
    for(let k=rimFrom;k<rimTo;k++)assert.deepEqual(rgb(k),[...BRIDGE_RAIL_RIM_RGB]);
    assert.equal(topTo - topFrom, 6);
    assert.equal(from, topTo);
    assert([18,24,30].includes(to-from));
    for (let k = from; k < to; k++) {
      const [x, y, z] = position(k);
      const top = Array.from({length:6}, (_, j) => position(topFrom+j)).find(p => p[0] === x && p[2] === z);
      assert.ok(top, "the shell stays within the exact deck footprint");
      const below = (top[1] - y) * CANONICAL_METRES_PER_SOURCE_UNIT;
      const cap=k>=from+18,underside=k>=from+12&&!cap;
      assert.deepEqual(rgb(k), cap?[...BRIDGE_END_RGB]:underside ? [...BRIDGE_UNDERSIDE_RGB] : [...BRIDGE_FASCIA_RGB]);
      assert.ok(Math.abs(below - BRIDGE_DECK_DEPTH_M) < 1e-3 || (!underside && below === 0), "no added upper face");
      assert.ok(underside ? normal(k)[1] < -.9 : Math.abs(normal(k)[1]) < 1e-6);
    }
    const [leftX, , leftZ] = normal(from), [rightX, , rightZ] = normal(from+6);
    const left = position(topFrom), right = position(topTo-1);
    assert.ok(leftX * (left[0]-right[0]) + leftZ * (left[2]-right[2]) > 0);
    assert.ok(rightX * (right[0]-left[0]) + rightZ * (right[2]-left[2]) > 0);
  }
});
