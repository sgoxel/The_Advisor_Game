import { metresToSource, sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { wrapSourceX } from "./planet.ts";

type Point = { x: number; z: number };
type Plot = { widthM?: number; depthM?: number; width: number; depth: number; yawRad: number };
type Shell = { x: number; z: number; w: number; d: number };

/** The attached solid service volumes that overlap the main exterior box.
 * Both drawing and entrance location use these same physical footprints. */
export function attachedServiceShell(service: string | undefined, width: number, depth: number): Shell | undefined {
  if (service === "guard-office") return { x: width * .34, z: -depth * .28, w: width * .34, d: depth * .36 };
  if (service === "headman") return { x: width * .4, z: -depth * .08, w: width * .42, d: depth * .68 };
}

/** One closed exterior door on the existing service approach. Local x/z are
 * physical metres relative to the building; yaw is relative to its facing. */
export type ServiceEntrance = { x: number; z: number; wallYaw: number; width: number; height: number };

function rayShell(x: number, z: number, shell: Shell) {
  // Slab intersection with a local axis-aligned shell. The ray starts at the
  // lot centre, t=1 at the existing road target.
  const interval = (v: number, lo: number, hi: number): [number, number] | undefined => {
    if (!v) return lo <= 0 && hi >= 0 ? [-Infinity, Infinity] : undefined;
    return v > 0 ? [lo / v, hi / v] : [hi / v, lo / v];
  };
  const ix = interval(x, shell.x-shell.w/2, shell.x+shell.w/2),
    iz = interval(z, shell.z-shell.d/2, shell.z+shell.d/2);
  if (!ix || !iz) return;
  const enter = Math.max(ix[0],iz[0]), exit = Math.min(ix[1],iz[1]);
  if (!Number.isFinite(exit) || enter > exit || exit <= 0) return;
  return { enter, exit, side: ix[1] <= iz[1], shell };
}
export function serviceEntranceOnFacade(point: Point, plot: Plot, street?: Point, service?: string) {
  const width = plot.widthM ?? plot.width / metresToSource(1),
    depth = plot.depthM ?? plot.depth / metresToSource(1), yaw = plot.yawRad,
    metric = sourceUnitsPerMetreAt(point.z), c = Math.cos(yaw), s = Math.sin(yaw);
  let localX = 0, localZ = depth / 2, wallYaw = 0, span = width, spanCenter = 0;
  if (street) {
    const east = wrapSourceX(street.x - point.x) / metric.x, south = (street.z - point.z) / metric.z,
      dx = east * c - south * s, dz = east * s + south * c,
      main = rayShell(dx, dz, { x:0,z:0,w:width,d:depth }),
      attached = attachedServiceShell(service,width,depth), wing = attached && rayShell(dx,dz,attached);
    // Leave the connected union, not the buried seam behind a tower/wing.
    const face = main && wing && wing.enter <= main.exit && wing.exit > main.exit ? wing : main;
    if (face && face.exit <= 1) {
      localX = dx * face.exit;
      localZ = dz * face.exit;
      if (face.side) {
        wallYaw = Math.sign(dx) * Math.PI / 2;
        span = face.shell.d;
        spanCenter = face.shell.z;
      } else {
        wallYaw = dz < 0 ? Math.PI : 0;
        span = face.shell.w;
        spanCenter = face.shell.x;
      }
    }
  }
  const doorWidth = Math.min(1.30, span * .35), margin = doorWidth / 2 + .17,
    clamp = (v: number) => Math.max(spanCenter - span / 2 + margin, Math.min(spanCenter + span / 2 - margin, v));
  if (Math.abs(wallYaw) === Math.PI / 2) localZ = clamp(localZ);
  else localX = clamp(localX);
  return {
    door: {
      x: wrapSourceX(point.x + (localX * c + localZ * s) * metric.x),
      z: point.z + (-localX * s + localZ * c) * metric.z,
    },
    entrance: { x: localX, z: localZ, wallYaw, width: doorWidth, height: 2.20 } satisfies ServiceEntrance,
  };
}
