import type { AssetMesh } from "./asset-meshes.ts";

type V = readonly [number, number, number];
const soil: V[] = [[56, 28, 12], [68, 35, 15], [49, 23, 10], [79, 42, 19]];
const sod: V[] = [[29, 45, 12], [38, 54, 15], [34, 40, 12], [46, 53, 17]];
const dark: V = [3, 2, 1];
const tunnel: V[] = [[13, 7, 3], [16, 8, 3], [11, 5, 2], [18, 9, 4]];

/** Metric exterior prop: a low irregular bank, an earthen lip and a
 * recessed dark end wall. It does not excavate or modify terrain. +Z opens
 * toward the approach fan; the canonical mouth is the origin. */
export function rabbitEntranceMesh(groundDelta: (x: number, z: number) => number = () => 0): AssetMesh {
  const positions: number[] = [], colors: number[] = [];
  const offsets = new Map<string, number>();
  const emit = ([x, y, z]: V) => {
    const key = `${x}/${z}`;
    const delta = offsets.get(key) ?? groundDelta(x, z);
    offsets.set(key, delta);
    positions.push(x, y + delta, z);
  };
  const tri = (a: V, b: V, c: V, color: V) => { emit(a); emit(b); emit(c); colors.push(...color); };
  const quad = (a: V, b: V, c: V, d: V, color: V) => { tri(a, b, c, color); tri(a, c, d, color); };
  const stages = 14, lip: V[] = [], rim: V[] = [], tail: V[] = [], throat: V[] = [];
  for (let i = 0; i <= stages; i++) {
    const theta = Math.PI * i / stages, x = Math.cos(theta), h = Math.sin(theta),
      rough = 1 + .08 * Math.sin(i * 2.48);
    lip.push([x * .34 * rough, -.04 + h ** .68 * .53, .15 - h * .22 + .018 * Math.cos(i * 1.6)]);
    throat.push([x * .27, -.09 + h ** .68 * .48, -.40]);
    rim.push([x * .58 * rough, -.23 + h ** .9 * .79, -.28 + .05 * Math.sin(i * 1.8)]);
    tail.push([x * .70 * rough, -.20, -.62 - h * .33]);
  }
  for (let i = 0; i < stages; i++) {
    quad(lip[i], lip[i + 1], rim[i + 1], rim[i], soil[i % soil.length]);
    quad(rim[i], rim[i + 1], tail[i + 1], tail[i], sod[i % sod.length]);
    quad(throat[i], throat[i + 1], lip[i + 1], lip[i], tunnel[(i + 2) % tunnel.length]);
    tri(throat[i], throat[i + 1], [0, -.10, -.40], dark);
  }
  // Continuous dark floor reaches the recessed end wall, and a low worn
  // earth apron leads out instead of reading as a detached polygon.
  const rearL: V = [-.29, .019, -.40], rearR: V = [.29, .019, -.40],
    nearL: V = [-.31, .024, .12], nearR: V = [.31, .024, .12],
    midL: V = [-.24, .023, .35], midR: V = [.26, .023, .39],
    endL: V = [-.13, .019, .65], endR: V = [.12, .019, .71];
  quad(rearL, nearL, nearR, rearR, dark);
  quad(nearL, midL, midR, nearR, soil[2]);
  quad(midL, endL, endR, midR, soil[0]);
  tri(nearL, [-.37, .019, .33], midL, soil[1]);
  tri(nearR, midR, [.35, .019, .43], soil[3]);
  return { positions: Float32Array.from(positions), colors: Uint8Array.from(colors),
    indices: Uint32Array.from({ length: positions.length / 3 }, (_, i) => i), triangles: colors.length / 3 };
}
