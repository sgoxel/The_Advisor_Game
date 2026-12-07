import { climateSampleAt } from "./climate.ts";
import { localSecondOfDay } from "./clock.ts";
import { type Place } from "./geography.ts";
import { freshwaterAccessAt } from "./hydrology.ts";
import { sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { greatCircleDistance, sourceToLonLat, wrapSourceX, type CanonicalPosition } from "./planet.ts";
import { finalSurfaceAt, finalSurfaceLocalSlopeAt, resolvedFarmPasturesFor } from "./world.ts";

const MAX_WATER_M = 180;
const MIN_ANIMALS = 4;
const MAX_SLOPE = Math.tan(14 * Math.PI / 180);
const COAT = ["chestnut", "dark", "cream", "pied"] as const;
const digest = (s: string) => Array.from(s).reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;
export type CattleMember = Readonly<{ code: string; position: CanonicalPosition; yaw: number; coat: typeof COAT[number] }>;
export type CattleHerd = Readonly<{ code: string; ownerId: string; farmsteadId: string; pastureId: string;
  waterDistanceM: number; members: readonly CattleMember[] }>;

type ResolvedPasture = ReturnType<typeof resolvedFarmPasturesFor>[number];

function waterAt(p: ResolvedPasture, x: number, z: number) {
  const point = sourceToLonLat(x, z);
  return Math.min(freshwaterAccessAt(point).distanceM,
    p.well ? greatCircleDistance(point, sourceToLonLat(p.well.x, p.well.z)) : Infinity);
}

/** Conservative first stock: four adults in one already resolved farm pasture.
 * The water reader is explicit so an admitted farm supply can be tested without
 * modifying the terrain or waiting for a naturally occurring scenario. */
export function cattleHerdForPasture(p: ResolvedPasture,
  waterDistance: (x: number, z: number) => number = (x, z) => waterAt(p, x, z),
): CattleHerd | null {
  const waterDistanceM = waterDistance(p.centre.x, p.centre.z);
  if (!Number.isFinite(waterDistanceM) || waterDistanceM < 0 || waterDistanceM > MAX_WATER_M) return null;
  const scale = sourceUnitsPerMetreAt(p.centre.z), c = Math.cos(p.yawRad), s = Math.sin(p.yawRad),
    cell = Math.max(scale.x, scale.z) * 3.5;
  if (Math.min(p.width, p.depth) < cell * 4) return null;
  const code = `${p.pastureId}/HERD/CATTLE/0`, members: CattleMember[] = [];
  const positions = [-1, 0, 1].flatMap(z => [-1, 0, 1].map(x => ({ x, z, order: digest(`${code}/${x}/${z}`) })))
    .sort((a, b) => a.order - b.order || a.z - b.z || a.x - b.x);
  for (const slot of positions) {
    const x = wrapSourceX(p.centre.x + cell * (slot.x * c + slot.z * s)),
      z = p.centre.z + cell * (-slot.x * s + slot.z * c), position = sourceToLonLat(x, z),
      surface = finalSurfaceAt(x, z), terrain = climateSampleAt(position, surface.surfaceHeight).terrainClass;
    if (terrain !== "meadow" && terrain !== "grassland") continue;
    if (!surface.walkable || surface.water.kind !== "none" || surface.deckHeight !== null ||
        (surface.traversal !== "open" && surface.traversal !== "difficult") ||
        (surface.reservedUse !== null && surface.reservedUse !== p.placeCode) ||
        !(finalSurfaceLocalSlopeAt(x, z) <= MAX_SLOPE)) continue;
    const distanceM = waterDistance(x, z);
    if (!Number.isFinite(distanceM) || distanceM < 0 || distanceM > MAX_WATER_M) continue;
    const id = `${code}/MEMBER/${slot.x+1}/${slot.z+1}`, h = digest(id);
    members.push({ code: id, position: { ...position, elevation: surface.surfaceHeight }, yaw: h % 360, coat: COAT[(h >>> 16) % COAT.length] });
    if (members.length === MIN_ANIMALS) break;
  }
  return members.length === MIN_ANIMALS ? { code, ownerId: p.ownerId,
    farmsteadId: p.farmsteadId, pastureId: p.pastureId, waterDistanceM, members } : null;
}

export function cattleHerdsFor(place: Place): readonly CattleHerd[] {
  if (place.kind !== "village") return [];
  return resolvedFarmPasturesFor(place).flatMap(p => {
    const herd = cattleHerdForPasture(p);
    return herd ? [herd] : [];
  });
}

export function cattleStateAt(member: CattleMember, tick: number) {
  if (!Number.isSafeInteger(tick) || tick < 0) throw new RangeError("Expected a non-negative Fantasy tick");
  const second = localSecondOfDay(tick, member.position.lon), stagger = digest(member.code) % 241,
    active = second >= 6 * 3600 && second < 18 * 3600;
  return { position: member.position, yaw: member.yaw,
    action: !active ? "rest" as const : (second + stagger) % 300 < 190 ? "graze" as const : "chew" as const };
}
