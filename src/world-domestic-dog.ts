import { WORLD_FOUNDATION_VERSION, WORLD_SEED } from "./config.ts";
import { type DogGround, type DogPoint, type RegisteredDog, resolveDomesticDog } from "./domestic-dog.ts";
import type { Place } from "./geography.ts";
import { sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { wrapSourceX } from "./planet.ts";
import { canonicalSettlementPopulation, settlementHomeFor } from "./settlement-exterior.ts";
import { finalSurfaceAt, finalSurfaceLocalSlopeAt, resolvedSettlementHomeDoorFor, resolvedSettlementHomeFacingFor } from "./world.ts";

export function seededDogHousehold(place: Place, index: number) {
  if (!Number.isInteger(index) || index < 0 || index >= canonicalSettlementPopulation(place)) return null;
  const plot = settlementHomeFor(place, index);
  const door = resolvedSettlementHomeDoorFor(place, index), yaw = resolvedSettlementHomeFacingFor(place, index);
  if (!plot.ownerId || !door || yaw === undefined) return null;
  const units = sourceUnitsPerMetreAt(door.z);
  const home = { x: wrapSourceX(door.x + 1.1 * Math.sin(yaw) * units.x),
    z: door.z + 1.1 * Math.cos(yaw) * units.z };
  return { settlementId: place.code, homeId: plot.id, ownerId: plot.ownerId, home, facingRad: yaw };
}

export function domesticDogForSettlementHome(place: Place, index: number, record: RegisteredDog | null,
  route: readonly DogPoint[], certifies: DogGround["certifies"] | null) {
  if (!record || !certifies) return null;
  const home = seededDogHousehold(place, index);
  if (!home) return null;
  return resolveDomesticDog(home, record, route, {
    at({ x, z }) {
      const f = finalSurfaceAt(x, z);
      if (!f.walkable || f.reservedUse !== place.code || f.water.kind !== "none"
        || f.deckHeight !== null || (f.traversal !== "open" && f.traversal !== "road")) return null;
      return { elevation: f.surfaceHeight, grade: finalSurfaceLocalSlopeAt(x, z) };
    }, certifies,
  }, WORLD_SEED, WORLD_FOUNDATION_VERSION);
}
