import * as pc from "playcanvas";
import { initializeRenderer } from "./renderer-policy.ts";
export const rendererState = {
  requested: "webgpu",
  backend: "" as string,
  phase: "starting" as "starting" | "ready" | "failed" | "lost",
  error: "",
  fallbackReason: "",
};
Object.defineProperty(window, "advisorRenderer", { value: rendererState });

/** Optional explicit backend: `?renderer=webgl2` or `?renderer=webgpu`.
 *
 * Automatic selection stays the default. This exists because a backend-specific
 * rendering fault (the reported flat dark-green frame) cannot be isolated from
 * inside the app when the machine only offers one working backend: the same URL
 * with the other backend turns "which layer is broken?" into a single observation. */
function requestedBackend(): "webgpu" | "webgl2" | undefined {
  try {
    const forced = new URLSearchParams(location.search).get("renderer");
    return forced === "webgpu" || forced === "webgl2" ? forced : undefined;
  } catch { return undefined; }
}

export async function createRenderer(
  canvas: HTMLCanvasElement,
): Promise<pc.GraphicsDevice> {
  const options = {
    antialias: true,
    powerPreference: "default" as const,
    xrCompatible: false,
  };
  const required = requestedBackend();
  try {
    const { device, fallbackReason } = await initializeRenderer<
      pc.GraphicsDevice & {
        initWebGpu?: (
          glslangUrl: undefined,
          twgslUrl: undefined,
        ) => Promise<unknown>;
      }
    >(
      {
        secure: isSecureContext,
        gpuAvailable: !!(navigator as Navigator & { gpu?: unknown }).gpu,
        requireBackend: required,
      },
      () =>
        new pc.WebgpuGraphicsDevice(canvas, {
          ...options,
          featureLevel: "bare",
        }),
      () => {
        // A canvas bound to WebGPU cannot acquire a WebGL2 context, even after
        // device destruction. Use a fresh surface after any GPU failure.
        const replacement = canvas.cloneNode(false) as HTMLCanvasElement;
        canvas.replaceWith(replacement);
        return new pc.WebglGraphicsDevice(replacement, options);
      },
    );
    rendererState.requested = required ?? "auto";
    rendererState.backend = device.deviceType;
    rendererState.fallbackReason = fallbackReason;
    rendererState.phase = "ready";
    return device;
  } catch (error) {
    rendererState.phase = "failed";
    rendererState.error =
      error instanceof Error ? error.message : String(error);
    throw error;
  }
}
