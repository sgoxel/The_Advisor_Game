import {INSPECTION_BODY,type InspectionGround,type InspectionPoint} from "./inspection-locomotion.ts";
import {rectangularInteriorDistanceSquaredM} from "./interior-prewarm.ts";

/** Immutable evidence from the exact close-detail facade emitter. This is
 * not an installed approach or a grant; the current renderer upload and
 * native support must be checked before producing a CaveMouthFootprint. */
export interface CaveMouthReceipt {
  readonly interiorId: string;
  readonly tileKey: string;
  readonly sourceX: number;
  readonly sourceZ: number;
  readonly yawRad: number;
  readonly thresholdHeightM: number;
  readonly widthM: number;
  readonly heightM: number;
  readonly dungeonArchetype?:import("./sunken-stair-approach.ts").DungeonArchetype;
  readonly closedStructureRange: readonly [start:number,end:number];
}

export interface CaveMouthFootprint {
  readonly kind: "installed-surface-mouth";
  readonly interiorId: string;
  readonly outsideSurfaceKey: string;
  /** Metres in the emitted mouth frame; surface approach is negative inward. */
  readonly widthM: number;
  readonly approachDepthM: number;
  readonly thresholdHeightM: number;
}

export interface CaveMouthApproachSample {
  readonly acrossM: number;
  readonly inwardM: number;
  readonly feetHeightM: number;
  readonly grounded: boolean;
  readonly surfaceKey: string;
}

export const CAVE_ENTRY_VERSION = "cave-mouth-v1";

/** Preparation only, never traversal authority. The producer must provide
 * the exact mouth and certified dry exterior support key from the active tile;
 * wilderness labels, cliff radius and generic discovery records cannot supply it.
 * Relative to that exterior frame, exclude roof/tunnel floor and rear approaches. */
export function caveSurfaceApproach(
  mouth: CaveMouthFootprint, camera: CaveMouthApproachSample,
): {interiorId:string; recipeVersion:string; distanceSquaredM:number; mayPrepare:boolean} | undefined {
  if(mouth.kind!=="installed-surface-mouth"||!mouth.interiorId||!mouth.outsideSurfaceKey||
     !camera.grounded||camera.surfaceKey!==mouth.outsideSurfaceKey||
     ![mouth.widthM,mouth.approachDepthM,mouth.thresholdHeightM,camera.acrossM,
       camera.inwardM,camera.feetHeightM].every(Number.isFinite)||
     mouth.widthM<=0||mouth.approachDepthM<=0||camera.inwardM>0||
     Math.abs(camera.feetHeightM-mouth.thresholdHeightM)>1.25)return;
  const d=mouth.approachDepthM*.5;
  return {interiorId:mouth.interiorId,recipeVersion:CAVE_ENTRY_VERSION,mayPrepare:true,
    distanceSquaredM:rectangularInteriorDistanceSquaredM(camera.acrossM,camera.inwardM+d,
      [mouth.widthM*.5,d],"surface-entrance")};
}

/** Existing mouth admission uses a close exterior height witness. The
 * relocated Kerran Grey Vault has an independently witnessed continuous
 * graded landing, not a flat lip: its actual -0.55 m support is 13.8 cm
 * below the threshold. For that exact owner alone admit the measured
 * legal grade only when native dry support continues to the threshold.
 * This is preparation/reach evidence, never entry or collision authority. */
export function caveDryLipReady(receipt:CaveMouthReceipt,
  project:(acrossM:number,inwardM:number,relativeY:number)=>InspectionPoint,
  nativeSupport:(x:number,z:number)=>InspectionGround|undefined):boolean {
  const p=project(0,-.55,0),outside=nativeSupport(p.x,p.z);
  if(!outside?.walkable||!Number.isFinite(outside.heightM))return false;
  const delta=Math.abs(outside.heightM-p.y);
  if(delta<=.12)return true;
  if(receipt.interiorId!=="ADVISOR-0126-KERRAN/WILDERNESS/895/55/2"||receipt.dungeonArchetype!=="forgotten-vault"||
     receipt.tileKey!=="ADVISOR-0126-KERRAN/PLANET/v5/F1/L21/2092687/522748/PATCH"||
     Math.abs(receipt.yawRad-.08726646259971638)>1e-10||delta>INSPECTION_BODY.maxStepM)return false;
  const maxSlope=Math.tan(INSPECTION_BODY.maxSlopeDeg*Math.PI/180);
  const legal=(g:InspectionGround|undefined):g is InspectionGround=>Boolean(g?.walkable&&Number.isFinite(g.heightM)&&
     Number.isFinite(g.slope)&&g.slope>=0&&g.slope<=maxSlope&&
     Math.abs(g.heightM-receipt.thresholdHeightM)<=INSPECTION_BODY.maxStepM);
  if(!legal(outside))return false;
  let previous=outside;
  for(const inwardM of [-.40,-.25,-.10,-.025]){
    const q=project(0,inwardM,0),g=nativeSupport(q.x,q.z);
    if(!legal(g)||Math.abs(g.heightM-previous.heightM)>INSPECTION_BODY.maxStepM)return false;
    previous=g;
  }
  return Math.abs(previous.heightM-receipt.thresholdHeightM)<=.06;
}
