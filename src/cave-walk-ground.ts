import type {InspectionGround} from "./inspection-locomotion.ts";
import type {buildCaveContact} from "./cave-shell-contact.ts";

export type CaveWalkOwnership =
  | Readonly<{side:"surface"}>
  | Readonly<{side:"underground";interiorId:string}>;

type CaveSupport = Pick<NonNullable<ReturnType<typeof buildCaveContact>>, "ground">;

/** Inside ownership comes from an accepted sweep through the exact open
 * portal. Never infer it from x/z, visible cave meshes, or terrain height.
 * Missing underground support refuses movement; it cannot select the hill
 * above. Exterior support and unrelated doors keep their original behavior. */
export function caveWalkGround(
  ownership:CaveWalkOwnership, x:number, z:number, reachYM:number|undefined,
  outside:()=>InspectionGround|undefined, cave:CaveSupport|undefined,
):InspectionGround|undefined {
  if(ownership.side==="surface")return outside();
  if(reachYM===undefined||!ownership.interiorId)return;
  return cave?.ground(x,z,ownership.interiorId,reachYM);
}
