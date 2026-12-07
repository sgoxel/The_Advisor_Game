import { localSecondOfDay } from "./clock.ts";
import type { TerrainClass } from "./climate.ts";
import { canonicalCell, cubeFaceToUnit, greatCircleDistance, unitToLonLat, type CanonicalPosition, type LonLat } from "./planet.ts";

export const RABBIT_TERRITORY_LEVEL = 12;
const SLOT_FRACTIONS = [.24, .50, .76] as const;
const MAX_GRADIENT = Math.tan(25 * Math.PI / 180);
const HABITATS = new Set<TerrainClass>(["meadow", "temperate-forest", "grassland"]);

export type RabbitSite = Readonly<{
  terrain: TerrainClass;
  dryNaturalGround: boolean;
  outsideSettlement: boolean;
  waterClearanceM: number;
  gradient: number;
  elevation: number;
}>;
export type Rabbit = Readonly<{ code: string; position: Readonly<CanonicalPosition> }>;
export type RabbitWarren = Readonly<{ code: string; territory: string; rabbits: readonly Rabbit[] }>;

function digest(text: string) {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619);
  return value >>> 0;
}

export function isRabbitHabitat(site: RabbitSite): boolean {
  return HABITATS.has(site.terrain) && site.dryNaturalGround && site.outsideSettlement &&
    !Number.isNaN(site.waterClearanceM) && site.waterClearanceM > 40 &&
    Number.isFinite(site.gradient) && site.gradient >= 0 && site.gradient <= MAX_GRADIENT &&
    Number.isFinite(site.elevation);
}

/** A small warren is resolved from a canonical territory, never from the
 * supplied point within it, visit order, Fantasy tick, or viewport. No global
 * population is materialized. No partial warren is visible when legality fails. */
export function resolveRabbitWarren(point: LonLat, seed: string, generation: string,
  sample: (point: LonLat) => RabbitSite): RabbitWarren | null {
  const cell = canonicalCell(point.lon, point.lat, RABBIT_TERRITORY_LEVEL, seed, generation),
    code = `${cell.id}/WILD/rabbits/HERD/0`,
    size = 2 ** cell.level;
  const candidates = SLOT_FRACTIONS.flatMap((v, row) => SLOT_FRACTIONS.map((u, column) => ({
    slot: row * SLOT_FRACTIONS.length + column,
    lonLat: unitToLonLat(cubeFaceToUnit(cell.face, 2 * ((cell.u + u) / size) - 1, 2 * ((cell.v + v) / size) - 1)),
  }))).map(candidate => ({ ...candidate, order: digest(`${code}/${candidate.slot}/HABITAT`) }))
    .sort((a, b) => a.order - b.order || a.slot - b.slot);
  const rabbits: Rabbit[] = [];
  for (const { slot, lonLat } of candidates) {
    const site = sample(lonLat);
    if (!isRabbitHabitat(site) || rabbits.some(rabbit => greatCircleDistance(rabbit.position, lonLat) < 2)) continue;
    rabbits.push(Object.freeze({ code: `${code}/${slot}`, position: Object.freeze({ ...lonLat, elevation: site.elevation }) }));
    if (rabbits.length === 3) return Object.freeze({ code, territory: cell.id, rabbits: Object.freeze(rabbits) });
  }
  return null;
}

/** Stationary first slice. Head/body animation may reflect these actions,
 * but no movement or renderer-owned clock is authorized by this result. */
export function rabbitActionAt(rabbit: Rabbit, fantasyTick: number): "rest" | "forage" {
  if (!Number.isSafeInteger(fantasyTick) || fantasyTick < 0) throw new RangeError("Expected a non-negative Fantasy tick");
  const hour = (localSecondOfDay(fantasyTick, rabbit.position.lon) + digest(rabbit.code) % 601 - 300) / 3600;
  return (hour >= 5 && hour < 8) || (hour >= 16 && hour < 20) ? "forage" : "rest";
}
