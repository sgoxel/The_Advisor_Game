import { climateSampleAt } from "./climate.ts";
import { WORLD_FOUNDATION_VERSION, WORLD_SEED } from "./config.ts";
import { places } from "./geography.ts";
import { freshwaterAccessAt } from "./hydrology.ts";
import { macroSampleAt } from "./macro-geography.ts";
import { CANONICAL_METRES_PER_SOURCE_UNIT, CANONICAL_PLANET_RADIUS, greatCircleDistance, lonLatToSource, type LonLat } from "./planet.ts";
import { resolveRabbitWarren, type RabbitSite } from "./rabbit-warren.ts";
import { proveRabbitEntrance } from "./rabbit-warren-entrance.ts";
import { settlementExteriorFor } from "./settlement-exterior.ts";
import { finalSurfaceAt, finalSurfaceLocalSlopeAt } from "./world-core.ts";

// Freshwater distance normally addresses a centreline, not its wet edge.
// The existing drainage recipes cap half-width at 3.7 source units. Subtract
// that maximum metric width conservatively, also on lake distances.
const MAX_CHANNEL_HALF_WIDTH_M = 3.7 * CANONICAL_METRES_PER_SOURCE_UNIT;

export function rabbitSiteAt(point: LonLat): RabbitSite {
  const { x, z } = lonLatToSource(point.lon, point.lat), macro = macroSampleAt(point),
    terrain = climateSampleAt(point, undefined, macro).terrainClass,
    surface = finalSurfaceAt(x, z),
    dryNaturalGround = surface.water.kind === "none" && surface.walkable && surface.deckHeight === null &&
      surface.reservedUse === null && surface.groundMaterialOwnerId === null &&
      (surface.traversal === "open" || surface.traversal === "difficult");
  if (!dryNaturalGround) return { terrain, dryNaturalGround, outsideSettlement: false,
    waterClearanceM: 0, gradient: Infinity, elevation: surface.surfaceHeight };
  // The claimed exterior radius alone is not the full settlement border:
  // keep a wider no-wildlife buffer beyond its most extended branches.
  const outsideSettlement = !places.some(place => {
    const distance = greatCircleDistance(point, place.canonicalPosition);
    return distance <= 3500 && distance <= settlementExteriorFor(place).radiusM * 1.4 + 40;
  });
  return {
    terrain,
    dryNaturalGround,
    outsideSettlement,
    waterClearanceM: Math.min(macro.coastDistanceRad * CANONICAL_PLANET_RADIUS,
      freshwaterAccessAt(point).distanceM - MAX_CHANNEL_HALF_WIDTH_M),
    gradient: finalSurfaceLocalSlopeAt(x, z),
    elevation: surface.surfaceHeight,
  };
}

export function seededRabbitWarrenAt(point: LonLat) {
  return resolveRabbitWarren(point, WORLD_SEED, WORLD_FOUNDATION_VERSION, rabbitSiteAt);
}

// Independent from camera/render state. The existing visible rabbits retain
// their anchors until authoritative entrance movement is implemented.
export function seededRabbitEntranceAt(point: LonLat) {
  const warren = seededRabbitWarrenAt(point);
  return warren ? proveRabbitEntrance(warren, WORLD_SEED, WORLD_FOUNDATION_VERSION, rabbitSiteAt) : null;
}

export function seededRabbitSceneWarrenAt(point: LonLat) {
  const warren = seededRabbitWarrenAt(point);
  if (!warren) return null;
  const entrance = proveRabbitEntrance(warren, WORLD_SEED, WORLD_FOUNDATION_VERSION, rabbitSiteAt);
  return entrance ? { ...warren, entrance } : warren;
}
