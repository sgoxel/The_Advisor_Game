import test from "node:test";
import assert from "node:assert/strict";
import { forestPerchLimb } from "../src/forest-perch-limb.ts";
import { forestCoverForTile } from "../src/forest-cover.ts";
import { forestTextureAt } from "../src/forest-texture.ts";
import { sourceUnitsPerMetreAt } from "../src/physical-scale.ts";
import { SOURCE_PRESENTATION_WIDTH, sourceToLonLat } from "../src/planet.ts";
import { isUnreservedCrowGround, seededCrowWoodlandForCell } from "../src/world-crow-woodland.ts";
import { finalSurfaceAt } from "../src/world-core.ts";

// Fixed canonical land cell on the outskirts of Alderwick. This fixture only
// inspects the terrain and emitted trees; it does not wait for animal activity.
const forestX = -6112, forestZ = 1451;
const x = forestX * 8 + 4, z = forestZ * 8 + 4;

test("the fixed SEED woodland edge returns the same bounded candidate trees drawn by the renderer", () => {
  const result = seededCrowWoodlandForCell(forestX, forestZ);
  assert.ok(result);
  const metric = sourceUnitsPerMetreAt(z);
  assert.equal(result.openBearing, Math.PI / 2);
  assert.deepEqual(result.edge.origin, { ...sourceToLonLat(x,z), elevation: finalSurfaceAt(x,z).groundHeight });
  assert.ok(forestTextureAt(x + 24 * metric.x,z) <= .22);
  assert.ok(forestTextureAt(x - 24 * metric.x,z) >= .55);
  const renderedTrees = forestCoverForTile({
    x: forestX, z: forestZ, minX: forestX * 8, minZ: forestZ * 8, size: 8, level: 0, key: "controlled-woodland",
  }).patches;
  assert.equal(result.trees.length, 8);
  assert.equal(result.trees.filter(tree=>forestPerchLimb(tree)).length,5);
  assert.ok(result.trees.slice(0,5).every(tree=>forestPerchLimb(tree)));
  assert.equal(new Set(result.trees.map(tree => tree.code)).size, 8);
  for (const tree of result.trees) assert.deepEqual(tree,renderedTrees.find(t => t.code === tree.code));
  assert.deepEqual(seededCrowWoodlandForCell(forestX + SOURCE_PRESENTATION_WIDTH / 8, forestZ),result);
  assert.deepEqual(seededCrowWoodlandForCell(forestX, forestZ),result);
});

test("settlement centres and invalid cells are not a woodland edge", () => {
  const townX = -6120, townZ = 1451;
  assert.ok(finalSurfaceAt(townX * 8 + 4,townZ * 8 + 4).reservedUse);
  assert.equal(seededCrowWoodlandForCell(townX,townZ),null);
  assert.equal(seededCrowWoodlandForCell(0,1e6),null);
  assert.equal(seededCrowWoodlandForCell(0,.5),null);
  assert.equal(seededCrowWoodlandForCell(Infinity,forestZ),null);
});

test("water, road grade, deck, unknown vegetation and claimed ground cannot stand in for a glade", () => {
  const land = finalSurfaceAt(x,z);
  assert.equal(isUnreservedCrowGround(land),true);
  assert.equal(isUnreservedCrowGround({...land,water:{...land.water,kind:"lake"}}),false);
  assert.equal(isUnreservedCrowGround({...land,traversal:"road"}),false);
  assert.equal(isUnreservedCrowGround({...land,deckHeight:land.groundHeight+2}),false);
  assert.equal(isUnreservedCrowGround({...land,vegetationDensityScale:NaN}),false);
  assert.equal(isUnreservedCrowGround({...land,groundMaterialOwnerId:"road-shoulder"}),false);
});
