import assert from "node:assert/strict";
import test from "node:test";

test("surveyed Kerran bank opt-in changes wet pigment only, not canonical mesh positions", async () => {
  Object.assign(globalThis, { __ADVISOR_SEED__: "ADVISOR-0126-KERRAN" });
  const { tileForPosition, WORLD_SEED } = await import("../src/world.ts");
  const { rebuildNaturalSurface } = await import("../src/natural-surface-mesh.ts");
  const { naturalWaterKindAt } = await import("../src/hydrology.ts");
  const x = -34657.71599644446, z = 35872.14904888889;
  assert.equal(WORLD_SEED, "ADVISOR-0126-KERRAN");
  const tile = tileForPosition(x, z, 15);
  assert.equal(tile.size, 8);
  const original = {positions:new Float32Array(), normals:new Float32Array(), colors:new Uint8Array(), indices:new Uint32Array()};
  const stock = rebuildNaturalSurface(tile, original);
  const candidate = rebuildNaturalSurface(tile, original, {seed:WORLD_SEED,isSurveyedNaturalBank:(sx, sz) => Math.hypot(sx-x,sz-z)<.29});
  assert.ok(stock.replaced && candidate.replaced);
  const {colors, ...other} = candidate.geometry;
  const {colors:baseline, ...stockOther} = stock.geometry;
  assert.deepEqual(other, stockOther);
  assert.equal(candidate.leaves, stock.leaves);
  assert.equal(candidate.samples, stock.samples);
  assert.equal(colors.length, baseline.length);
  let differences = 0;
  for (let i = 0; i < colors.length; i += 4) {
    assert.equal(colors[i+3], baseline[i+3]);
    if (colors[i]===baseline[i] && colors[i+1]===baseline[i+1] && colors[i+2]===baseline[i+2]) continue;
    differences++;
    const j = i * 3 / 4;
    const sx = tile.minX+tile.size/2+other.positions[j],sz = tile.minZ+tile.size/2+other.positions[j+2];
    assert.equal(naturalWaterKindAt(sx,sz),"river");
    assert.ok(Math.hypot(sx-x,sz-z)<.290001);
  }
  assert.ok(differences>0);
  console.log(JSON.stringify({ tile:tile.key, vertices:colors.length/4, changedWetVertices:differences }));
});
