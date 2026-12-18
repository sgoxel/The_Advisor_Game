import { INTERIOR_PREWARM_RADIUS_M, rectangularInteriorDistanceSquaredM, type InteriorPrewarmSource } from "./interior-prewarm.ts";
import { sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { wrapSourceX } from "./planet.ts";

type ResidenceFeature = Readonly<{
  kind: string;
  code: string;
  x: number;
  y: number;
  z: number;
  widthM?: number;
  depthM?: number;
  yawRad?: number;
  entranceX?: number;
  entranceZ?: number;
  house?: { wallHeightM: number };
  fpsSupplement?: boolean;
}>;

export interface ResidenceInteriorSource {
  readonly interiorId: string;
  readonly recipeVersion: "residence-entry-1";
  readonly centreX: number;
  readonly centreY: number;
  readonly centreZ: number;
  readonly halfWidthM: number;
  readonly halfDepthM: number;
  readonly unitsPerMetreX: number;
  readonly unitsPerMetreZ: number;
  readonly sinYaw: number;
  readonly cosYaw: number;
  readonly entranceX: number;
  readonly entranceZ: number;
  readonly openingWidthM: number;
  readonly openingHeightM: number;
  /** Half-open offsets in the exact emitted detail index buffer. Not an open-door flag. */
  readonly closedLeafDetailRange?: readonly [start: number, end: number];
}

const localOffset = (source: ResidenceInteriorSource, x: number, z: number) => {
  const east = wrapSourceX(x - source.centreX) / source.unitsPerMetreX;
  const south = (z - source.centreZ) / source.unitsPerMetreZ;
  return [east * source.cosYaw - south * source.sinYaw, east * source.sinYaw + south * source.cosYaw] as const;
};

/** Use only canonical features emitted by the close detail tile, never a new world query. */
export function residenceInteriorSource(feature: ResidenceFeature, tileSize: number): ResidenceInteriorSource | undefined {
  if (!(tileSize > 0 && tileSize <= 8) || feature.kind !== "residence" || feature.fpsSupplement || !feature.code) return;
  const { x, y, z, widthM, depthM, yawRad, entranceX, entranceZ } = feature;
  const wallHeightM = feature.house?.wallHeightM;
  if (widthM === undefined || depthM === undefined || yawRad === undefined ||
      entranceX === undefined || entranceZ === undefined || wallHeightM === undefined ||
      ![x, y, z, widthM, depthM, yawRad, entranceX, entranceZ, wallHeightM].every(Number.isFinite) ||
      widthM <= 0 || depthM <= 0 || wallHeightM <= .3) return;
  const units = sourceUnitsPerMetreAt(z);
  const source: ResidenceInteriorSource = {
    interiorId: feature.code, recipeVersion: "residence-entry-1",
    centreX: x, centreY: y, centreZ: z, halfWidthM: widthM / 2, halfDepthM: depthM / 2,
    unitsPerMetreX: units.x, unitsPerMetreZ: units.z, sinYaw: Math.sin(yawRad), cosYaw: Math.cos(yawRad),
    entranceX, entranceZ,
    // Match geometry.ts' existing close facade. Do not widen an authored opening here.
    openingWidthM: Math.min(1.35, widthM * .3),
    openingHeightM: Math.min(2.2, wallHeightM - .3),
  };
  const [lx, lz] = localOffset(source, entranceX, entranceZ);
  if (!(Math.abs(lx) <= .03 && Math.abs(lz - source.halfDepthM) <= .03)) return;
  return source;
}

/** Preparation eligibility is separate from permission to enter. */
export function residencePrewarmCandidate(source: ResidenceInteriorSource, x: number, z: number): InteriorPrewarmSource {
  const [lx, lz] = localOffset(source, x, z);
  const distanceSquaredM = rectangularInteriorDistanceSquaredM(lx, lz, [source.halfWidthM, source.halfDepthM], "exterior-wall");
  const limitSquaredM = INTERIOR_PREWARM_RADIUS_M ** 2;
  // Map wrapping and local-axis conversion can put the exact boundary
  // a few nanometres inside it. Canonicalize only that round-off interval.
  return {
    interiorId: source.interiorId,
    recipeVersion: source.recipeVersion,
    distanceSquaredM: Math.abs(distanceSquaredM - limitSquaredM) <= 1e-7 ? limitSquaredM : distanceSquaredM,
    mayPrepare: true,
  };
}
