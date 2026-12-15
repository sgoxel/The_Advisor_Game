import {coverageKey,nextStreamingJob,type TileJob} from "./streaming-coverage.ts";
import {wrapSourceX} from "./planet.ts";
import type {Tile} from "./world.ts";

/** Desktop perspective keeps the terrain-only background even once its close
 * tiles are warm. This is client scheduling only; the shared worker jobs and
 * their native geometry/receipts remain unchanged. */
export function nextForegroundTerrainJob(root:Tile,wanted:Tile[],coverage:Tile[],
  cached:Pick<ReadonlySet<string>,"has">, retainCoverage=false):TileJob|undefined {
  if(retainCoverage&&cached.has(root.key)){
    const coarse=coverage.find(tile=>!cached.has(coverageKey(tile)));
    if(coarse)return {tile:coarse,kind:"coverage"};
  }
  return nextStreamingJob(root,wanted,coverage,cached);
}

/** The planet-scale root is an orthographic fallback drawn without depth
 * testing. The perspective entry gate already owns bounded local footing;
 * showing this approximation while adjacent detail warms can paint over sky. */
export function emergencyTerrainRootVisible(fineComplete:boolean,desktopInspection:boolean):boolean {
  return !fineComplete&&!desktopInspection;
}

/** Reserve distinct native scenery tiles outside the close FPS ring. Use the
 * same canonical hierarchy as terrain; split an overlapping ancestor instead
 * of drawing its buildings over the close tile. No extra collision tiles. */
export function inspectionSceneryFringe(coverage: readonly Tile[], near: readonly Tile[],
  limit: number, childAt: (level: number, x: number, z: number) => Tile,
  focus?: Readonly<{x:number;z:number}>): Tile[] {
  const ancestor = (a: Tile, b: Tile) => {
    if (a.level > b.level) return false;
    const factor = 2 ** (b.level - a.level);
    return Math.floor(b.x / factor) === a.x && Math.floor(b.z / factor) === a.z;
  };
  const fringe: Tile[] = [];
  function visit(tile: Tile, blockers: readonly Tile[]) {
    if (blockers.some(b => ancestor(b, tile))) return;
    const inside = blockers.filter(b => ancestor(tile, b));
    // Normal detail rendering does not emit settlement buildings above this size.
    if (!inside.length && tile.size <= 512) { fringe.push(tile); return; }
    if (tile.size <= 2) return;
    // Unusually coarse high-latitude coverage must not expand into an
    // unbounded scenery request. The ordinary terrain remains unaffected.
    if (tile.size > 2048) return;
    for (let z = 0; z < 2; z++) for (let x = 0; x < 2; x++)
      visit(childAt(tile.level + 1, tile.x * 2 + x, tile.z * 2 + z), inside);
  }
  for (const tile of coverage) visit(tile, near);
  // Coarse, disjoint outer regions first so tiny gaps in the near ring cannot
  // consume the entire budget before a farther town receives its first mesh.
  const selected = fringe.sort((a, b) => b.size - a.size).slice(0, Math.max(0, limit));
  if (!focus) return selected;
  const distance = (tile: Tile) => Math.hypot(
    Math.max(0, Math.abs(wrapSourceX(tile.minX + tile.size / 2 - focus.x)) - tile.size / 2),
    Math.max(0, Math.abs(tile.minZ + tile.size / 2 - focus.z) - tile.size / 2),
  );
  return selected.sort((a, b) => distance(a) - distance(b));
}


/** A distant crown and its fine source must not be submitted in the same
 * frame. Do not interfere with the existing terrain/near vegetation fade;
 * the deferred outer batch is enabled as soon as the fine owner retires. */
export function fpsDistantCanopyOwnsFrame(outer: Tile, active: boolean, outgoingFineTrees: readonly Tile[]): boolean {
  if (!active) return false;
  return !outgoingFineTrees.some(fine => {
    const reach = (outer.size + fine.size) / 2;
    return Math.abs(wrapSourceX(outer.minX + outer.size / 2 - fine.minX - fine.size / 2)) < reach &&
      Math.abs(outer.minZ + outer.size / 2 - fine.minZ - fine.size / 2) < reach;
  });
}
