import { climateSampleAt } from "./climate.ts";
import { WORLD_FOUNDATION_VERSION, WORLD_SEED } from "./config.ts";
import type { FinalSurface } from "./final-surface.ts";
import { forestCoverForTile, TREE_TEXTURE_MIN, type ForestCover } from "./forest-cover.ts";
import { forestPerchLimb } from "./forest-perch-limb.ts";
import { forestTextureFor } from "./forest-texture.ts";
import { sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { SOURCE_PRESENTATION_POLE_DISTANCE, SOURCE_PRESENTATION_WIDTH, sourceToLonLat, wrapSourceX } from "./planet.ts";
import type { CrowEdge } from "./woodland-crow.ts";
import { finalSurfaceAt, type Tile } from "./world.ts";

const CELL_SIZE = 8;
const EDGE_PROBE_M = 24;
const TREE_RADIUS_M = 42;
const TREE_LIMIT = 8;
const TREE_STAND = .55, OPEN_GLADE = .22;
const DIRECTIONS = 8;

export type CrowWoodland = Readonly<{
  edge: CrowEdge;
  /** Candidate trees, not approved branch contacts or collision evidence. */
  trees: readonly Readonly<ForestCover>[];
  /** Bearing of the glade from the fixed edge centre, clockwise from north. */
  openBearing: number;
}>;

/** Roads, building plots, water and masked ground are not forest glades. */
export function isUnreservedCrowGround(surface: FinalSurface): boolean {
  return surface.water.kind === "none" && surface.walkable &&
    (surface.traversal === "open" || surface.traversal === "difficult") &&
    surface.reservedUse === null && surface.deckHeight === null &&
    surface.groundMaterialOwnerId === null && surface.vegetationDensityScale >= .6;
}

function landTexture(x: number, z: number, surface: FinalSurface) {
  if (!isUnreservedCrowGround(surface)) return null;
  const ll = sourceToLonLat(x, z), family = climateSampleAt(ll, surface.groundHeight).forestFamily;
  return family ? forestTextureFor(ll, family, surface.vegetationDensityScale) : null;
}

/** Look up one fixed canonical 8-unit forest tile, not arbitrary view bounds.
 * The game draws trees from the same forestCoverForTile stream. Requiring
 * unreserved land on both sides avoids mistaking a road, lake or town for a glade.
 * This read-only preflight does not place a bird on a tree crown. */
export function seededCrowWoodlandForCell(cellX: number, cellZ: number): CrowWoodland | null {
  if (!Number.isSafeInteger(cellX) || !Number.isSafeInteger(cellZ)) return null;
  const columns = SOURCE_PRESENTATION_WIDTH / CELL_SIZE,
    xIndex = ((cellX % columns) + columns) % columns,
    minX = wrapSourceX(xIndex * CELL_SIZE), minZ = cellZ * CELL_SIZE;
  if (minZ < -SOURCE_PRESENTATION_POLE_DISTANCE || minZ + CELL_SIZE > SOURCE_PRESENTATION_POLE_DISTANCE) return null;
  const x = minX + CELL_SIZE / 2, z = minZ + CELL_SIZE / 2,
    surface = finalSurfaceAt(x, z), center = landTexture(x, z, surface);
  if (center === null || center < OPEN_GLADE || center > TREE_STAND) return null;
  const metric = sourceUnitsPerMetreAt(z);
  const probes = Array.from({ length: DIRECTIONS }, (_, i) => {
    const angle = i * 2 * Math.PI / DIRECTIONS,
      sx = wrapSourceX(x + Math.sin(angle) * EDGE_PROBE_M * metric.x),
      sz = z - Math.cos(angle) * EDGE_PROBE_M * metric.z;
    if (Math.abs(sz) >= SOURCE_PRESENTATION_POLE_DISTANCE) return null;
    return landTexture(sx, sz, finalSurfaceAt(sx, sz));
  });
  const open = probes.findIndex((value, i) => {
    const opposite = probes[(i + DIRECTIONS / 2) % DIRECTIONS];
    return value !== null && value <= OPEN_GLADE && opposite !== null && opposite >= TREE_STAND;
  });
  if (open < 0) return null;

  const code = `${WORLD_SEED}/${WORLD_FOUNDATION_VERSION}/FOREST-EDGE/${xIndex}/${cellZ}`;
  const tile: Tile = { minX, minZ, size: CELL_SIZE, x: xIndex, z: cellZ, level: 0, key: code };
  const trees = forestCoverForTile(tile).patches
    .map(tree => ({ tree, distance: Math.hypot(wrapSourceX(tree.x - x) / metric.x, (tree.z - z) / metric.z) }))
    .filter(({ tree, distance }) => distance <= TREE_RADIUS_M &&
      (landTexture(tree.x, tree.z, finalSurfaceAt(tree.x, tree.z)) ?? -1) >= TREE_TEXTURE_MIN)
    // Rank real rendered timber before distance truncates the bounded list.
    // Bare crowns may accompany the shortlist; they never become contacts.
    .map(candidate => ({ ...candidate, hasLimb: forestPerchLimb(candidate.tree) !== null }))
    .sort((a, b) => Number(b.hasLimb) - Number(a.hasLimb) || a.distance - b.distance ||
      (a.tree.code < b.tree.code ? -1 : a.tree.code > b.tree.code ? 1 : 0))
    .slice(0, TREE_LIMIT).map(({ tree }) => Object.freeze({ ...tree }));
  if (trees.length < 2) return null;
  const origin = Object.freeze({ ...sourceToLonLat(x, z), elevation: surface.groundHeight });
  return Object.freeze({ edge: Object.freeze({ origin, code }), trees: Object.freeze(trees), openBearing: open * 2 * Math.PI / DIRECTIONS });
}
