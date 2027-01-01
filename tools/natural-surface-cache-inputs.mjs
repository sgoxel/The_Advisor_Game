/** #1461: build-time revision for the single native 1024-unit terrain family.
 * Hash the actual immutable surface/color recipes, NOT the whole game or build
 * SHA. Room/actor/UI-only changes therefore keep existing terrain records.
 * Adding a new native terrain dependency requires extending this audited list.
 * Generated road/transport inputs are included because canonical composed
 * surface samples use them even when direct per-tile road scans are disabled.
 */
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {join} from "node:path";
export const NATURAL_SURFACE_INPUTS=Object.freeze([
 "src/config.ts","src/natural-surface-mesh.ts","src/natural-surface-foundation.ts",
 "src/world-core.ts","src/world.ts","src/geometry-core.ts","src/geometry.ts",
 "src/final-surface.ts","src/macro-geography.ts","src/climate.ts","src/hydrology.ts",
 "src/hydrology-junctions.ts","src/wilderness-terrain.ts","src/forest-texture.ts",
 "src/planet.ts","src/physical-scale.ts","src/geography.ts","src/sites.ts",
 "src/transport-network.ts","src/macro-road-network.ts","src/road-network-cache.ts",
 "src/road-spatial-index.ts","src/road-dimensions.ts","src/political-settlement-access.ts",
 "src/intercity-approach.ts","src/continuity-corridor.ts","src/continuity.ts",
 "src/continuity-runtime.ts","src/travel.ts","src/clock.ts","src/campaign.ts",
 "src/compare-text.ts","src/foundation-cache.ts","src/swamp-biome.ts",
 "src/forest-biome-release.ts","src/generated/road-network.json",
 "src/generated/transport-extensions.json","tools/natural-surface-cache-inputs.mjs",
].sort());
export function naturalSurfaceCacheInputHash(root=process.cwd(),read=file=>readFileSync(join(root,file),"utf8")){
 const hash=createHash("sha256");
 for(const file of NATURAL_SURFACE_INPUTS){
  // Windows and Linux checkouts of identical source share the same revision.
  const value=String(read(file)).replace(/\r\n/g,"\n");
  hash.update(file+"\0"+value.length+"\0"+value+"\0");
 }
 return hash.digest("hex");
}
