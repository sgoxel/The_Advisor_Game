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

/** The planet-scale root is an orthographic fallback drawn without depth
 * testing. The perspective entry gate already owns bounded local footing;
 * showing this approximation while adjacent detail warms can paint over sky. */
export function emergencyTerrainRootVisible(fineComplete:boolean,desktopInspection:boolean):boolean {
  return !fineComplete&&!desktopInspection;
}
