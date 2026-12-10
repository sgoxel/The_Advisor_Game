import type { FocusFootprint } from "./focus-locomotion.ts";
import { CANONICAL_METRES_PER_SOURCE_UNIT } from "./planet.ts";
import { cameraElevationForHalfHeight, type View } from "./world-core.ts";

export type FocusCameraView = Pick<View, "x" | "z" | "yaw" | "halfHeight" | "aspect" | "elevationAngle" | "cameraSideReach">;
type FocusBuffer = Pick<FocusFootprint, "entryBufferM" | "exitBufferM">;

/** One ground footprint and buffer shared by residents and animals, independent of rendering and selection. */
export function cameraFocusGeometry(view: FocusCameraView, buffer: FocusBuffer) {
  const pitch = view.elevationAngle ?? cameraElevationForHalfHeight(view.halfHeight);
  const reach = view.cameraSideReach ?? 0;
  if (![view.x, view.z, view.yaw, view.halfHeight, view.aspect, pitch, reach,
      buffer.entryBufferM, buffer.exitBufferM].every(Number.isFinite) ||
      view.halfHeight <= 0 || view.aspect <= 0 || pitch <= 0 || pitch > Math.PI / 2 ||
      reach < 0 || buffer.entryBufferM < 0 || buffer.exitBufferM < buffer.entryBufferM)
    throw new RangeError("Invalid camera footprint or locomotion buffer");
  // The camera's facing side extends the ground footprint by its conservative
  // relief reach. Source camera z increases south, opposite metric north.
  const shiftM = reach * CANONICAL_METRES_PER_SOURCE_UNIT / 2;
  return { shiftM, shape: {
    angleRad: view.yaw,
    halfWidthM: view.halfHeight * view.aspect * CANONICAL_METRES_PER_SOURCE_UNIT,
    halfDepthM: view.halfHeight * CANONICAL_METRES_PER_SOURCE_UNIT / Math.sin(pitch) + shiftM,
    ...buffer,
  } };
}
