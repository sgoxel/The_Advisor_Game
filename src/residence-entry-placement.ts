import type { ResidenceEntryPlan } from "./residence-entry-plan.ts";
import type { ResidenceInteriorSource } from "./residence-interior-source.ts";
import { wrapSourceX } from "./planet.ts";

export interface ResidenceEntryWorldPoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** CPU placement only. The world owns support height, eligibility and collision.
 * Do not infer an open entrance from the presence of a prepared placement. */
export function placeResidenceEntry(
  campaignSeed: string,
  source: ResidenceInteriorSource,
  room: ResidenceEntryPlan,
  supportedFloorY: number,
) {
  if (!campaignSeed || !source.interiorId ||
      room.portalKey !== JSON.stringify([campaignSeed, source.interiorId, source.recipeVersion]) ||
      room.opening.widthM !== source.openingWidthM || room.opening.heightM !== source.openingHeightM ||
      ![source.entranceX, source.entranceZ, source.centreY, source.sinYaw, source.cosYaw,
        source.unitsPerMetreX, source.unitsPerMetreZ, supportedFloorY].every(Number.isFinite) ||
      source.unitsPerMetreX <= 0 || source.unitsPerMetreZ <= 0 ||
      Math.abs(Math.hypot(source.sinYaw, source.cosYaw) - 1) > 1e-8) return undefined;

  const { entranceX, entranceZ, sinYaw: s, cosYaw: c, unitsPerMetreX: ux, unitsPerMetreZ: uz } = source;
  const toWorld = (acrossM: number, inwardM: number, aboveFloorM = 0): ResidenceEntryWorldPoint => ({
    x: wrapSourceX(entranceX + (acrossM * c - inwardM * s) * ux),
    y: supportedFloorY + aboveFloorM,
    z: entranceZ + (-acrossM * s - inwardM * c) * uz,
  });
  const fromWorld = (point: ResidenceEntryWorldPoint) => {
    const east = wrapSourceX(point.x - entranceX) / ux, south = (point.z - entranceZ) / uz;
    return {
      acrossM: east * c - south * s,
      inwardM: -east * s - south * c,
      aboveFloorM: point.y - supportedFloorY,
    };
  };
  // Mirror the authored recessed visual leaf in geometry.ts. Its footing is
  // tied to the exterior model, not the independently resolved interior floor.
  // This descriptor is never itself an interaction or a registered collider.
  const closedLeaf = {
    centerBottom: toWorld(0, .34, source.centreY - supportedFloorY - .075),
    widthM: source.openingWidthM + .04,
    heightM: source.openingHeightM + .095,
    thicknessM: .07,
  } as const;
  return { portalKey: room.portalKey, toWorld, fromWorld, closedLeaf };
}
