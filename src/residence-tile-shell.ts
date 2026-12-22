import { LocalRenderFrame } from "./render-frame.ts";
import { buildResidenceEntryFloor } from "./residence-entry-floor.ts";
import { buildResidenceEntryPlan } from "./residence-entry-plan.ts";
import { placeResidenceEntry } from "./residence-entry-placement.ts";
import type { ResidenceInteriorSource } from "./residence-interior-source.ts";
import { planResidenceShell } from "./residence-shell.ts";
import { buildResidenceShellMesh } from "./residence-shell-mesh.ts";
import { planMillwellLivedIn } from "./residence-lived-in-plan.ts";
import { planMillwellPhysicsProps } from "./prop-physics-pilot.ts";
import type { Tile } from "./world.ts";

/** Renderer packet is relative to the owning exterior tile, not the moving
 * camera frame. Its caller must prove the live tile, seam and entry authority. */
export function buildResidenceTileShell(
  tile:Tile, campaignSeed:string, source:ResidenceInteriorSource,
  seam:Readonly<{outsideY:number;insideY:number}>,
  options:Readonly<{groundFloorRenderLiftM?:number;preparePhysicsProps?:boolean}>={},
) {
  if(![tile.minX,tile.minZ,tile.size].every(Number.isFinite)||tile.size<=0||tile.size>8)return;
  const plan=buildResidenceEntryPlan(campaignSeed,source);
  if(!plan)return;
  const frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2);
  const project=({x,y,z}:{x:number;y:number;z:number})=>frame.sourceToRender(x,z,y);
  const floor=buildResidenceEntryFloor(campaignSeed,source,seam,project);
  if(!floor)return;
  const placement=placeResidenceEntry(campaignSeed,source,plan,floor.floorY);
  if(!placement)return;
  const shell=planResidenceShell(plan,source.authoredStoreys??1,source.authoredWallHeightM??2.8,{homeId:source.interiorId,roomCount:source.authoredRoomCount});
  if(!shell)return;
  const livedIn=planMillwellLivedIn(campaignSeed,source,plan,shell.roomPlan);
  const mesh=buildResidenceShellMesh(shell,(x,z,y)=>project(placement.toWorld(x,z,y)),options.groundFloorRenderLiftM,source.hasWindowOpenings===true,livedIn);
  if(!mesh)return;
  // Descriptor-only. Exact tile and seam stay the authority; rendering and
  // collision are not swapped here, and no module/asset is requested.
  const physicsProps=options.preparePhysicsProps?planMillwellPhysicsProps(campaignSeed,source.interiorId,livedIn):undefined;
  return {portalKey:plan.portalKey,tileKey:tile.key,shell,mesh,placement,floor,physicsProps,livedIn};
}
