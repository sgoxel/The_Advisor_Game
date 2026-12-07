import { climateSampleAt, type TerrainClass } from "./climate.ts";
import { WORLD_FOUNDATION_VERSION, WORLD_SEED } from "./config.ts";
import type { FinalSurface } from "./final-surface.ts";
import { macroLakes, macroSampleAt } from "./macro-geography.ts";
import { lonLatToSource, type LonLat } from "./planet.ts";
import { resolveWildDuckRaft, type DuckShore, type DuckShoreAnchor } from "./wild-duck-raft.ts";
import { finalSurfaceAt, finalSurfaceLocalSlopeAt } from "./world-core.ts";

type DuckSurface = Pick<FinalSurface, "water" | "groundHeight" | "reservedUse" |
  "groundMaterialOwnerId" | "deckHeight" | "walkable" | "traversal">;

/** Preserve the world's separate ground and water channels. Wet lake ground
 * is normally marked non-walkable; that veto applies to the bank, not swimming.
 * Other waters, bridges and reserved surfaces are never legal duck terrain. */
export function duckShoreFromSurface(surface: DuckSurface, terrain: TerrainClass,
  lakeCode: string | null, gradient: number): DuckShore {
  const { water } = surface,
    unreserved = surface.deckHeight === null && surface.reservedUse === null && surface.groundMaterialOwnerId === null;
  if (water.kind === "none") {
    return { terrain, gradient, water: null, clearOfReservations: unreserved && surface.walkable &&
      (surface.traversal === "open" || surface.traversal === "difficult") };
  }
  const lake = water.kind === "lake" && lakeCode ? {
    kind: "lake" as const, id: lakeCode, surfaceElevation: water.level, depthM: water.level - surface.groundHeight,
  } : null;
  return { terrain, gradient, water: lake, clearOfReservations: unreserved && lake !== null };
}

/** Actual final SEED surface, not a rendered plane/ray hit or a terrain guess. */
export function worldDuckShoreAt(point: LonLat): DuckShore {
  const { x, z } = lonLatToSource(point.lon, point.lat), macro = macroSampleAt(point),
    final = finalSurfaceAt(x, z), terrain = climateSampleAt(point, undefined, macro).terrainClass,
    lakeCode = macro.domain === "Lake" ? macro.code : null,
    gradient = final.water.kind === "none" && final.walkable && final.deckHeight === null
      ? finalSurfaceLocalSlopeAt(x, z) : 0;
  return duckShoreFromSurface(final, terrain, lakeCode, gradient);
}

/** Authorize a designated anchor against actual world channels. This is not
 * anchor discovery or main-game wiring; absent a registry anchor, spawn none. */
export function worldWildDuckRaftAt(anchor: DuckShoreAnchor) {
  if (!macroLakes.some(lake => lake.code === anchor.lakeId)) return null;
  return resolveWildDuckRaft(anchor, WORLD_SEED, WORLD_FOUNDATION_VERSION, worldDuckShoreAt);
}
