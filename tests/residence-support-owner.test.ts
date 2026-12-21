import test from "node:test";
import assert from "node:assert/strict";
import { chooseResidenceSupport } from "../src/residence-support-owner.ts";

const key = JSON.stringify(["ADVISOR-0126-KERRAN", "Millwell", 8]);
const room = { portalKey: key, halfWidthM: 2.8, depthM: 8 };
const stock = { owner: "stock terrain", y: 22.17275172153711 };
const owned = { owner: "prepared room", y: stock.y };

test("only the active matching room can own coincident interior support", () => {
  let probes = 0;
  const sample = () => { probes++; return owned; };
  for (const active of [undefined, "", "other portal"]) {
    assert.equal(chooseResidenceSupport(active, room, 0, .85, stock, sample), stock);
  }
  assert.equal(chooseResidenceSupport(key, undefined, 0, .85, stock, sample), stock);
  assert.equal(probes, 0);
  assert.equal(chooseResidenceSupport(key, room, 0, .85, stock, sample), owned);
  assert.equal(probes, 1);
});

test("doorway plane, perimeter and invalid coordinates never replace stock support", () => {
  for (const [x, z] of [[0, 0], [0, -.01], [0, 8], [0, 9], [2.8, 1], [-2.9, 1], [NaN, 1], [0, Infinity]]) {
    assert.equal(chooseResidenceSupport(key, room, x, z, stock, () => assert.fail("room sampled outside its strict footprint")), stock);
  }
  assert.equal(chooseResidenceSupport(key, {...room, depthM: NaN}, 0, 1, stock, () => assert.fail("invalid footprint sampled")), stock);
  assert.equal(chooseResidenceSupport(key, room, 0, 1, stock, () => undefined), stock);
});
