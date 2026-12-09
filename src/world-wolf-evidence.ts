import {WORLD_FOUNDATION_VERSION,WORLD_SEED} from "./config.ts";
import {planElectedWolfResidency} from "./world-wolf-owner.ts";
import {createNativeEvidenceCache,type NativeEvidenceRevision} from "./wolf-native-evidence-cache.ts";

type RecipeRevision=Pick<NativeEvidenceRevision,"meshRecipe"|"assetRevision"|"worldEpoch">;
const revision=(r:RecipeRevision):NativeEvidenceRevision=>({...r,seed:WORLD_SEED,foundation:WORLD_FOUNDATION_VERSION});
/** Game-facing narrow adapter. Only elected world records can request tile
 * generation. Cache generation is independent of playback pose, camera or view. */
export function createWolfWorldEvidence(initial:RecipeRevision){
  const cache=createNativeEvidenceCache(revision(initial));
  return {
    request(cellX:number,cellZ:number){
      const owner=planElectedWolfResidency(cellX,cellZ);
      return owner.status==="candidate"?cache.request(owner.plan.required):{state:owner.status};
    },
    leaseNext:cache.leaseNext,acknowledge:cache.acknowledge,
    expiredLease:cache.expiredLease,retire:cache.retire,read:cache.read,
    replaceRevision:(next:RecipeRevision)=>cache.replaceRevision(revision(next)),
    stats:cache.stats,
  };
}
