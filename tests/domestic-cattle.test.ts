import assert from "node:assert/strict";
import { test } from "node:test";
import { cattleHerdForPasture, cattleHerdsFor, cattleStateAt } from "../src/domestic-cattle.ts";
import { tickAtLocalTime } from "../src/clock.ts";
import { cities, villages } from "../src/geography.ts";
import { greatCircleDistance, lonLatToSource } from "../src/planet.ts";
import { settlementExteriorFor } from "../src/settlement-exterior.ts";
import { finalSurfaceAt, resolvedFarmPasturesFor } from "../src/world.ts";

function farmFixture() {
  const village = villages.find(p => p.name === "Deep Sablewell")!;
  const plot = resolvedFarmPasturesFor(village)[0];
  assert.ok(plot);
  const farm = settlementExteriorFor(village).plots.find(p => p.id === plot.farmsteadId);
  assert.ok(farm?.ownerId && farm.ownerId === plot.ownerId);
  return { plot, village };
}

test("four stable cattle bind to an actual SEED farm and pasture using a controlled water supply", () => {
  const { plot } = farmFixture(), herd = cattleHerdForPasture(plot, () => 45);
  assert.ok(herd);
  assert.equal(herd.members.length, 4);
  assert.equal(herd.ownerId, plot.ownerId);
  assert.equal(herd.pastureId, plot.pastureId);
  assert.equal(herd.waterDistanceM, 45);
  assert.equal(new Set(herd.members.map(c => c.code)).size, 4);
  for (const [i, animal] of herd.members.entries()) {
    const source = lonLatToSource(animal.position.lon, animal.position.lat), s = finalSurfaceAt(source.x, source.z);
    assert.ok(s.walkable && s.water.kind === "none" && s.traversal !== "road" && s.deckHeight === null);
    assert.ok(Math.abs(animal.position.elevation - s.surfaceHeight) < .01);
    for (const b of herd.members.slice(i+1)) assert.ok(greatCircleDistance(animal.position, b.position) >= 3.49);
    const at = (second: number) => tickAtLocalTime(2, second, animal.position.lon);
    assert.equal(cattleStateAt(animal, at(3*3600)).action, "rest");
    const noon = cattleStateAt(animal, at(12*3600));
    assert.ok(noon.action === "graze" || noon.action === "chew");
    cattleStateAt(animal, at(21*3600));
    assert.deepEqual(cattleStateAt(animal, at(12*3600)), noon);
  }
  assert.deepEqual(cattleHerdForPasture({ ...plot }, () => 45), herd);
});

test("dry or undersized pasture and city placement fail closed", () => {
  const { plot, village } = farmFixture();
  assert.equal(cattleHerdForPasture(plot, () => 181), null);
  assert.equal(cattleHerdForPasture({ ...plot, width: .05 }, () => 45), null);
  assert.deepEqual(cattleHerdsFor(village), [], "no cattle are invented where the real pasture lacks nearby water");
  assert.deepEqual(cattleHerdsFor(cities[0]), []);
});
