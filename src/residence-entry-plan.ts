import {RESIDENCE_OUTER_THICKNESS_M} from "./residence-dimensions.ts";
import type { ResidenceInteriorSource } from "./residence-interior-source.ts";

/** First room only. All dimensions are metres relative to the exterior threshold:
 * x across the opening, z positive into the house; floor height is resolved by ingress. */
export interface ResidenceEntryPlan {
  readonly portalKey: string;
  readonly opening: { readonly widthM: number; readonly heightM: number };
  readonly floor: { readonly halfWidthM: number; readonly depthM: number; readonly lateral?:readonly [number,number]; readonly material: "flagstone" | "plank" };
  readonly wallFinish: "limewash" | "timber";
  readonly wallRuns: readonly WallRun[];
}

type WallRun = readonly [fromX: number, fromZ: number, toX: number, toZ: number];
const MIN_CLEAR_OPENING_M = .75;
const MAX_ENTRY_DEPTH_M = 9;

function seedBits(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; ++i) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** No mesh, renderer, occupancy or authorization is changed by preparing this plan. */
export function buildResidenceEntryPlan(campaignSeed: string, source: ResidenceInteriorSource): ResidenceEntryPlan | undefined {
  const { interiorId, recipeVersion, halfWidthM, halfDepthM, openingWidthM, openingHeightM } = source;
  if (!campaignSeed || !interiorId || recipeVersion !== "residence-entry-1" ||
      ![halfWidthM, halfDepthM, openingWidthM, openingHeightM].every(Number.isFinite) ||
      openingWidthM < MIN_CLEAR_OPENING_M || openingHeightM < 1.9) return;
  const thickness=source.chateauInteriorPilot?.42:source.keepInteriorPilot?.45:RESIDENCE_OUTER_THICKNESS_M;
  const halfWidth = halfWidthM - thickness;
  const depth = (source.keepInteriorPilot||source.chateauInteriorPilot||source.farmsteadInteriorPilot||source.watchhouseInteriorPilot||source.forgeInteriorPilot||source.butcherInteriorPilot||source.innInteriorPilot)?2*halfDepthM-thickness:Math.min(MAX_ENTRY_DEPTH_M, 2 * halfDepthM - thickness);
  const lateral=(source.farmsteadInteriorPilot||source.watchhouseInteriorPilot||source.forgeInteriorPilot||source.butcherInteriorPilot||source.innInteriorPilot)&&Number.isFinite(source.entranceAcrossM)?[-halfWidth-source.entranceAcrossM!,halfWidth-source.entranceAcrossM!] as const:undefined;
  if((source.watchhouseInteriorPilot||source.forgeInteriorPilot||source.butcherInteriorPilot)&&(!lateral||Math.abs(source.entranceAcrossM!)>.9))return;
  if(source.innInteriorPilot&&(!lateral||Math.abs(source.entranceAcrossM!)>.65))return;
  if(source.farmsteadInteriorPilot&&(!lateral||Math.abs(source.entranceAcrossM!)>2.1||halfWidth-Math.abs(source.entranceAcrossM!)<6))return;
  const [left,right]=lateral??[-halfWidth,halfWidth];
  const opening = openingWidthM / 2;
  if (halfWidth - opening < .15 || depth < 1.6) return;
  const key = JSON.stringify([campaignSeed, interiorId, recipeVersion]), variety = seedBits(key);
  return {
    portalKey: key,
    opening: { widthM: openingWidthM, heightM: openingHeightM },
    floor: { halfWidthM: halfWidth, depthM: depth, ...(lateral?{lateral}:{}),material: (source.keepInteriorPilot||source.chateauInteriorPilot||source.farmsteadInteriorPilot||source.watchhouseInteriorPilot||source.forgeInteriorPilot||source.butcherInteriorPilot||source.innInteriorPilot)?"flagstone":variety % 2 ? "plank" : "flagstone" },
    wallFinish: source.farmsteadInteriorPilot?"timber":(source.forgeInteriorPilot||source.butcherInteriorPilot||source.innInteriorPilot)?"limewash":(variety >>> 6) & 1 ? "timber" : "limewash",
    wallRuns: [
      [left, 0, -opening, 0],
      [opening, 0, right, 0],
      [right, 0, right, depth],
      [right, depth, left, depth],
      [left, depth, left, 0],
    ],
  };
}
