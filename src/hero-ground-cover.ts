import {billboardGuardRadius} from "./ground-billboard-data.ts";
import type { FinalSurface } from "./final-surface.ts";
import { sourceUnitsPerMetreAt, metresToSource } from "./physical-scale.ts";
import { SOURCE_PRESENTATION_WIDTH, wrapSourceX } from "./planet.ts";
import { coordinateValue, finalSurfaceAt, type Tile } from "./world.ts";

type GroundSurface = Pick<FinalSurface, "water" | "walkable" | "traversal" | "deckHeight" |
  "reservedUse" | "vegetationDensityScale" | "groundMaterial" | "groundHeight">;
type SurfaceAt = (x: number, z: number) => GroundSurface;
export const HERO_GROUND_COVER_LIMITS = Object.freeze({ tileSize: 2, spacingM: 1.13, candidateCount: 950 });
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

/** Recheck the actual horizontal footprint without moving its SEED root.
 * The overhead depth stays based on the original narrow billboard. */
export function billboardFitsGround(plant:HeroGroundCover,widthScale:number,surfaceAt:SurfaceAt=finalSurfaceAt,
  reservedAt:(x:number,z:number,radiusM:number)=>boolean=()=>false,
  settlementCoverAt?:(x:number,z:number,padM:number)=>boolean,centre=surfaceAt(wrapSourceX(plant.x),plant.z),padOverride?:number){
  const {x,z}=plant,local=sourceUnitsPerMetreAt(z),wrapped=wrapSourceX(x);
  const settlement=settlementCoverAt!==undefined&&centre.groundMaterial==="Settlement"&&centre.walkable&&
    centre.traversal==="open"&&centre.water.kind==="none"&&centre.deckHeight===null;
  if(!settlement&&!permitsCover(centre))return false;
  const pad=padOverride??billboardGuardRadius(plant,widthScale);
  if(reservedAt(wrapped,z,pad)||(settlement&&!settlementCoverAt!(wrapped,z,pad)))return false;
  const fails=(dx:number,dz:number)=>{
    const p=surfaceAt(wrapSourceX(x+dx*pad*local.x),z+dz*pad*local.z);
    const settled=p.groundMaterial==="Settlement"&&p.water.kind==="none"&&p.deckHeight===null&&
      p.traversal==="open"&&p.walkable&&p.reservedUse===centre.reservedUse;
    return !(settlement?settled:permitsCover(p))||Math.abs(p.groundHeight-centre.groundHeight)>.24;
  };
  for(let dir=0;dir<8;dir++){
    const a=dir*Math.PI/4,dx=Math.cos(a),dz=Math.sin(a);
    if(fails(dx,dz)||fails(dx*.5,dz*.5))return false;
  }
  return true;
}

/** Presentation-only micro-scatter at the finest terrain detail. Each row's
 * wrapped grid keeps approximately the same spacing in metres across latitudes. */
export function heroGroundCoverForTile(tile: Pick<Tile,"size"|"minX"|"minZ">,
  surfaceAt: SurfaceAt = finalSurfaceAt, reservedAt: (x:number,z:number,radiusM:number)=>boolean = () => false,
  settlementCoverAt?: (x:number,z:number,padM:number)=>boolean) {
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
      const settlement=settlementCoverAt!==undefined&&centre.groundMaterial==="Settlement"&&centre.walkable&&
        centre.traversal==="open"&&centre.water.kind==="none"&&centre.deckHeight===null;
      if(!settlement&&!permitsCover(centre))continue;
      const patch=coverPatchAt(x,z);
      // Partial patches blend into fuller growth, without lowering hard caps
      // or letting changes in camera/time reseed either the plants or field.
      const occupancy = .99 - .52 * Math.max(0,.44-patch);
      if (fraction(1073) >= Math.min(1,settlement?.91:centre.vegetationDensityScale) * occupancy) continue;
      const kind = fraction(1074) < (centre.groundMaterial === "Woodland" ? .045 : .022) ? "shrub" : "grass";
      const radiusM = kind === "shrub" ? .71 + .28*fraction(1075) : .82 + .34*fraction(1075) + .22*patch;
      const heightM = kind === "shrub" ? .48 + .36*fraction(1076) : .19 + .23*fraction(1076) + .12*patch;
      const plant={x,z,y:centre.groundHeight,kind,variant:hash(1077),radiusM,heightM} as const;
      // Keep the root and its variant stable. Near an edge, shrink the actual
      // card and verify its new full footprint, or omit it entirely.
      for(const shrink of [1,.76,.52]){
        const out={...plant,radiusM:plant.radiusM*shrink,heightM:plant.heightM*shrink};
        if(billboardFitsGround(out,1,surfaceAt,reservedAt,settlementCoverAt,centre)){
          plants.push(Object.freeze(out));break;
        }
      }
    }
  }
  return {plants,candidateCount};
}
