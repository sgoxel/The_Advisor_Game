import test from "node:test";
import assert from "node:assert/strict";

test("opt-in close Kerran tile exposes the authored Millwell residence without changing geometry", async () => {
  Object.assign(globalThis, { __ADVISOR_SEED__: "ADVISOR-0126-KERRAN" });
  const { WORLD_SEED, featuresFor, tileForPosition } = await import("../src/world.ts");
  const { buildTile } = await import("../src/geometry.ts");
  assert.equal(WORLD_SEED, "ADVISOR-0126-KERRAN");
  const x = -30818.430299504722, z = 14953.6824095376;
  const tile = tileForPosition(x, z, 15);
  assert.equal(tile.size, 8);
  const feature = featuresFor(tile).find(item => item.kind === "residence" && Math.abs(item.x - x) < 1e-6 && Math.abs(item.z - z) < 1e-6);
  assert.equal(feature?.name, "Millwell House");
  assert.ok(feature);
  const stock = buildTile(tile, { skipBaseTerrain: true });
  const { residenceInteriorSources, ...optIn } = buildTile(tile, { skipBaseTerrain: true, includeResidenceInteriorSources: true });
  assert.deepEqual(stock, optIn);
  const source = residenceInteriorSources?.find(item => item.interiorId === feature.code);
  assert.ok(source);
  assert.equal(source.entranceX, feature.entranceX);
  assert.equal(source.entranceZ, feature.entranceZ);
  assert.equal(source.openingWidthM, 1.35);
  assert.equal(source.openingHeightM, 2.2);
  assert.deepEqual(structuredClone(source), source);
  assert.equal(buildTile(tile, { terrainOnly: true, includeResidenceInteriorSources: true }).residenceInteriorSources, undefined);
});
