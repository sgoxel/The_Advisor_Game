import type { FinalSurface } from "./final-surface.ts";
import { sourceUnitsPerMetreAt, metresToSource } from "./physical-scale.ts";
import { SOURCE_PRESENTATION_WIDTH, wrapSourceX } from "./planet.ts";
import { coordinateValue, finalSurfaceAt, type Tile } from "./world.ts";

type GroundSurface = Pick<FinalSurface, "water" | "walkable" | "traversal" | "deckHeight" |
  "reservedUse" | "vegetationDensityScale" | "groundMaterial" | "groundHeight">;
type SurfaceAt = (x: number, z: number) => GroundSurface;
export const HERO_GROUND_COVER_LIMITS = Object.freeze({ tileSize: 2, spacingM: 1.72, candidateCount: 400 });
const eligible = new Set<FinalSurface["groundMaterial"]>(["Meadow", "Island meadow", "Woodland", "Riverbank"]);

export type HeroGroundCover = Readonly<{
  x: number; y: number; z: number; kind: "grass" | "shrub";
  variant: number; radiusM: number; heightM: number;
}>;

function permitsCover(surface: GroundSurface) {
  return surface.water.kind === "none" && surface.deckHeight === null && surface.reservedUse === null &&
    surface.walkable && (surface.traversal === "open" || surface.traversal === "difficult") &&
    surface.vegetationDensityScale > 0 && eligible.has(surface.groundMaterial) &&
    Number.isFinite(surface.groundHeight);
}

// A low-frequency field lets adjacent plants share growing conditions. The
// horizontal lattice repeats across the planet seam, independent of tile order.
const coverPatchSpacingM = 7.5;
const coverPatchColumns = Math.max(1,Math.round(SOURCE_PRESENTATION_WIDTH / (sourceUnitsPerMetreAt(0).x * coverPatchSpacingM)));
const coverPatchDepth = metresToSource(coverPatchSpacingM);
function coverPatchAt(x: number, z: number) {
  const columns = coverPatchColumns;
  const gx = wrapSourceX(x) * columns / SOURCE_PRESENTATION_WIDTH;
  const gz = z / coverPatchDepth;
  const ix = Math.floor(gx), iz = Math.floor(gz);
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const u = smooth(gx - ix), v = smooth(gz - iz);
  const c = (dx: number, dz: number) =>
    coordinateValue(((ix + dx) % columns + columns) % columns, iz + dz, 1081) / 4294967296;
  return ((1-u)*c(0,0) + u*c(1,0))*(1-v) + ((1-u)*c(0,1) + u*c(1,1))*v;
}

/** Presentation-only micro-scatter at the finest terrain detail. Each row's
 * wrapped grid keeps approximately the same spacing in metres across latitudes. */
export function heroGroundCoverForTile(tile: Pick<Tile,"size"|"minX"|"minZ">,
  surfaceAt: SurfaceAt = finalSurfaceAt, reservedAt: (x:number,z:number,radiusM:number)=>boolean = () => false) {
  const plants: HeroGroundCover[] = [];
  let candidateCount = 0;
  const limits = HERO_GROUND_COVER_LIMITS;
  if (!(tile.size > 0 && tile.size <= limits.tileSize) || ![tile.minX,tile.minZ].every(Number.isFinite))
    return {plants,candidateCount};
  const rowSpacing = metresToSource(limits.spacingM), maxZ = tile.minZ + tile.size, maxX = tile.minX + tile.size;
  for (let row = Math.floor(tile.minZ / rowSpacing); row < Math.ceil(maxZ / rowSpacing); row++) {
    const metric = sourceUnitsPerMetreAt((row + .5) * rowSpacing);
    const columns = Math.max(1, Math.floor(SOURCE_PRESENTATION_WIDTH / (limits.spacingM * metric.x)));
    const colSpacing = SOURCE_PRESENTATION_WIDTH / columns;
    for (let col = Math.floor(tile.minX / colSpacing); col < Math.ceil(maxX / colSpacing); col++) {
      const key = ((col % columns) + columns) % columns;
      const hash = (salt: number) => coordinateValue(key, row, salt);
      const fraction = (salt: number) => hash(salt) / 4294967296;
      const x = (col + .085 + .83 * fraction(1071)) * colSpacing;
      const z = (row + .045 + .91 * fraction(1072)) * rowSpacing;
      if (x < tile.minX || x >= maxX || z < tile.minZ || z >= maxZ) continue;
      if (candidateCount === limits.candidateCount) return {plants,candidateCount};
      candidateCount++;
      const centre = surfaceAt(wrapSourceX(x),z);
      if (!permitsCover(centre)) continue;
      const patch = coverPatchAt(x,z);
      // Partial patches blend into fuller growth, without lowering hard caps
      // or letting changes in camera/time reseed either the plants or field.
      const occupancy = .99 - .52 * Math.max(0,.44-patch);
      if (fraction(1073) >= Math.min(1,centre.vegetationDensityScale) * occupancy) continue;
      const kind = fraction(1074) < (centre.groundMaterial === "Woodland" ? .09 : .045) ? "shrub" : "grass";
      const radiusM = kind === "shrub" ? .81 + .29*fraction(1075) : .983 + .28*fraction(1075) + .148*patch;
      const heightM = kind === "shrub" ? .48 + .36*fraction(1076) : .13 + .18*fraction(1076) + .14*patch;
      // Check corners outside the whole silhouette and cap height differences
      // so roots do not bridge an exposed drop, shoulder, bank or parcel edge.
      const local = sourceUnitsPerMetreAt(z), pad = radiusM * 1.16 + .18;
      if (reservedAt(x,z,pad) || [-1,1].some(dx => [-1,1].some(dz => {
        const p = surfaceAt(wrapSourceX(x + dx*pad*local.x),z + dz*pad*local.z);
        return !permitsCover(p) || Math.abs(p.groundHeight-centre.groundHeight) > .24;
      }))) continue;
      plants.push({x,z,y:centre.groundHeight,kind,variant:hash(1077),radiusM,heightM});
    }
  }
  return {plants,candidateCount};
}
