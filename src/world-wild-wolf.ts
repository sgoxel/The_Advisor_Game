import { climateSampleAt } from "./climate.ts";
import { WORLD_FOUNDATION_VERSION, WORLD_SEED } from "./config.ts";
import { SOURCE_PRESENTATION_POLE_DISTANCE, SOURCE_PRESENTATION_WIDTH, sourceToLonLat, wrapSourceX } from "./planet.ts";
import { finalSurfaceAt, finalSurfaceLocalSlopeAt } from "./world.ts";
import { outsideIntercityWildlifeExclusion, wildlifeLegOutsideIntercityRoad } from "./world-core.ts";
import { resolveWolfChase, type WolfPreySample } from "./wolf-chase.ts";
import { WOLF_ROUTE_RADIUS_M, type WildWolfPack, resolveWildWolfPack, type WolfGround, type WolfHabitat, type WolfTerritory, wolfWoodlandHabitat } from "./wild-wolf-pack.ts";

const cellSize = 8;
function groundAt(p: WolfHabitat["centre"]) {
  const s = finalSurfaceAt(p.x, p.z);
  return { elevation: s.surfaceHeight, grade: finalSurfaceLocalSlopeAt(p.x, p.z),
    terrain: climateSampleAt(sourceToLonLat(p.x, p.z), s.groundHeight).terrainClass,
    openCountry: s.walkable && s.water.kind === "none" && s.deckHeight === null && s.reservedUse === null
      && s.groundMaterialOwnerId === null && outsideIntercityWildlifeExclusion(p.x,p.z,WOLF_ROUTE_RADIUS_M) && (s.traversal === "open" || s.traversal === "difficult") };
}

/** Fixed canonical cell lookup only. This can identify appropriate terrain,
 * but does not establish an occupied territory or certify a den/corridor. */
export function seededWolfHabitatForCell(cellX: number, cellZ: number): WolfHabitat | null {
  if (!Number.isSafeInteger(cellX) || !Number.isSafeInteger(cellZ)) return null;
  const columns = SOURCE_PRESENTATION_WIDTH / cellSize;
  const ix = ((cellX % columns) + columns) % columns;
  const z = cellZ * cellSize + cellSize / 2;
  if (Math.abs(z) >= SOURCE_PRESENTATION_POLE_DISTANCE) return null;
  const centre = { x: wrapSourceX(ix * cellSize + cellSize / 2), z };
  const point = groundAt(centre);
  if (!point.openCountry || !wolfWoodlandHabitat(point.terrain)) return null;
  return { id: `${WORLD_SEED}/${WORLD_FOUNDATION_VERSION}/WOLF-HABITAT/${ix}/${cellZ}`, centre, terrain: point.terrain };
}

export function wildWolfPackForCell(x: number, z: number, territory: WolfTerritory | null, certifies: WolfGround["certifies"] | null) {
  if (!territory || !certifies) return null;
  const habitat = seededWolfHabitatForCell(x, z);
  return habitat ? resolveWildWolfPack(habitat, territory, { at: groundAt, certifies: wolfRoadSafeCertificate(certifies) }, WORLD_SEED, WORLD_FOUNDATION_VERSION) : null;
}

/** A clearance grant never overrides the default protected road verge. */
export function wolfRoadSafeCertificate(covers:WolfGround["certifies"]):WolfGround["certifies"] {
  return (a,b,r)=>wildlifeLegOutsideIntercityRoad(a,b,r) && covers(a,b,r);
}

/** Actual world-path proposal uses current clearance *and* the same canonical
 * road certificate for pursuit, prey track and recovery. */
export function worldWolfChaseAt(pack:WildWolfPack,tick:number,preyAt:(t:number)=>WolfPreySample|null,
  covers:WolfGround["certifies"]|null){
  return covers?resolveWolfChase(pack,tick,preyAt,wolfRoadSafeCertificate(covers)):null;
}
