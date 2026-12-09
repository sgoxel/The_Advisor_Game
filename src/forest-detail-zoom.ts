import { selectTiles, type View } from "./world-core.ts";

/** Approximate only the presentation interval in which ordinary 64-unit tiles
 * are selected (or the bounded middle tier when specified). We leave an inset near either handoff so color is already
 * matched when active geometry changes. No tile ownership is modified. */
export function forestDetailZoomBand(view: View, limit: number, tileSize = 64): readonly [number, number] {
  const transition = (size: number) => {
    const h = size * view.pixels / (2 * 190);
    let a = h / 14, b = h * 1.1;
    for (let i = 0; i < 8; i++) {
      const m = (a + b) / 2;
      const sizeHere = selectTiles({ ...view, halfHeight: m }, 190, limit)[0]?.size ?? size;
      if (sizeHere < size) a = m;
      else b = m;
    }
    return (a + b) / 2;
  };
  const low = transition(tileSize), high = transition(2 * tileSize);
  return high > low ? [low + (high-low)*.14, high-(high-low)*.14] : [low,low];
}

export function forestCoarseWeight(height: number, band: readonly [number, number]): number {
  const t = Math.max(0,Math.min(1,(height-band[0])/Math.max(1e-6,band[1]-band[0])));
  return t*t*(3-2*t);
}
