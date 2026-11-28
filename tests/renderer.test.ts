import { test } from "node:test";
import assert from "node:assert/strict";
import {
  initializeRenderer,
  type RendererDevice,
} from "../src/renderer-policy.ts";
const environment = { secure: true, gpuAvailable: true };
const gl = (): RendererDevice => ({ deviceType: "webgl2", destroy() {} });
test("WebGPU is preferred without allocating WebGL2", async () => {
  const gpu: RendererDevice = {
    deviceType: "webgpu",
    destroy() {},
    async initWebGpu() {
      return gpu;
    },
  };
  const result = await initializeRenderer(
    environment,
    () => gpu,
    () => {
      throw Error("Unexpected fallback");
    },
  );
  assert.equal(result.device, gpu);
  assert.equal(result.fallbackReason, "");
});
test("blocked adapter releases WebGPU before allocating WebGL2", async () => {
  let destroyed = false;
  const result = await initializeRenderer(
    environment,
    () => ({
      deviceType: "webgpu",
      destroy() {
        destroyed = true;
      },
      async initWebGpu() {
        throw Error("No adapter");
      },
    }),
    () => {
      assert.ok(destroyed);
      return gl();
    },
  );
  assert.equal(result.device.deviceType, "webgl2");
  assert.match(result.fallbackReason, /No adapter/);
});
test("missing API and insecure context go directly to WebGL2", async () => {
  for (const env of [
    { secure: false, gpuAvailable: true },
    { secure: true, gpuAvailable: false },
  ]) {
    const result = await initializeRenderer(
      env,
      () => {
        throw Error("Unexpected GPU allocation");
      },
      gl,
    );
    assert.equal(result.device.deviceType, "webgl2");
    assert.ok(result.fallbackReason);
  }
});
test("factory failure and cancelled initialization fall back", async () => {
  const result = await initializeRenderer(
    environment,
    () => {
      throw Error("Constructor failed");
    },
    gl,
  );
  assert.match(result.fallbackReason, /Constructor failed/);
  let destroyed = false;
  const cancelled = await initializeRenderer(
    environment,
    () => ({
      deviceType: "webgpu",
      destroy() {
        destroyed = true;
      },
      async initWebGpu() {
        return null;
      },
    }),
    gl,
  );
  assert.ok(destroyed);
  assert.match(cancelled.fallbackReason, /cancelled/);
});
test("both backend failures report both reasons", async () => {
  await assert.rejects(
    initializeRenderer(
      environment,
      () => ({
        deviceType: "webgpu",
        destroy() {},
        async initWebGpu() {
          throw Error("No adapter");
        },
      }),
      () => {
        throw Error("No context");
      },
    ),
    /No adapter.*No context/,
  );
});
test("a non-rendering backend cannot be accepted", async () => {
  let destroyed = false;
  await assert.rejects(
    initializeRenderer({ secure: true, gpuAvailable: false }, gl, () => ({
      deviceType: "null",
      destroy() {
        destroyed = true;
      },
    })),
    /Unexpected WebGL2/,
  );
  assert.ok(destroyed);
});

test("adaptive WebGPU software rendering can fall below DPR=1 without changing viewport truth", async () => {
  const { nextPixelRatio } = await import("../src/render-resolution.ts");
  assert.equal(nextPixelRatio(1, 50, 1), .75,
    "a slow 1x-DPR renderer must actually reduce software-GPU fragment load");
  assert.equal(nextPixelRatio(.75, 50, 1), .5);
  assert.equal(nextPixelRatio(.5, 50, 1), .5,
    "bounded internal render resolution must not collapse to zero");
  assert.equal(nextPixelRatio(.5, 12, 1), .75,
    "performance recovery restores detail progressively and deterministically");
  assert.equal(nextPixelRatio(1, 12, 1), 1,
    "no supersampling above the native viewport");
  assert.equal(nextPixelRatio(2, 50, 2), 1.75,
    "high-DPR devices retain their existing progressive quality behavior");
});

test("an explicit WebGL2 request never allocates WebGPU", async () => {
  // ?renderer=webgl2 is the isolation switch for a backend-specific rendering
  // fault. It must not even attempt WebGPU, so the two backends cannot be mixed
  // up while diagnosing, and the honest reason is reported.
  const result = await initializeRenderer(
    { ...environment, requireBackend: "webgl2" },
    () => { throw Error("WebGPU must not be attempted when WebGL2 is required"); },
    () => gl(),
  );
  assert.equal(result.device.deviceType, "webgl2");
  assert.match(result.fallbackReason, /WebGL2 requested explicitly/);
});

test("an explicit WebGPU request still falls back rather than leaving no renderer", async () => {
  // A forced backend is a preference, never a way to break the page: if the
  // requested backend is unavailable the working one is used and the reason says so.
  const result = await initializeRenderer(
    { ...environment, requireBackend: "webgpu" },
    () => ({ deviceType: "webgpu", destroy() {}, async initWebGpu() { throw Error("No adapter"); } }),
    () => gl(),
  );
  assert.equal(result.device.deviceType, "webgl2");
  assert.match(result.fallbackReason, /No adapter/);
});

test("automatic selection is unchanged when no backend is requested", async () => {
  const gpu: RendererDevice = { deviceType: "webgpu", destroy() {}, async initWebGpu() { return gpu; } };
  const result = await initializeRenderer(environment, () => gpu, () => { throw Error("Unexpected"); });
  assert.equal(result.device.deviceType, "webgpu");
  assert.equal(result.fallbackReason, "");
});
