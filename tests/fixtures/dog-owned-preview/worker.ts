import {renderTileJob} from "../../../src/tile-render-worker.ts";

self.onmessage = ({data}: MessageEvent<Parameters<typeof renderTileJob>[0]>) => {
  void renderTileJob(data,performance.now());
};
