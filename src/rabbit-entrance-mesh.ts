import type { AssetMesh } from "./asset-meshes.ts";

type V = readonly [number, number, number];
const soil: V[] = [[56, 28, 12], [68, 35, 15], [49, 23, 10], [79, 42, 19]];
const sod: V[] = [[29, 45, 12], [38, 54, 15], [34, 40, 12], [46, 53, 17]];
const dark: V = [3, 2, 1];
const tunnel: V[] = [[13, 7, 3], [16, 8, 3], [11, 5, 2], [18, 9, 4]];

/** Metric exterior prop: a low irregular bank, an earthen lip and a
 * recessed dark end wall. It does not excavate or modify terrain. +Z opens
 * toward the approach fan; the canonical mouth is the origin. */
export function rabbitEntranceMesh(): AssetMesh {
  const positions: number[] = [], colors: number[] = [];
  const tri = (a: V, b: V, c: V, color: V) => { positions.push(...a, ...b, ...c); colors.push(...color); };
  const quad = (a: V, b: V, c: V, d: V, color: V) => { tri(a, b, c, color); tri(a, c, d, color); };
  const stages = 10, lip: V[] = [], rim: V[] = [], tail: V[] = [], throat: V[] = [];
  for (let i = 0; i <= stages; i++) {
    const theta = Math.PI * i / stages, x = Math.cos(theta), h = Math.sin(theta),
      rough = 1 + .08 * Math.sin(i * 2.48);
    lip.push([x * .31 * rough, -.035 + h * .41 * rough, .26 - h * .30 + .018 * Math.cos(i * 1.6)]);
    throat.push([x * .25, -.10 + h * .31, -.40]);
    rim.push([x * .60 * rough, -.19 + h * .66 * rough, -.17 + .05 * Math.sin(i * 1.8)]);
    tail.push([x * .71 * rough, -.25, -.63 - h * .29]);
  }
  for (let i = 0; i < stages; i++) {
    quad(lip[i], lip[i + 1], rim[i + 1], rim[i], soil[i % soil.length]);
    quad(rim[i], rim[i + 1], tail[i + 1], tail[i], sod[i % sod.length]);
    quad(throat[i], throat[i + 1], lip[i + 1], lip[i], tunnel[(i + 2) % tunnel.length]);
    tri(throat[i], throat[i + 1], [0, -.10, -.40], dark);
  }
  // A thin, irregular threshold remains legible from the strategy camera.
  const a: V = [-.28, .034, -.27], b: V = [.28, .034, -.27], c: V = [.21, .016, .35], d: V = [-.18, .016, .33];
  quad(a, d, c, b, tunnel[0]);
  return { positions: Float32Array.from(positions), colors: Uint8Array.from(colors),
    indices: Uint32Array.from({ length: positions.length / 3 }, (_, i) => i), triangles: colors.length / 3 };
}
