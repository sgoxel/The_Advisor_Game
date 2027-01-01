import {roads,type Road} from "./geography.ts";
import {siteAccessRoads} from "./sites.ts";
import {roadFragmentsInBounds} from "./continuity-corridor.ts";
import {createRendererRoadFragmentLookup} from "./renderer-road-fragment-lookup.ts";

/** sites.ts imports the transport network, which installs its completed road
 * graph once at module initialization (including the sole geography splice).
 * Capture the final, immutable SEED source records only after both imports
 * finish. Existing road/centerline records are immutable by their source
 * contract; preserve their identity and all bridge metadata.
 *
 * Both full-registry consumers now share this exact single snapshot per worker
 * realm. A different seed/foundation gets a fresh realm, not mutated records.
 * Natural-surface meshing already has its own local subset and is untouched.
 */
export const rendererRoadRegistry:readonly Road[]=Object.freeze([...roads,...siteAccessRoads]);
const cache=createRendererRoadFragmentLookup<Road>();
export const rendererRoadFragmentLookupStats=cache.stats;

// The normal runtime always uses the index. This explicit scoped test seam is
// installed only by the opt-in native parity harness; no global toggle controls
// the production path. Never leave the test mode installed across a failure.
type ReplayMode="legacy"|"forced-fallback";
let replayMode:ReplayMode|undefined;
let forcedFallbacks=0;
export function installRendererRoadReplayModeForTest(mode:ReplayMode){
 if(replayMode)throw Error("Nested renderer road parity mode");
 replayMode=mode;
 return ()=>{if(replayMode!==mode)throw Error("Renderer road parity restore mismatch");replayMode=undefined;};
}
export function rendererRoadReplayStatsForTest(){return {forcedFallbacks};}
export function* rendererRoadFragmentsInBounds(minX:number,minZ:number,size:number){
 if(replayMode!=="legacy"&&replayMode!=="forced-fallback"){
  const fragments=cache.lookup(rendererRoadRegistry,minX,minZ,size);
  if(fragments!==null){yield* fragments;return;}
 }
 if(replayMode==="forced-fallback")forcedFallbacks++;
 yield* roadFragmentsInBounds(rendererRoadRegistry,minX,minZ,size);
}
