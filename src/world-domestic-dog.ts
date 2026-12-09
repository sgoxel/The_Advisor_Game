import { dogVerifiedDryFrontage } from "./dog-dry-frontage.ts";
import { dogEmittedObstacleGuard, type DogSceneTile } from "./dog-scene-occupancy.ts";
import { dogRouteCertificate, type DogRouteObstacle, type DogRouteSnapshot } from "./dog-route-certificate.ts";
import { WORLD_FOUNDATION_VERSION, WORLD_SEED } from "./config.ts";
import { type DogGround, type DogPoint, type RegisteredDog, resolveDomesticDog } from "./domestic-dog.ts";
import type { Place } from "./geography.ts";
import { metresToSource, sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { wrapSourceX } from "./planet.ts";
import { canonicalSettlementPopulation, settlementHomeFor } from "./settlement-exterior.ts";
import { type featuresFor, finalSurfaceAt, finalSurfaceLocalSlopeAt, resolvedSettlementHomeDoorFor, resolvedSettlementHomeFacingFor } from "./world.ts";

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

/** One real emitted house footprint, not proof of street/yard coverage.
 * The caller must also have a complete independent ground/access snapshot. */
export function ownedDogHomeObstacle(place: Place, index: number,
  emitted: ReturnType<typeof featuresFor>): DogRouteObstacle | null {
  const home = seededDogHousehold(place, index);
  if (!home) return null;
  const door = resolvedSettlementHomeDoorFor(place, index);
  if (!door) return null;
  const candidates = emitted.filter(f => f.kind === "residence" && f.ownerId === home.ownerId
    && f.code.endsWith(`/F/${place.id}/${home.homeId}`));
  if (candidates.length !== 1) return null;
  const { x, z, yawRad, widthM, depthM, entranceX, entranceZ } = candidates[0];
  if (entranceX !== door.x || entranceZ !== door.z || yawRad !== home.facingRad
    || widthM === undefined || depthM === undefined || !(widthM > 0 && depthM > 0)) return null;
  return { centre: { x, z }, yawRad, widthM, depthM };
}

export function certifiedDomesticDogForSettlementHome(place: Place, index: number, record: RegisteredDog | null,
  route: readonly DogPoint[], snapshot: DogRouteSnapshot | null, emitted: ReturnType<typeof featuresFor>) {
  if (!record || !snapshot) return null;
  const home = seededDogHousehold(place, index), house = ownedDogHomeObstacle(place, index, emitted);
  if (!home || !house) return null;
  return domesticDogForSettlementHome(place, index, record, route, dogRouteCertificate(home, snapshot, [house]));
}


/** Authorize only the narrow approach emitted for this owner's actual front door.
 * Ground/occupancy and the pet registration are separate gates. A frontage
 * strip is not authority to enter a neighbour's yard or the adjoining road. */
function ownedDogFrontage(place: Place, index: number,
  emitted: ReturnType<typeof featuresFor>) {
  const home = seededDogHousehold(place, index);
  const door = home && resolvedSettlementHomeDoorFor(place, index);
  if (!home || !door || !ownedDogHomeObstacle(place, index, emitted)) return null;
  const pathCode = `${WORLD_SEED}/${WORLD_FOUNDATION_VERSION}/F/${place.id}/path/${home.homeId}`;
  const matches = emitted.filter(f => f.kind === "path" && f.code === pathCode);
  if (matches.length !== 1) return null;
  const { x, z, ownerId, yawRad, length, footprintWidth, footprintDepth } = matches[0];
  if (ownerId !== home.ownerId || yawRad === undefined || !Number.isFinite(yawRad)
    || !Number.isFinite(x) || !Number.isFinite(z) || length === undefined
    || !(length > metresToSource(1.2) && length < metresToSource(40))
    || footprintWidth !== metresToSource(1.2) || footprintDepth !== length) return null;
  const halfWidth = .6, halfLength = length / metresToSource(2);
  const axisX = Math.sin(yawRad), axisZ = Math.cos(yawRad);
  const metric = sourceUnitsPerMetreAt(z);
  const local = (point: DogPoint) => {
    const dx = wrapSourceX(point.x - x) / metric.x, dz = (point.z - z) / metric.z;
    return { across: dx * axisZ - dz * axisX, along: dx * axisX + dz * axisZ };
  };
  const threshold = local(door);
  if (Math.abs(threshold.across) > .005 || Math.abs(threshold.along + halfLength) > .005
    || Math.sin(home.facingRad) * axisX + Math.cos(home.facingRad) * axisZ < .65) return null;
  // A capsule fits inside the rectangular path iff both endpoint disks do.
  // Apply a small inward guard; do not clamp or reroute a submitted segment.
  const fits: DogGround["certifies"] = (from, to, radius) => radius > 0 && radius <= 1 && [from,to].every(point => {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.z)) return false;
    const { across, along } = local(point), pad = radius + .005;
    return Math.abs(across) + pad <= halfWidth && Math.abs(along) + pad <= halfLength;
  });
  const atAlong = (along: number): DogPoint => ({
    x: wrapSourceX(x + along * axisX * metric.x), z: z + along * axisZ * metric.z,
  });
  return {home, fits, atAlong, halfLength, local};
}

export function ownedDogFrontageCertificate(place: Place, index: number,
  emitted: ReturnType<typeof featuresFor>): DogGround["certifies"] | null {
  return ownedDogFrontage(place,index,emitted)?.fits ?? null;
}

/** Single authored-by-SEED lane; don't hunt clip-free points or move the dog. */
export function ownedDogFrontageLane(place: Place, index: number, emitted: ReturnType<typeof featuresFor>) {
  const strip=ownedDogFrontage(place,index,emitted);
  if(!strip)return null;
  const start=strip.home.home, along=strip.local(start).along,
    endAlong=Math.min(along+8,strip.halfLength-.465);
  if(endAlong-along<3)return null;
  const end=strip.atAlong(endAlong);
  return strip.fits(start,end,.45)?{home:strip.home,route:[start,end] as const,fits:strip.fits}:null;
}

export function certifiedDomesticDogOnOwnedFrontage(place: Place, index: number, record: RegisteredDog | null,
  route: readonly DogPoint[], snapshot: DogRouteSnapshot | null, emitted: ReturnType<typeof featuresFor>) {
  if (!record || !snapshot) return null;
  const home = seededDogHousehold(place, index), house = ownedDogHomeObstacle(place, index, emitted);
  const frontage = ownedDogFrontageCertificate(place, index, emitted);
  if (!home || !house || !frontage) return null;
  const independentGround = dogRouteCertificate(home, snapshot, [house]);
  return independentGround ? domesticDogForSettlementHome(place,index,record,route,
    (from,to,radius) => frontage(from,to,radius) && independentGround(from,to,radius)) : null;
}


export function certifiedDomesticDogWithEmittedClearance(place: Place,index: number,record: RegisteredDog|null,
  route: readonly DogPoint[],snapshot: DogRouteSnapshot|null,features: ReturnType<typeof featuresFor>,
  surveyedTiles: readonly DogSceneTile[]) {
  if(!record||!snapshot)return null;
  const home=seededDogHousehold(place,index), house=ownedDogHomeObstacle(place,index,features);
  if(!home||!house)return null;
  const frontage=ownedDogFrontageCertificate(place,index,features), independent=dogRouteCertificate(home,snapshot,[house]),
    rendered=dogEmittedObstacleGuard(home,surveyedTiles);
  if(!frontage||!independent||!rendered)return null;
  return domesticDogForSettlementHome(place,index,record,route,(a,b,radius)=>
    frontage(a,b,radius)&&dogVerifiedDryFrontage(a,b,radius)&&independent(a,b,radius)&&rendered(a,b,radius));
}
