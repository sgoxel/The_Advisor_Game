import assert from "node:assert/strict";
import test from "node:test";
import {
  rebuildNaturalSurface,
  NATURAL_MESH_LIMITS,
  naturalSurfaceRoadCandidates,
  sparseNaturalWildernessWaterKindAt,
  firstRoadWithinReach,
  dryReliefMidpointNeeded,
  dryCellReliefMidpointNeeded,
} from "../src/natural-surface-mesh.ts";
import { buildInspectionNativeIndex } from "../src/inspection-native-index.ts";
import { buildTile } from "../src/geometry.ts";
import { convertTileGeometryToEnu } from "../src/render-frame.ts";
import { CANONICAL_METRES_PER_SOURCE_UNIT } from "../src/planet.ts";
import { closeDryReliefMidpointNeeded, detailTerrainResolution } from "../src/geometry-core.ts";
import { drainageRecipes, naturalWaterKindAt } from "../src/hydrology.ts";
import { tileForPosition, finalSurfaceAt, finalSurfaceEvidenceAnchors } from "../src/world.ts";
import { SOURCE_PRESENTATION_WIDTH, lonLatToSource, wrapSourceX } from "../src/planet.ts";
import { villages, cities, places, nearbyPlaces, roads, roadDistanceAt } from "../src/geography.ts";
import { siteAccessRoads } from "../src/sites.ts";
import { roadFragmentsInBounds } from "../src/continuity-corridor.ts";
import { finalSurfaceRenderChannelsAt } from "../src/world-core.ts";
import { landformAt, nearbyLandforms } from "../src/wilderness-terrain.ts";

function hasSeaLevelTileQuad(tile: ReturnType<typeof tileForPosition>) {
  const { indices, positions } = buildTile(tile).terrain;
  let totalArea = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    if (positions[a + 1] !== 0 || positions[b + 1] !== 0 || positions[c + 1] !== 0) continue;
    totalArea += Math.abs(
      (positions[b] - positions[a]) * (positions[c + 2] - positions[a + 2]) -
      (positions[b + 2] - positions[a + 2]) * (positions[c] - positions[a]),
    ) / 2;
  }
  return totalArea >= tile.size ** 2;
}

test("wide offshore tiles match the adaptive ocean tint on their shared edge", () => {
  // WebGL2 1024→2048 handoff at 65°S, 60°W. These are sea, not the shore.
  const edgeX = -45056, z = 48256, level = 7,
    open = tileForPosition(edgeX - 1, z, level),
    mixed = tileForPosition(edgeX + 1, z, level),
    empty = { positions: new Float32Array(), normals: new Float32Array(),
      colors: new Uint8Array(), indices: new Uint32Array() };
  assert.equal(open.size, 2048);
  assert.equal(finalSurfaceAt(edgeX, z).water.kind, "ocean");
  assert.equal(rebuildNaturalSurface(open, empty).replaced, false);
  const neighbour = rebuildNaturalSurface(mixed, empty);
  assert.ok(neighbour.replaced, "exercise the boundary with the adaptive coastal mesh");
  const tintAtEdge = (tile: typeof open, mesh: typeof neighbour.geometry, limit: number) => {
    const dx = edgeX - tile.minX - tile.size / 2, dz = z - tile.minZ - tile.size / 2;
    for (let i = 0; i < limit; i++) {
      if (mesh.positions[3*i] === dx && mesh.positions[3*i+2] === dz &&
          Math.abs(mesh.positions[3*i+1]) < 0.003) {
        return Array.from(mesh.colors.slice(4*i, 4*i+3));
      }
    }
  };
  const east = tintAtEdge(mixed, neighbour.geometry, neighbour.surfaceVertices);
  assert.ok(east, "the adaptive side measures the actual sea colour on the edge");
  const west = buildTile(open).terrain;
  assert.deepEqual(tintAtEdge(open, west, west.positions.length/3), east,
    "the open-sea side must use the same tint sample instead of stretching a corner colour");
  let waterTriangles = 0;
  for (let i = 0; i < west.indices.length; i += 3) {
    if ([0, 1, 2].every(offset => west.positions[3 * west.indices[i + offset] + 1] === 0)) {
      waterTriangles++;
    }
  }
  assert.equal(waterTriangles, 512, "bound the level sea surface to a 16 x 16 grid");
  assert.ok(west.indices.length / 3 <= waterTriangles + 128, "keep the existing skirt budget");
});

test("a far ordinary forest tile retains bounded 64-unit detail sampling", () => {
  // Nearby dry inland forest: neither grid detects a lake in this tile.
  const t = tileForPosition(-37888, 46080, 7);
  assert.equal(t.size, 2048);
  const empty = { positions: new Float32Array(), normals: new Float32Array(),
    colors: new Uint8Array(), indices: new Uint32Array() };
  assert.equal(rebuildNaturalSurface(t, empty).replaced, false);
  const centreX = t.minX + t.size / 2, centreZ = t.minZ + t.size / 2,
    sample = finalSurfaceAt(centreX + 64, centreZ + 64);
  assert.equal(sample.water.kind, "none");
  const mesh = buildTile(t).terrain;
  assert.ok(mesh.positions.some((x, i) => i % 3 === 0 && x === 64 &&
    mesh.positions[i + 2] === 64 && mesh.positions[i + 1] > 0),
  "retain a dry vertex between the previous 128-unit samples");
  assert.ok(mesh.indices.length / 3 <= 2 * 32 * 32 + 8 * 32 + 2,
    "keep the 32-square grid and its skirts bounded");
});

test("a low dry beach does not emit a blanket water quad, but nearby ocean still does", () => {
  // Reproduced when scrolling out and back at 61°S, 30°W. The ordinary
  // tile is next to the adaptive coast; the spot remains dry at either scale.
  const x = -21824.790186415466, z = 44407.31380066636;
  const dry = tileForPosition(x, z, 12), wet = tileForPosition(-21800.684796757658, z, 12);
  assert.equal(dry.size, 64);
  const surface = finalSurfaceAt(x, z);
  assert.equal(surface.water.kind, "none");
  assert.ok(surface.groundHeight > 0 && surface.groundHeight < 0.2);
  assert.equal(finalSurfaceAt(-21800.684796757658, z).water.kind, "ocean");
  assert.equal(hasSeaLevelTileQuad(dry), false);
  assert.equal(hasSeaLevelTileQuad(wet), true);
});

test("a coarse meadow with a river above sea level does not emit a sea-level blanket", () => {
  // Adjacent to the reproduced flicker at 49°S, 88°W.
  const tile = tileForPosition(-64400, 34500, 8);
  const divisions = detailTerrainResolution(tile.size);
  let riverFound = false;
  for (let ix = 0; ix <= divisions; ix++) for (let iz = 0; iz <= divisions; iz++) {
    const surface = finalSurfaceAt(tile.minX + ix * tile.size / divisions, tile.minZ + iz * tile.size / divisions);
    assert.ok(surface.groundHeight > 0);
    assert.ok(surface.water.kind === "none" || surface.water.kind === "river");
    riverFound ||= surface.water.kind === "river";
  }
  assert.equal(riverFound, true, "keep a real river sample in the fixture");
  assert.equal(hasSeaLevelTileQuad(tile), false);
});

test("dry Alderwick forest keeps the four-unit detailed grid inside a 256-unit adaptive tile", () => {
  const tile = tileForPosition(-43648, 47232, 10),
    empty = { positions: new Float32Array(), normals: new Float32Array(),
      colors: new Uint8Array(), indices: new Uint32Array() },
    result = rebuildNaturalSurface(tile, empty);
  assert.equal(tile.size, 256);
  assert.equal(result.replaced, true, "use the same adaptive geometry path as the browser");
  const dryPoint = { x: tile.minX + 124, z: tile.minZ + 124 };
  const surface = finalSurfaceAt(dryPoint.x, dryPoint.z);
  assert.equal(surface.water.kind, "none");
  let vertexHeight: number | undefined;
  for (let v = 0; v < result.surfaceVertices; v++) {
    const i = v * 3;
    if (result.geometry.positions[i] === -4 && result.geometry.positions[i + 2] === -4) {
      vertexHeight = result.geometry.positions[i + 1];
      break;
    }
  }
  assert.ok(vertexHeight !== undefined && Math.abs(vertexHeight - surface.groundHeight) < 0.002,
    "the exact four-unit dry sample must be rendered, at its canonical elevation");
  assert.ok(result.leaves <= NATURAL_MESH_LIMITS.leaves && result.samples <= NATURAL_MESH_LIMITS.samples);
});

function adaptiveTopTriangleSpan(tile: ReturnType<typeof tileForPosition>,
  result: ReturnType<typeof rebuildNaturalSurface>, x: number, z: number): number | undefined {
  const sx = x - (tile.minX + tile.size / 2), sz = z - (tile.minZ + tile.size / 2),
    { positions, indices } = result.geometry;
  let span: number | undefined;
  for (let i = 0; i < indices.length; i += 3) {
    const a = 3 * indices[i], b = 3 * indices[i + 1], c = 3 * indices[i + 2];
    if (Math.max(a, b, c) >= 3 * result.surfaceVertices) continue;
    const u = positions[b] - positions[a], v = positions[b + 2] - positions[a + 2],
      w = positions[c] - positions[a], q = positions[c + 2] - positions[a + 2],
      dx = sx - positions[a], dz = sz - positions[a + 2], det = u * q - v * w;
    if (!det) continue;
    const bWeight = (dx * q - dz * w) / det, cWeight = (u * dz - v * dx) / det;
    if (bWeight < 0 || cWeight < 0 || bWeight + cWeight > 1) continue;
    span = Math.max(Math.abs(u), Math.abs(v), Math.abs(w), Math.abs(q),
      Math.abs(positions[b] - positions[c]), Math.abs(positions[b + 2] - positions[c + 2]));
    break;
  }
  return span;
}

test("a small inland lake keeps the adjacent forest on its finer grid when zooming out", () => {
  // Right-hand forest in the 65°S, 60°W wheel replay. The canonical
  // lake is on the child grid but falls between the parent probes.
  const x = -42223.551912709794, z = 46217.194111183635,
    lakeX = -42368, lakeZ = 46720,
    child = tileForPosition(x, z, 8), parent = tileForPosition(x, z, 7),
    empty = { positions: new Float32Array(), normals: new Float32Array(),
      colors: new Uint8Array(), indices: new Uint32Array() };
  assert.deepEqual([child.size, parent.size], [1024, 2048]);
  assert.equal(tileForPosition(lakeX, lakeZ, 8).key, child.key);
  assert.equal(finalSurfaceAt(lakeX, lakeZ).water.kind, "lake");
  assert.equal(finalSurfaceAt(x, z).water.kind, "none");
  for (let j = 0; j <= 8; j++) for (let i = 0; i <= 8; i++) {
    const water = sparseNaturalWildernessWaterKindAt(parent.minX + i * 256, parent.minZ + j * 256);
    assert.ok(water !== "lake" && water !== "ocean", "the old parent probes miss this lake");
  }
  for (const tile of [child, parent]) {
    const mesh = rebuildNaturalSurface(tile, empty);
    assert.ok(mesh.replaced);
    assert.equal(adaptiveTopTriangleSpan(tile, mesh, x, z), 32);
    const { positions } = mesh.geometry;
    const lx = lakeX - tile.minX - tile.size / 2, lz = lakeZ - tile.minZ - tile.size / 2;
    const level = finalSurfaceAt(lakeX, lakeZ).water.level;
    assert.ok(positions.some((px, i) => i % 3 === 0 && px === lx &&
      positions[i + 2] === lz && Math.abs(positions[i + 1] - level) < 0.01),
    "render the same canonical lake level");
    assert.ok(mesh.leaves <= NATURAL_MESH_LIMITS.leaves && mesh.samples <= NATURAL_MESH_LIMITS.samples);
  }
});

test("wide dry Alderwick forest keeps a bounded coarse pigment endpoint through both zoom handoffs", () => {
  // The same dry upper-forest spot seen in the WebGL2 wheel reproduction.
  const x = -43677.970916741266, z = 46507.32521967084;
  assert.equal(finalSurfaceAt(x, z).water.kind, "none");
  const empty = { positions: new Float32Array(), normals: new Float32Array(),
    colors: new Uint8Array(), indices: new Uint32Array() };
  for (const level of [9, 8, 7]) {
    const tile = tileForPosition(x, z, level), result = rebuildNaturalSurface(tile, empty);
    assert.ok(result.replaced, "use the adaptive mesh rendered at this spot");
    const span = adaptiveTopTriangleSpan(tile, result, x, z);
    const { colors, forestCoarseTint } = result.geometry;
    if (tile.size === 512) {
      assert.equal(span, 4, "match the new nearby dry-forest pigment grid");
      assert.ok(forestCoarseTint && forestCoarseTint.length === colors.length);
      assert.ok(forestCoarseTint.some((v, i) => v !== colors[i]), "carry the old coarse pigment as the far endpoint");
      for (let i = 3; i < colors.length; i += 4)
        assert.equal(forestCoarseTint[i], colors[i], "never change the road or water coverage mask");
    } else {
      assert.equal(span, 32, `dry forest triangle span at tile size ${tile.size}`);
      assert.equal(forestCoarseTint, undefined);
    }
    assert.ok(result.leaves <= NATURAL_MESH_LIMITS.leaves && result.samples <= NATURAL_MESH_LIMITS.samples);
  }
});

test("an adaptive 2048 forest uses the ordinary 1024 grid in its dry ordinary child", () => {
  // Upper-left forest in the 65°S, 60°W wheel replay. The coast sits in a
  // different child tile; it must not make this inland patch switch grids.
  const x = -43666.032462503565, z = 45666.57031054795;
  const near = tileForPosition(x, z, 8), far = tileForPosition(x, z, 7);
  assert.deepEqual([near.size, far.size], [1024, 2048]);
  const empty = { positions: new Float32Array(), normals: new Float32Array(),
    colors: new Uint8Array(), indices: new Uint32Array() };
  assert.equal(finalSurfaceAt(x, z).water.kind, "none");
  assert.equal(rebuildNaturalSurface(near, empty).replaced, false);
  assert.equal(near.size / detailTerrainResolution(near.size), 64);
  const coarse = rebuildNaturalSurface(far, empty);
  assert.ok(coarse.replaced, "the parent must still preserve the actual coast");
  assert.equal(adaptiveTopTriangleSpan(far, coarse, x, z), 64);
  assert.ok(coarse.leaves <= NATURAL_MESH_LIMITS.leaves && coarse.samples <= NATURAL_MESH_LIMITS.samples);
});


test("Alderwick fine terrain gives continuous native support through the old road-cut cracks",()=>{
  const witnesses=[{x:-48947.357,z:11612.017},{x:-48945.967,z:11612.207}];
  const empty={positions:new Float32Array(),normals:new Float32Array(),
    colors:new Uint8Array(),indices:new Uint32Array()};
  for(const point of witnesses){
    const tile=tileForPosition(point.x,point.z), out=rebuildNaturalSurface(tile,empty);
    assert.ok(out.replaced);
    const native=buildInspectionNativeIndex(out.geometry,out.surfaceVertices,[],1);
    assert.ok(native);
    const center={x:tile.minX+tile.size/2,z:tile.minZ+tile.size/2};
    for(let j=-5;j<=5;j++)for(let i=-5;i<=5;i++){
      const x=point.x+i*.002,z=point.z+j*.002,s=finalSurfaceAt(x,z);
      assert.ok(s.walkable&&s.water.kind==="none"&&s.deckHeight===null,"these are dry canonical footings");
      assert.ok(native.support(x-center.x,z-center.z),`missing real top triangle at ${x},${z}`);
    }
  }
});

test("starting-village streets survive inland replacement and remain distinct from the pad", () => {
  const place= villages[0], tile=tileForPosition(place.x,place.z,10);
  const result=rebuildNaturalSurface(tile,buildTile(tile).terrain);
  assert.ok(result.replaced,'inland prepared surfaces need the same bounded refinement as natural shores');
  let streetVertices=0, padVertices=0;
  const {positions, colors}=result.geometry;
  const coverageByPosition=new Map<string,Set<number>>();
  const vertexKey=(i:number)=>positions[i*3]+"/"+positions[i*3+1]+"/"+positions[i*3+2];
  for(let i=0;i<result.surfaceVertices;i++){
    const key=vertexKey(i), set=coverageByPosition.get(key)??new Set();
    set.add(colors[i*4+3]);coverageByPosition.set(key,set);
  }
  const ox=tile.minX+tile.size/2,oz=tile.minZ+tile.size/2;
  for(let v=0;v<result.surfaceVertices;v++) {
    const x=ox+result.geometry.positions[v*3],z=oz+result.geometry.positions[v*3+2];
    const surface=finalSurfaceAt(x,z);
    if(surface.groundMaterial==='Road') {
      streetVertices++;
      assert.ok(colors[v*4+3]===255||coverageByPosition.get(vertexKey(v))?.has(255),
        "only a coincident road-cut pigment vertex may use soil coverage on the road boundary");
    }
    if(surface.groundMaterial==='Settlement') padVertices++;
  }
  for (let i = 0; i < result.geometry.indices.length; i += 3) {
    const corners = Array.from(result.geometry.indices.slice(i, i + 3));
    if (corners.some(v => v >= result.surfaceVertices)) continue;
    const alphas = corners.map(v => result.geometry.colors[v * 4 + 3]);
    assert.ok(alphas.every(alpha => alpha === alphas[0]),
      "road tint must meet canonical material edges, not spread across soil triangles");
  }
  assert.ok(streetVertices>20,'narrow streets must survive the interior mesh');
  assert.ok(padVertices>20,'the settlement must coexist with its streets');
  assert.ok([...coverageByPosition.values()].some(set=>set.has(0)&&set.has(255)),
    "road and soil keep their own pigment while sharing the exact X, Y and Z of the seam");
  assert.ok(result.leaves<=NATURAL_MESH_LIMITS.leaves);
});

test("natural replacement is bounded and its visible vertices use composed water/ground", () => {
  const p =
    drainageRecipes[0].points[Math.floor(drainageRecipes[0].points.length * 0.55)];
  for (const level of [9, 11, 13, 15]) {
    const tile = tileForPosition(p.x, p.z, level),
      r = rebuildNaturalSurface(tile, buildTile(tile).terrain);
    assert.ok(r.replaced);
    assert.ok(r.leaves <= NATURAL_MESH_LIMITS.leaves);
    assert.ok(r.samples <= NATURAL_MESH_LIMITS.samples);
    assert.ok(
      r.cpuScratchBytesEstimated <= 32 * 1024 * 1024,
      `${tile.key} scratch ${r.cpuScratchBytesEstimated}`,
    );
    assert.ok(r.surfaceVertices > 0);
    assert.ok(
      r.surfaceVertices <= r.geometry.positions.length / 3,
      "visible surface range must precede skirt-only vertices",
    );
    assert.ok(
      r.geometry.indices.length > r.geometry.positions.length / 3,
      "adaptive triangles must reuse indexed vertices instead of duplicating every corner",
    );
    const originX = tile.minX + tile.size / 2,
      originZ = tile.minZ + tile.size / 2,
      surfaceKeys = new Set<string>();
    for (let v = 0; v < r.surfaceVertices; v++) {
      const i = v * 3,
        x = r.geometry.positions[i] + originX,
        y = r.geometry.positions[i + 1],
        z = r.geometry.positions[i + 2] + originZ,
        key = `${x}/${z}/${y}`,
        nx = r.geometry.normals[i],
        ny = r.geometry.normals[i + 1],
        nz = r.geometry.normals[i + 2];
      assert.ok(!surfaceKeys.has(key), `${tile.key} duplicated visible vertex ${key}`);
      surfaceKeys.add(key);
      assert.ok(
        Math.abs(Math.hypot(nx, ny, nz) - 1) < 1e-4,
        `${tile.key} visible normal is not normalized`,
      );
      if (v % 61 === 0) {
        const s = finalSurfaceAt(x, z),
          expected =
            s.water.kind === "none" ? s.groundHeight : s.water.level + 0.0025;
        assert.ok(
          Math.abs(y - expected) < 1e-3,
          `${tile.key} conceals composed surface`,
        );
      }
    }
  }
});

test("the Alderwick forest keeps its detailed pigment grid across 128 and 256 unit tiles", () => {
  const position = lonLatToSource(-Math.PI / 3, -65 * Math.PI / 180);
  for (const level of [10, 11]) {
    const tile = tileForPosition(position.x, position.z, level);
    const base = buildTile(tile).terrain;
    const result = rebuildNaturalSurface(tile, base);
    assert.equal(result.replaced, false, `dry forest tile ${tile.size} lost its detailed terrain`);
    assert.equal(result.geometry, base);
  }
});

test("natural replacement repeats independently and closes the east-west source seam", () => {
  const p = drainageRecipes[0].points[8],
    tile = tileForPosition(p.x, p.z, 13),
    base = buildTile(tile).terrain,
    a = rebuildNaturalSurface(tile, base),
    b = rebuildNaturalSurface(
      { ...tile, minX: tile.minX + SOURCE_PRESENTATION_WIDTH },
      base,
    );
  assert.equal(a.leaves, b.leaves);
  assert.equal(a.samples, b.samples);
  assert.equal(a.surfaceVertices, b.surfaceVertices);
  for (let i = 0; i < a.geometry.positions.length; i += 97)
    assert.ok(Math.abs(a.geometry.positions[i] - b.geometry.positions[i]) < 1e-5);
  for (let i = 0; i < a.geometry.indices.length; i += 97)
    assert.equal(a.geometry.indices[i], b.geometry.indices[i]);
});

test("dense real crossing outer coverage respects the unchanged mesh cap", () => {
  const p=finalSurfaceEvidenceAnchors().bridge;
  for(const level of [9,10]) {
    const tile=tileForPosition(p.x,p.z,level);
    const result=rebuildNaturalSurface(tile,buildTile(tile).terrain);
    assert.ok(result.replaced);
    assert.ok(result.leaves<=NATURAL_MESH_LIMITS.leaves);
    assert.ok(result.samples<=NATURAL_MESH_LIMITS.samples);
    assert.ok(result.cpuScratchBytesEstimated<=32*1024*1024);
  }
});


test("shoreline skirts do not hang above the real crossing water", () => {
  const p=finalSurfaceEvidenceAnchors().bridge;
  const tile=tileForPosition(p.x,p.z,14);
  const r=rebuildNaturalSurface(tile,buildTile(tile).terrain),g=r.geometry;
  const ox=tile.minX+tile.size/2,oz=tile.minZ+tile.size/2;
  let wetSkirts=0;
  for(let i=0;i<g.indices.length;i+=3) {
    const ids=[g.indices[i],g.indices[i+1],g.indices[i+2]];
    if(ids.some(v=>v<r.surfaceVertices))continue;
    const x=ids.reduce((sum,v)=>sum+g.positions[v*3],0)/3+ox;
    const z=ids.reduce((sum,v)=>sum+g.positions[v*3+2],0)/3+oz;
    const surface=finalSurfaceAt(x,z);
    if(surface.water.kind==='none')continue;
    const top=Math.max(...ids.map(v=>g.positions[v*3+1]));
    assert.ok(top<=surface.water.level+.03,`skirt conceals water by ${top-surface.water.level}m at ${x},${z}`);
    wetSkirts++;
  }
  assert.ok(wetSkirts>0);
});

test("reuses the exact canonical 4x4 water-boundary verdict from the adaptive 8x8 samples", () => {
  const crossing = finalSurfaceEvidenceAnchors().bridge;
  const drainage = drainageRecipes[0].points[Math.floor(drainageRecipes[0].points.length / 2)];
  const tiles = [
    tileForPosition(villages[0].x, villages[0].z, 14),
    tileForPosition(crossing.x, crossing.z, 14),
    tileForPosition(drainage.x, drainage.z, 14),
  ];
  // The source-coordinate wrap must not change which exact physical samples
  // count as water. Reuse the same four-by-four probe as the old call path.
  tiles.push({ ...tiles[1], minX: tiles[1].minX + SOURCE_PRESENTATION_WIDTH });
  for (const tile of tiles) {
    let wet = false, dry = false;
    for (let z = 0; z <= 4; z++)
      for (let x = 0; x <= 4; x++) {
        const water = finalSurfaceRenderChannelsAt(
          tile.minX + tile.size * x / 4, tile.minZ + tile.size * z / 4,
        ).water.kind;
        if (water === "none") dry = true;
        else wet = true;
      }
    const natural = rebuildNaturalSurface(tile, buildTile(tile).terrain);
    assert.equal(natural.waterBoundary4, wet && dry,
      `tile ${tile.key} must retain the original composed-surface water boundary`);
  }
});

test("local settlement buckets retain every strict detail-refinement match across the source seam", () => {
  // The old world-wide scan is an independent witness. Its boolean must
  // remain identical even for a centre close to a country/seam boundary.
  const anchors = [villages[0], cities[0], villages[villages.length - 1]];
  for (const place of anchors) for (const level of [9, 10, 12, 14]) {
    const tile = tileForPosition(place.x, place.z, level),
      x = tile.minX + tile.size / 2,
      z = tile.minZ + tile.size / 2;
    for (const shiftedX of [x, x + SOURCE_PRESENTATION_WIDTH, x - SOURCE_PRESENTATION_WIDTH]) {
      const exact = (p: typeof places[number]) =>
        Math.hypot(wrapSourceX(p.x - shiftedX), p.z - z) <
        (p.kind === "city" ? 510 : 170) + tile.size * Math.SQRT2 / 2;
      assert.equal(nearbyPlaces(shiftedX, z).some(exact), places.some(exact),
        `lost physical settlement near ${place.code} / level ${level}`);
    }
  }
});


test("indexed detail-road candidates reproduce every exhaustive SEED fragment across scales and seams", () => {
  const allRoads = [...roads, ...siteAccessRoads];
  const bridge = finalSurfaceEvidenceAnchors().bridge;
  const anchors = [villages[0], cities[0], bridge, drainageRecipes[0].points[5]];
  for (const anchor of anchors) for (const level of [9, 12, 14]) {
    const canonical = tileForPosition(anchor.x, anchor.z, level);
    for (const shift of [-SOURCE_PRESENTATION_WIDTH, 0, SOURCE_PRESENTATION_WIDTH]) {
      const tile = { ...canonical, minX: canonical.minX + shift };
      const fragments = (candidates: typeof allRoads) =>
        [...roadFragmentsInBounds(candidates, tile.minX, tile.minZ, tile.size)]
          .filter(r => r.maxZ >= tile.minZ - 12 && r.minZ <= tile.minZ + tile.size + 12 &&
            [-SOURCE_PRESENTATION_WIDTH, 0, SOURCE_PRESENTATION_WIDTH].some(alias =>
              r.maxX + alias >= tile.minX - 12 &&
              r.minX + alias <= tile.minX + tile.size + 12))
          .map(r => [r.code, r.fromX, r.fromZ, r.toX, r.toZ, r.minX, r.maxX, r.minZ, r.maxZ]);
      const subset = naturalSurfaceRoadCandidates(tile);
      assert.ok(subset.length <= allRoads.length, "candidate list cannot grow beyond canonical roads");
      assert.deepEqual(fragments([...subset]), fragments(allRoads),
        `road fragment missing or reordered at ${canonical.key} / shift ${shift}`);
    }
  }
});

test("feature-free detail tile 8x8 water probe skips only absent wilderness formations", () => {
  // The original landform search is the independent SEED witness. No
  // nonempty landform may be missed by the tile-centre conservative envelope,
  // including source-seam aliases and 512/128/32-unit detail scales.
  const anchors = [
    villages[0], villages[Math.floor(villages.length / 2)], cities[0],
    drainageRecipes[0].points[5], finalSurfaceEvidenceAnchors().bridge,
    { x: 0, z: 0 }, { x: 40000, z: 18000 },
  ];
  let negativeTiles = 0, checked = 0;
  for (const anchor of anchors) for (const level of [9, 11, 13]) {
    const canonical = tileForPosition(anchor.x, anchor.z, level);
    for (const shift of [0, SOURCE_PRESENTATION_WIDTH]) {
      const tile = shift ? { ...canonical, minX: canonical.minX + shift } : canonical,
        centerX = tile.minX + tile.size / 2,
        centerZ = tile.minZ + tile.size / 2,
        formations = nearbyLandforms(centerX, centerZ, tile.size);
      if (formations.length) continue;
      negativeTiles++;
      for (let z = 0; z <= 8; z++) for (let x = 0; x <= 8; x++) {
        const sx = tile.minX + tile.size * x / 8,
          sz = tile.minZ + tile.size * z / 8;
        assert.equal(landformAt(sx, sz), undefined,
          `empty conservative formation scan missed a local feature at ${sx}/${sz}`);
        assert.equal(naturalWaterKindAt(sx, sz), sparseNaturalWildernessWaterKindAt(sx, sz),
          `negative-only water classification diverged at ${sx}/${sz}`);
        checked++;
      }
    }
  }
  assert.ok(negativeTiles >= 4, "must exercise real formation-free tiles");
  assert.ok(checked >= 324, "must compare at least four full canonical probe grids");
});

test("bridge-bank second road scan skips only exact wider-search negatives", () => {
  // Independent original full-array .some loops preserve the strict wide and
  // inclusive narrow thresholds, road order and wrap-alias behavior.
  const candidates = [...roads.slice(0, 5), ...siteAccessRoads.slice(0, 2)],
    bridge = finalSurfaceEvidenceAnchors().bridge,
    probes = [
      bridge, villages[0], cities[0],
      { x: candidates[0].fromX, z: candidates[0].fromZ },
      { x: candidates[0].toX, z: candidates[0].toZ },
      { x: 200000, z: 80000 },
    ];
  let checked = 0;
  for (const p of probes) for (const shift of [-SOURCE_PRESENTATION_WIDTH, 0, SOURCE_PRESENTATION_WIDTH])
    for (const size of [0.25, 2, 32, 128]) {
      const x = p.x + shift, z = p.z,
        wide = size * Math.SQRT2 / 2 + 12,
        narrow = size * Math.SQRT2 / 2 + 2,
        referenceWide = candidates.some(r => roadDistanceAt(x, z, r, wide) < wide),
        referenceNarrow = candidates.some(r => roadDistanceAt(x, z, r, narrow) <= narrow),
        first = firstRoadWithinReach(x, z, candidates, wide),
        narrowed = first >= 0 &&
          firstRoadWithinReach(x, z, candidates, narrow, true, first) >= 0;
      assert.equal(first >= 0, referenceWide, `wide road verdict at ${x}/${z} size ${size}`);
      assert.equal(narrowed, referenceNarrow, `narrow road verdict at ${x}/${z} size ${size}`);
      checked++;
    }
  assert.equal(checked, 72);
});


test("WP #550 preserves canonical dry cliff and valley height curvature without a landform tag", () => {
  const dry = (y: number) => ({ wet: "none", y });
  const wet = (y: number) => ({ wet: "river", y });
  assert.equal(dryCellReliefMidpointNeeded(dry(10), dry(10), dry(10), dry(10), dry(24)), true,
    "a real dry hill must not be flattened merely because formationAt misses the midpoint");
  assert.equal(dryCellReliefMidpointNeeded(dry(10), dry(10), dry(10), dry(10), dry(-3)), true,
    "the actual dry valley floor must have a rendered top vertex");
  assert.equal(dryCellReliefMidpointNeeded(dry(10), dry(14), dry(18), dry(14), dry(14)), false,
    "planar dry slopes should keep their existing light mesh");
  assert.equal(dryCellReliefMidpointNeeded(dry(10), wet(10), dry(10), dry(10), dry(24)), false,
    "a mixed bank continues to use its separately canonical shoreline cut");
  assert.equal(dryCellReliefMidpointNeeded(dry(10), dry(10), dry(10), dry(10), wet(24)), false,
    "never add a dry-land cap over true water at the middle");
});

// A terrain midpoint must not be thrown away just because all its corners
// share the same material and are dry. This catches a genuine height ridge or
// bowl without introducing any presentation-only vertical exaggeration.
test("dry landform midpoint close terrain stays within its own tiny tile", () => {
  for (const size of [0.25, 0.5, 1, 2, 4, 8]) {
    const cells = detailTerrainResolution(size);
    assert.ok(Number.isInteger(cells) && cells >= 1,
      `tile size ${size} must have a whole positive cell count`);
    assert.equal(Math.ceil(cells) * (size / cells), size,
      `tile size ${size} must not render a quad outside its SEED tile`);
  }
  assert.equal(detailTerrainResolution(128), 32,
    "existing mid-level terrain budgets are unchanged");
  assert.equal(detailTerrainResolution(256), 64,
    "existing LOD pigment-grid continuity is unchanged");
});

test("dry landform midpoint close fallback retains real dry curvature but never caps wet banks", () => {
  assert.equal(closeDryReliefMidpointNeeded(10, 10, 10, 10, 18, true), true,
    "a canonical close-view ridge must not be flattened when adaptive replacement is absent");
  assert.equal(closeDryReliefMidpointNeeded(10, 10, 10, 10, -4, true), true,
    "a canonical valley floor must be a rendered vertex, not an interpolated diagonal");
  assert.equal(closeDryReliefMidpointNeeded(10, 14, 18, 14, 14, true), false,
    "planar graded slopes must retain their original cheap grid");
  assert.equal(closeDryReliefMidpointNeeded(10, 10, 10, 10, 18, false), false,
    "wet/shore cells must remain under their own shoreline replacement");
});

test("dry landform midpoint retains nonplanar canonical heights through original cliff and slope mesh", () => {
  assert.equal(dryReliefMidpointNeeded(10, 10, 10, 10, 24), true,
    "a SEED-owned hill peak must survive an otherwise flat dry quad");
  assert.equal(dryReliefMidpointNeeded(10, 10, 10, 10, -3), true,
    "a canonical valley floor must survive the same material quad");
  assert.equal(dryReliefMidpointNeeded(10, 14, 18, 14, 14), false,
    "a truly planar slope must not need extra triangles");
  assert.equal(dryReliefMidpointNeeded(10, 10, 10, 10, 10.02), false,
    "two-centimetre numeric difference does not merit extra triangles");

  // These exact positions are also used by the original in-game S003 cliff
  // and difficult-slope screenshots. Check the real detail-worker mesh path,
  // rather than treating a static inspector label as rendered height proof.
  const witnesses = [
    { name: "blocked cliff", x: -26817.80086086045, z: 27316.75066655874, walkable: false },
    { name: "difficult slope", x: -24190.289130830573, z: 28768.45437654417, walkable: true },
  ];
  for (const witness of witnesses) {
    assert.equal(finalSurfaceAt(witness.x, witness.z).walkable, witness.walkable,
      `${witness.name} changed its canonical traversal verdict`);
    for (const level of [14, 17]) {
      const tile = tileForPosition(witness.x, witness.z, level);
      const empty = { positions: new Float32Array(), normals: new Float32Array(),
        colors: new Uint8Array(), indices: new Uint32Array() };
      // Match tile-render-worker: natural replacement before base terrain,
      // then the exact tile ENU conversion consumed by the renderer.
      const refined = rebuildNaturalSurface(tile, empty);
      assert.ok(refined.replaced && refined.surfaceVertices > 0,
        `${witness.name} L${level} has no original final-surface detail mesh`);
      const originX = tile.minX + tile.size / 2, originZ = tile.minZ + tile.size / 2;
      const expectedHeights: number[] = [];
      for (let v = 0; v < refined.surfaceVertices; v++) {
        const i = v * 3, x = originX + refined.geometry.positions[i],
          z = originZ + refined.geometry.positions[i + 2],
          surface = finalSurfaceAt(x, z);
        const height = surface.water.kind === "none"
          ? surface.groundHeight : surface.water.level + 0.0025;
        assert.ok(Math.abs(refined.geometry.positions[i + 1] - height) < 0.002,
          `${witness.name} L${level} source vertex ${v} diverges from composed height`);
        expectedHeights.push(height);
      }
      const data = buildTile(tile, { skipBaseTerrain: true });
      data.terrain = refined.geometry;
      convertTileGeometryToEnu(tile, data);
      for (let v = 0; v < refined.surfaceVertices; v++) {
        const renderedMetres = data.terrain.positions[v * 3 + 1] * CANONICAL_METRES_PER_SOURCE_UNIT;
        assert.ok(Math.abs(renderedMetres - expectedHeights[v]) < 0.01,
          `${witness.name} L${level} ENU vertex ${v} diverges from original final surface`);
      }
    }
  }
});
