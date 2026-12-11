import {coverageKey,nextStreamingJob,type TileJob} from "./streaming-coverage.ts";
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
