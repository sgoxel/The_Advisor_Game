import { buildResidenceEntryPlan } from "./residence-entry-plan.ts";
import { placeResidenceEntry, type ResidenceEntryWorldPoint } from "./residence-entry-placement.ts";
import type { ResidenceInteriorSource } from "./residence-interior-source.ts";

type FloorPoint = Readonly<{ x:number; y:number; z:number }>;
const MAX_LEVEL_SEAM_DELTA_M = .012; // Same tolerance as the native shared-ground seam.
const MAX_FLOOR_WIDTH_M = 64; // A bounded first-room packet; do not expand oversized shells.

/** Builds only the finished first-room surface, not a wall, door, access verdict,
 * or installed collider. Samples must come from both sides of the same native
 * threshold, under the exterior/interior centre lane. */
export function buildResidenceEntryFloor(
  campaignSeed:string,
  source:ResidenceInteriorSource,
  seam:Readonly<{outsideY:number;insideY:number}>,
  project:(point:ResidenceEntryWorldPoint)=>FloorPoint,
) {
  const {outsideY,insideY}=seam;
  if(!Number.isFinite(outsideY)||!Number.isFinite(insideY)||
     Math.abs(outsideY-insideY)>MAX_LEVEL_SEAM_DELTA_M) return;
  const plan=buildResidenceEntryPlan(campaignSeed,source);
  if(!plan || plan.floor.halfWidthM*2>MAX_FLOOR_WIDTH_M) return;
  const placement=placeResidenceEntry(campaignSeed,source,plan,insideY);
  if(!placement) return;
  const {halfWidthM:h,depthM:d,material}=plan.floor,[l,r]=plan.floor.lateral??[-h,h];
  const vertices=[[l,0],[r,0],[r,d],[l,d]].map(([x,z])=>project(placement.toWorld(x,z)));
  if(!vertices.every(v=>[v.x,v.y,v.z].every(x=>Number.isFinite(x)&&Number.isFinite(Math.fround(x)))))return;
  const positions=Float32Array.from(vertices.flatMap(v=>[v.x,v.y,v.z]));
  const cross=(a:number,b:number,c:number)=>{
    const ax=positions[b*3]-positions[a*3],az=positions[b*3+2]-positions[a*3+2];
    const bx=positions[c*3]-positions[a*3],bz=positions[c*3+2]-positions[a*3+2];
    return ax*bz-az*bx;
  };
  const orient=cross(0,1,2), opposite=cross(0,2,3);
  if (!orient||!opposite||Math.sign(orient)!==Math.sign(opposite))return;
  // +Y triangle normal, regardless of which orientation the projection uses.
  const indices=Uint32Array.from(orient<0?[0,1,2,0,2,3]:[0,2,1,0,3,2]);
  return {portalKey:plan.portalKey,material,floorY:insideY,positions,indices,topVertexCount:4 as const};
}
