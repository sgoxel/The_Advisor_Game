/**
 * WP-S009-003-001 — app-owned resource ledger.
 *
 * The combined CPU+GPU estimate must count each owned resource once per side,
 * must include queued uploads (they become GPU memory), and must never present an
 * incomplete measurement as a complete one.
 */
import test from "node:test";
import assert from "node:assert/strict";

import {
  UNMEASURED_CATEGORIES,
  buildLedger,
  exceedsCeiling,
  shouldTrim,
} from "../src/memory-ledger.ts";
import { STREAMING_MEMORY_POLICY } from "../src/streaming.ts";

const input = (over = {}) => ({
  cachedGeometryBytes: 1_000_000,
  readyUploadBytes: 250_000,
  surfaceBytes: 4_000_000,
  continuityCpuBytes: 500_000,
  ...over,
});

test("the combined total counts cached geometry once per side", () => {
  const ledger = buildLedger(input());
  assert.equal(ledger.categories["cached-geometry-cpu"], 1_000_000);
  assert.equal(ledger.categories["cached-geometry-gpu"], 1_000_000);
  // Present on both sides, but not double-counted within one side.
  assert.equal(ledger.cpuBytes, 1_000_000 + 250_000 + 4_000_000 + 500_000);
});

test("queued uploads are counted on both CPU and GPU (the original undercount)", () => {
  const withUploads = buildLedger(input());
  const withoutUploads = buildLedger(input({ readyUploadBytes: 0 }));
  assert.equal(withUploads.categories["ready-upload-gpu"], 250_000);
  // The GPU side must grow by the queued bytes; previously it did not at all.
  assert.equal(withUploads.gpuBytes - withoutUploads.gpuBytes, 250_000);
  assert.equal(withUploads.combinedBytes - withoutUploads.combinedBytes, 500_000, "once per side");
});

test("the surface texture is padded on the GPU side only", () => {
  const ledger = buildLedger(input({ surfaceBytes: 3_000_000 }));
  assert.equal(ledger.categories["surface-texture-cpu"], 3_000_000);
  assert.equal(ledger.categories["surface-texture-gpu"], Math.ceil(3_000_000 * 4 / 3));
});

test("combined equals CPU plus GPU exactly", () => {
  const ledger = buildLedger(input());
  assert.equal(ledger.combinedBytes, ledger.cpuBytes + ledger.gpuBytes);
});

test("unmeasured resource classes are named rather than treated as zero", () => {
  const ledger = buildLedger(input());
  // Device VRAM now covers shadow maps, render targets and engine pools, and the
  // asset registry covers GLB/illustration textures. What remains outside the
  // ledger is engine state the engine itself does not report.
  assert.ok(ledger.unmeasured.length >= 2);
  for (const expected of ["shader-programs", "driver-internal-padding"]) {
    assert.ok(ledger.unmeasured.includes(expected), `"${expected}" must be declared unmeasured`);
  }
  assert.equal(ledger.unmeasured.includes("glb-model-textures"), false, "assets are measured, not declared unknown");
  assert.equal(ledger.unmeasured.includes("shadow-maps"), false, "shadow maps are covered by device VRAM");
  assert.equal(ledger.lowerBound, true, "an incomplete measurement must be labelled a lower bound");
  assert.equal(UNMEASURED_CATEGORIES.length, ledger.unmeasured.length);
});

test("measured asset bytes are counted on the GPU side", () => {
  const withAssets = buildLedger({ ...input(), assetTextureBytes: 349_333, assetMeshBytes: 120_000 });
  const without = buildLedger(input());
  assert.equal(withAssets.categories["asset-textures"], 349_333);
  assert.equal(withAssets.categories["asset-meshes"], 120_000);
  assert.equal(withAssets.gpuBytes - without.gpuBytes, 469_333, "assets are GPU-resident");
  assert.equal(withAssets.cpuBytes, without.cpuBytes, "no second CPU copy is assumed");
});

test("negative or non-finite inputs can never reduce the total", () => {
  const ledger = buildLedger({
    cachedGeometryBytes: -5_000,
    readyUploadBytes: Number.NaN,
    surfaceBytes: -1,
    continuityCpuBytes: Number.POSITIVE_INFINITY,
  });
  const values = Object.values(ledger.categories);
  for (const value of values) assert.ok(Number.isFinite(value) && value >= 0, `bad category value: ${value}`);
});

test("an empty ledger is zero, not negative", () => {
  const ledger = buildLedger({ cachedGeometryBytes: 0, readyUploadBytes: 0, surfaceBytes: 0, continuityCpuBytes: 0 });
  assert.equal(ledger.combinedBytes, 0);
  assert.equal(ledger.cpuBytes, 0);
  assert.equal(ledger.gpuBytes, 0);
});

test("trim and ceiling thresholds follow the documented policy", () => {
  const policy = STREAMING_MEMORY_POLICY;
  assert.equal(policy.combinedBytes, 1_000_000_000, "the approved ceiling is 1 GB");
  const small = buildLedger(input());
  const huge = buildLedger(input({ cachedGeometryBytes: 900_000_000 }));

  assert.equal(exceedsCeiling(small, policy.combinedBytes), false);
  assert.equal(exceedsCeiling(huge, policy.combinedBytes), true);
  assert.equal(shouldTrim(small, policy.cacheTrimStartBytes), false);
  assert.equal(shouldTrim(huge, policy.cacheTrimStartBytes), true);
});

test("a realistic warm scene stays far below the ceiling", () => {
  // 60 retained tiles of ~150 KB plus a 2048x1024 globe surface.
  const ledger = buildLedger({
    cachedGeometryBytes: 60 * 150_000,
    readyUploadBytes: 0,
    surfaceBytes: 2048 * 1024 * 4,
    continuityCpuBytes: 8_000_000,
  });
  assert.ok(ledger.combinedBytes < 100_000_000, `warm scene should be well under 100 MB, got ${ledger.combinedBytes}`);
  assert.equal(exceedsCeiling(ledger, 1_000_000_000), false);
});

test("transient worker scratch is reported separately from retained memory", () => {
  const withScratch = buildLedger({ ...input(), transientCpuBytes: 470_000_000 });
  const withoutScratch = buildLedger(input());
  assert.equal(withScratch.transientBytes, 470_000_000);
  assert.equal(withoutScratch.transientBytes, 0);
  // The steady-state cost is visible without the transient peak.
  assert.equal(withScratch.combinedBytes - withoutScratch.combinedBytes, 470_000_000);
  assert.equal(withScratch.categories["transient-worker-scratch"], 470_000_000);
  // Transient memory is still admitted against the ceiling (conservative).
  assert.ok(withScratch.combinedBytes > withoutScratch.combinedBytes);
});

test("a transient peak that is released leaves the retained total unchanged", () => {
  const peak = buildLedger({ ...input(), transientCpuBytes: 200_000_000 });
  const settled = buildLedger({ ...input(), transientCpuBytes: 0 });
  assert.equal(peak.cpuBytes - peak.transientBytes, settled.cpuBytes - settled.transientBytes);
});
test("device VRAM supersedes the narrower texture estimates instead of double counting", () => {
  const narrow = buildLedger({ ...input(), assetTextureBytes: 349_333 });
  const device = buildLedger({ ...input(), assetTextureBytes: 349_333, deviceVramTextures: 17_175_788, deviceVramBuffers: 240_012 });

  // The narrower estimates are zeroed: the device figure already includes them.
  assert.equal(device.categories["asset-textures"], 0);
  assert.equal(device.categories["surface-texture-gpu"], 0);
  assert.equal(device.categories["device-vram-textures"], 17_175_788);
  assert.equal(device.categories["device-vram-buffers"], 240_012);

  // The total must not include both the estimate and the authoritative figure.
  assert.ok(device.gpuBytes > narrow.gpuBytes, "device VRAM covers more than assets alone");
  assert.ok(device.gpuBytes < narrow.gpuBytes + 349_333 + 17_175_788, "no double counting");
});

test("without device VRAM the narrower estimates are still used", () => {
  const ledger = buildLedger({ ...input(), assetTextureBytes: 349_333 });
  assert.equal(ledger.categories["asset-textures"], 349_333);
  assert.equal(ledger.categories["device-vram-textures"], 0);
  assert.ok(ledger.categories["surface-texture-gpu"] > 0);
});
test("terrain buffers are not counted twice when the device reports buffer VRAM", () => {
  const estimateOnly = buildLedger(input());
  const withDevice = buildLedger({ ...input(), deviceVramBuffers: 3_993_848 });
  // The local GPU estimate must be zeroed: the device figure already contains it.
  assert.equal(withDevice.categories["cached-geometry-gpu"], 0);
  assert.equal(withDevice.categories["device-vram-buffers"], 3_993_848);
  // The CPU copy is genuinely separate memory and must NOT be zeroed.
  assert.equal(withDevice.categories["cached-geometry-cpu"], estimateOnly.categories["cached-geometry-cpu"]);
  // Total GPU cannot exceed device buffers by the old estimate as well.
  assert.ok(withDevice.gpuBytes < estimateOnly.gpuBytes + 3_993_848 + 1);
});

test("GPU texture accounting does not hide the retained CPU globe pixels", () => {
  const fallback = buildLedger(input());
  const device = buildLedger(input({
    deviceVramTextures: 17_175_788,
    deviceVramBuffers: 3_993_848,
  }));
  assert.equal(device.categories["surface-texture-cpu"], 4_000_000);
  assert.equal(device.cpuBytes, fallback.cpuBytes);
  assert.equal(device.categories["surface-texture-gpu"], 0);
  assert.equal(device.categories["device-vram-textures"], 17_175_788);
  assert.equal(device.combinedBytes, fallback.cpuBytes + device.gpuBytes);
});
