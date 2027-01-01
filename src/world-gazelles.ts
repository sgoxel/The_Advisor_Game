import { climateSampleAt } from "./climate.ts";
import { WORLD_FOUNDATION_VERSION, WORLD_SEED } from "./config.ts";
import { GAZELLE_FOOTPRINT_M, resolveGazelleHerd, type GazelleSite } from "./gazelle-herd.ts";
import { freshwaterAccessAt } from "./hydrology.ts";
import { lonLatToSource, type LonLat } from "./planet.ts";
import { outsideWildlifeSettlement } from "./wildlife-settlement-buffer.ts";
import { finalSurfaceAt, finalSurfaceLocalSlopeAt, outsideIntercityWildlifeExclusion, wildlifeLegOutsideIntercityRoad } from "./world-core.ts";

export function gazelleSiteAt(point: LonLat): GazelleSite {
  const {x, z} = lonLatToSource(point.lon, point.lat), surface = finalSurfaceAt(x, z),
    terrain = climateSampleAt(point, surface.surfaceHeight).terrainClass,
    dryNaturalGround = surface.water.kind === "none" && surface.walkable && surface.deckHeight === null &&
      surface.reservedUse === null && surface.groundMaterialOwnerId === null &&
      (surface.traversal === "open" || surface.traversal === "difficult") &&
      outsideIntercityWildlifeExclusion(x,z,GAZELLE_FOOTPRINT_M);
  const outsideSettlement = dryNaturalGround && outsideWildlifeSettlement(point);
  return { terrain, dryNaturalGround, outsideSettlement, elevation: surface.surfaceHeight,
    freshwaterM: outsideSettlement ? freshwaterAccessAt(point).distanceM : Infinity,
    gradient: outsideSettlement ? finalSurfaceLocalSlopeAt(x, z) : Infinity };
}

export function seededGazelleHerdAt(point: LonLat) {
  return resolveGazelleHerd(point, WORLD_SEED, WORLD_FOUNDATION_VERSION, gazelleSiteAt, (a,b) => wildlifeLegOutsideIntercityRoad(
    lonLatToSource(a.lon,a.lat),lonLatToSource(b.lon,b.lat),GAZELLE_FOOTPRINT_M));
}
