import {wolfOwnerElection} from "./wolf-owner-election.ts";
import {planWolfResidency} from "./world-wolf-residency.ts";

/** A deterministic world address may earn a legal corridor *candidate*.
 * The visible scene, arrival order, Fantasy tick, prey and cache are not inputs.
 * Habitat cannot elect a different address when the first election is empty. */
export function planElectedWolfResidency(cellX:number,cellZ:number){
  const election=wolfOwnerElection(cellX,cellZ);
  if(!election)return {status:"invalid-address" as const};
  if(!election.selected)return {status:"not-elected" as const,election};
  const plan=planWolfResidency(election.cell.x,election.cell.z);
  if(!plan)return {status:"unlawful-or-unsupported" as const,election};
  return {status:"candidate" as const,election,plan};
}
