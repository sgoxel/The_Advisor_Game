import assert from "node:assert/strict";
import test from "node:test";
import { riverShoreInwardM } from "../src/river-shore-edge.ts";
import { CANONICAL_METRES_PER_SOURCE_UNIT, SOURCE_PRESENTATION_WIDTH } from "../src/planet.ts";

// Canonical Kerran segment measured by the generated-world scout for #1134.
const span = {ax:-34772.35048642077,az:35757.97321062769,bx:-34568.65275145343,bz:35953.70246251926,width:2.8756416026619265};
const x = -34655.70472175291, z = 35870.05589165712;
const dx = span.bx - span.ax, dz = span.bz - span.az, len = Math.hypot(dx,dz);
const nx = -dz / len, nz = dx / len;

test("the three wet Kerran cross-section probes have ordered inward distances", () => {
  const values = [.015, .05, .1].map(inside => riverShoreInwardM(
    x + (span.width - inside) * nx, z + (span.width - inside) * nz, "river", true, [span],
  ));
  assert.ok(values.every(v => v !== null && v > 0));
  assert.ok(values[0]! < values[1]! && values[1]! < values[2]!);
  // At this latitude one source unit projected onto this bank normal is
  // less than the equatorial metres-per-unit conversion.
  assert.ok(values[2]! < .1 * CANONICAL_METRES_PER_SOURCE_UNIT);
});

test("skip dry points, lake water, engineered banks, endpoints and ambiguous overlaps", () => {
  assert.equal(riverShoreInwardM(x, z, "none", true, [span]), null);
  assert.equal(riverShoreInwardM(x, z, "lake", true, [span]), null);
  assert.equal(riverShoreInwardM(x, z, "river", false, [span]), null);
  assert.equal(riverShoreInwardM(span.ax, span.az, "river", true, [span]), null);
  assert.equal(riverShoreInwardM(x, z, "river", true, [span, {...span, bx:span.bx+1}]), null);
  assert.equal(riverShoreInwardM(x + 30, z, "river", true, [span]), null);
});

test("coincident world positions across the source wrap use the same bank", () => {
  const a = riverShoreInwardM(x, z, "river", true, [span]);
  const b = riverShoreInwardM(x + SOURCE_PRESENTATION_WIDTH, z, "river", true, [span]);
  assert.ok(a !== null && b !== null && Math.abs(a - b) < 1e-7);
});
