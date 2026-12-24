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
