/** Diagnostic-only warm-dry crown: tree-local axes, not camera-facing billboards. */
export const FOLIAGE_ALPHA_CUTOFF = .5;
export const FOLIAGE_MASK_SIZE = 128;
const atlasWidth = FOLIAGE_MASK_SIZE * 2;
const size = FOLIAGE_MASK_SIZE;
export const FOLIAGE_SOLID_UV = [(atlasWidth - 1.5) / atlasWidth, .5] as const;
export const FOLIAGE_CARD_ANGLES = [0, Math.PI / 4, Math.PI / 2, Math.PI * 3 / 4] as const;
export const FOLIAGE_PILOT_MAX_TILE = 2;

/** Inner half of this single shared texture is the cutout; the other half is
 * opaque for the unchanged trunks, other tree types and rocks in the same draw. */
export function foliageCardUV(s: number, t: number): [number, number] {
  return [(1.5 + s * (size - 3)) / atlasWidth, (1.5 + t * (size - 3)) / size];
}

const lobes = [
  [.50,.83,.18,.15], [.32,.71,.18,.16], [.67,.72,.18,.16],
  [.19,.53,.17,.17], [.48,.56,.23,.23], [.80,.57,.17,.19],
  [.33,.33,.20,.16], [.65,.34,.22,.18], [.50,.22,.17,.13],
] as const;

const hash = (i: number) => {
  let n = Math.imul(i ^ 0x41ce812d, 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return ((n ^ (n >>> 16)) >>> 0) / 2 ** 32;
};

/** A single fixed leaf stencil (not a world generation or randomness source).
 * Fine overlapping leaflets and several larger breaks survive shadow rasterization.
 * Alpha outside the canopy is zero. The copied row order is UV-bottom first. */
export function makeFoliageMask(): Uint8Array {
  const rgba = new Uint8Array(atlasWidth * size * 4).fill(255);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) rgba[(y * atlasWidth + x)*4 + 3] = 0;
  for (const [lobe, [x, y, rx, ry]] of lobes.entries()) {
    for (let leaf = 0; leaf < 34; leaf++) {
      const id = lobe * 1009 + leaf * 11;
      const angle = hash(id) * 2 * Math.PI, r = Math.sqrt(hash(id + 1));
      const cx = x + rx * r * Math.cos(angle), cy = y + ry * r * Math.sin(angle);
      const width = .019 + .024 * hash(id + 2), height = .013 + .019 * hash(id + 3);
      const theta = (hash(id + 4) - .5) * Math.PI, c = Math.cos(theta), s = Math.sin(theta);
      for (let j = Math.max(2, Math.floor((cy - width) * size)); j <= Math.min(size-3,Math.ceil((cy + width) * size)); j++)
        for (let i = Math.max(2, Math.floor((cx - width) * size)); i <= Math.min(size-3,Math.ceil((cx + width) * size)); i++) {
          const dx = (i + .5) / size - cx, dy = (j + .5) / size - cy;
          const x = (c * dx + s * dy) / width, y = (c * dy - s * dx) / height;
          // Soft alpha across one texel only; real lit/shadow transparent tests both use .5.
          const a = Math.round(255 * Math.max(0, Math.min(1, (1.10 - x*x - y*y) / .20)));
          const k = (j * atlasWidth + i)*4 + 3;
          rgba[k] = Math.max(rgba[k], a);
        }
    }
  }
  return rgba;
}
export const FOLIAGE_ATLAS_WIDTH = atlasWidth;

/** Exact normalized linear texture sample for deterministic geometry diagnostics. */
export function foliageMaskAlpha(mask: Uint8Array, u: number, v: number): number {
  const x=u*atlasWidth-.5, y=v*size-.5, i=Math.floor(x), j=Math.floor(y), fx=x-i, fy=y-j;
  const at=(x:number,y:number)=>mask[(Math.max(0,Math.min(size-1,y))*atlasWidth+Math.max(0,Math.min(atlasWidth-1,x)))*4+3]/255;
  return (at(i,j)*(1-fx)+at(i+1,j)*fx)*(1-fy)+(at(i,j+1)*(1-fx)+at(i+1,j+1)*fx)*fy;
}

/** One exact canonical existing tree for a reversible, measurable pilot. */
export function foliagePilotTree(value: string | null, seed: string): string | undefined {
  const prefix = `${seed}/FOREST/TREE/`;
  return value?.startsWith(prefix) && /^-?[0-9]{1,8}\/[0-9]{1,8}$/.test(value.slice(prefix.length)) ? value : undefined;
}
