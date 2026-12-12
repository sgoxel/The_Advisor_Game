import { makeCrowStaticAirCheck, type CrowStaticAirspace } from "./crow-clearance.ts";
import { forestPerchLimb } from "./forest-perch-limb.ts";
import { positionToEnu, type CanonicalPosition, type Enu } from "./planet.ts";
import { resolveWoodlandCrow, type CrowEdge } from "./woodland-crow.ts";
import type { CrowWoodland } from "./world-crow-woodland.ts";

export type CertifiedCrowAirspace = Readonly<{
  edgeCode: string;
  origin: Readonly<CanonicalPosition>;
  /** Edge-relative ENU. No result should be asserted for missing terrain,
   * neighbour overhang, props or temporary/unloaded layers. */
  staticAirspace: CrowStaticAirspace;
  /** The contacts whose exact timber tops were present in the snapshot.
   * A branch ID is not inferred from a crown or a visual-only impostor. */
  emittedBranchCodes: ReadonlySet<string>;
}>;

function overlapsCoverage(point: Enu, airspace: CrowStaticAirspace) {
  const {min,max}=airspace.coverage;
  return point.east>=min.east && point.east<=max.east && point.north>=min.north &&
    point.north<=max.north && point.up>=min.up && point.up<=max.up;
}

/** Join world-owned tree contacts to an explicitly complete obstacle snapshot.
 * This adapter does not schedule tile loads, seal coverage or spawn a bird. */
export function resolveCertifiedWoodlandCrow(woodland: CrowWoodland, evidence: CertifiedCrowAirspace | null,
  seed: string, generation: string) {
  const {origin}=woodland.edge;
  if (!evidence || evidence.edgeCode!==woodland.edge.code || evidence.origin.lon!==origin.lon ||
    evidence.origin.lat!==origin.lat || evidence.origin.elevation!==origin.elevation) return null;
  const perches=woodland.trees.flatMap(tree=>{
    const limb=forestPerchLimb(tree);
    return limb && evidence.emittedBranchCodes.has(limb.support.branchCode) &&
      overlapsCoverage(positionToEnu(limb.support.contact,woodland.edge.origin),evidence.staticAirspace)
      ? [limb.support] : [];
  });
  const contacts=new Set(perches);
  const check=makeCrowStaticAirCheck(evidence.staticAirspace);
  return resolveWoodlandCrow(woodland.edge,perches,seed,generation,{
    isWoodlandEdge: (edge: CrowEdge)=>edge===woodland.edge,
    isBranchContact: perch=>contacts.has(perch),
    isAirSegmentClear: (_,from,to,radius,departure,arrival)=>check(from,to,radius,
      departure ? {branchCode:departure.branchCode,endpoint:"from"} :
      arrival ? {branchCode:arrival.branchCode,endpoint:"to"} : undefined),
  });
}
