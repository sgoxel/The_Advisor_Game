import test from "node:test";
import assert from "node:assert/strict";
import { riverShoreBedMix, riverShoreSeedPhase, riverShoreWidthM } from "../src/river-shore-optics.ts";
import { SOURCE_PRESENTATION_WIDTH } from "../src/planet.ts";

const phase = riverShoreSeedPhase("ADVISOR-0126-KERRAN");

test("world-anchored widths are repeatable, varied, bounded, and depend on seed", () => {
  const x = -34657.71599644446, z = 35872.14904888889;
  const widths = Array.from({ length: 40 }, (_, i) => riverShoreWidthM(x + i * .053, z + i * .071, phase));
  assert.ok(widths.every(w => w >= .76 && w <= 1.56));
  assert.ok(Math.max(...widths) - Math.min(...widths) > .2);
  assert.equal(riverShoreWidthM(x, z, phase), widths[0]);
  assert.notEqual(riverShoreWidthM(x, z, riverShoreSeedPhase("ADVISOR-0126-ALDERWICK")), widths[0]);
});

test("same position agrees across wrapped source representations", () => {
  const x = SOURCE_PRESENTATION_WIDTH / 2 - .003, z = 35872.14904888889;
  assert.ok(Math.abs(riverShoreWidthM(x, z, phase) - riverShoreWidthM(x - SOURCE_PRESENTATION_WIDTH, z, phase)) < 1e-9);
});

test("constant measured bed depth still produces ordered gradient samples", () => {
  const width = riverShoreWidthM(-34657.71599644446, 35872.14904888889, phase);
  const values = [0, .25, .5, .75, 1].map(t => riverShoreBedMix(t * width, .24, width, true));
  assert.ok(values[0] > 0 && values[4] === 0);
  assert.ok(values.slice(0, -1).every((v, i) => v > values[i + 1]));
  assert.ok(riverShoreBedMix(.3, .24, width, true) > riverShoreBedMix(.3, .6, width, true));
});

test("no contribution on dry ground, beyond the band or where excluded", () => {
  assert.equal(riverShoreBedMix(-.001, .24, 1, true), 0);
  assert.equal(riverShoreBedMix(2, .24, 1, true), 0);
  assert.equal(riverShoreBedMix(.1, .24, 1, false), 0);
  assert.equal(riverShoreBedMix(.1, NaN, 1, true), 0);
});
