import { localSecondOfDay } from "./clock.ts";
import type { TerrainClass } from "./climate.ts";
import { canonicalCell, cubeFaceToUnit, enuToPosition, greatCircleDistance, unitToLonLat, type CanonicalPosition, type LonLat } from "./planet.ts";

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
const FORAGE_WINDOWS = [[5 * 3600, 8 * 3600], [16 * 3600, 20 * 3600]] as const;
const FORAGE_TRAVEL_SECONDS = 120;
const FORAGE_REACH_M = .75;
const FORAGE_STEPS = 4;
type ForagePath = Readonly<{ yaw: number; east: number; north: number; heights: readonly number[] }>;
export type Rabbit = Readonly<{ code: string; position: Readonly<CanonicalPosition>; foragePath?: ForagePath }>;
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
    if (rabbits.length === 3) return Object.freeze({ code, territory: cell.id,
      rabbits: Object.freeze(rabbits.map(rabbit => {
        const foragePath = proveForagePath(rabbit, cell.id, seed, generation, sample);
        return foragePath ? Object.freeze({ ...rabbit, foragePath }) : rabbit;
      })) });
  }
  return null;
}

/** One bounded micro-route per animal. A rejected route has no effect on
 * the warren or its IDs. It only keeps the animal at its already legal anchor. */
function proveForagePath(rabbit: Rabbit, territory: string, seed: string, generation: string,
  sample: (point: LonLat) => RabbitSite): ForagePath | undefined {
  const bearing = digest(`${rabbit.code}/FORAGE`) % 360, rad = bearing * Math.PI / 180,
    east = FORAGE_REACH_M * Math.sin(rad), north = FORAGE_REACH_M * Math.cos(rad),
    heights = [rabbit.position.elevation];
  for (let step = 1; step <= FORAGE_STEPS; step++) {
    const f = step / FORAGE_STEPS,
      p = enuToPosition({ east: east * f, north: north * f, up: 0 }, rabbit.position);
    if (canonicalCell(p.lon, p.lat, RABBIT_TERRITORY_LEVEL, seed, generation).id !== territory) return;
    const site = sample(p);
    if (!isRabbitHabitat(site) || Math.abs(site.elevation - heights[step - 1]) > MAX_GRADIENT * FORAGE_REACH_M / FORAGE_STEPS) return;
    heights.push(site.elevation);
  }
  return Object.freeze({ yaw: (540 - bearing) % 360, east, north, heights: Object.freeze(heights) });
}

function rabbitSchedule(rabbit: Rabbit, fantasyTick: number) {
  if (!Number.isSafeInteger(fantasyTick) || fantasyTick < 0) throw new RangeError("Expected a non-negative Fantasy tick");
  const second = localSecondOfDay(fantasyTick, rabbit.position.lon) + digest(rabbit.code) % 601 - 300;
  return { second, window: FORAGE_WINDOWS.find(([from, to]) => second >= from && second < to) };
}

export function rabbitActionAt(rabbit: Rabbit, fantasyTick: number): "rest" | "forage" {
  return rabbitSchedule(rabbit, fantasyTick).window ? "forage" : "rest";
}

export type RabbitState = Readonly<{
  position: Readonly<CanonicalPosition>; action: "rest" | "forage";
  travel: "outbound" | "returning" | null; yaw: number;
}>;

/** Simulation-time position is replayable with no camera, accumulated render
 * delta or saved cursor. Move only along the SEED-proven route; interpolated
 * ground heights use its adjacent canonical samples, not a mesh raycast. */
export function rabbitStateAt(rabbit: Rabbit, fantasyTick: number): RabbitState {
  const { second, window } = rabbitSchedule(rabbit, fantasyTick), path = rabbit.foragePath,
    yaw = digest(`${rabbit.code}/HEADING`) % 360;
  if (!window || !path) return { position: rabbit.position, action: window ? "forage" : "rest", travel: null, yaw };
  const outward = second - window[0], remaining = window[1] - second,
    travel = outward < FORAGE_TRAVEL_SECONDS ? "outbound" : remaining <= FORAGE_TRAVEL_SECONDS ? "returning" : null,
    f = Math.min(outward, remaining, FORAGE_TRAVEL_SECONDS) / FORAGE_TRAVEL_SECONDS,
    step = f * FORAGE_STEPS, lo = Math.min(FORAGE_STEPS - 1, Math.floor(step)), part = step - lo,
    p = enuToPosition({ east: path.east * f, north: path.north * f, up: 0 }, rabbit.position),
    elevation = path.heights[lo] * (1 - part) + path.heights[lo + 1] * part;
  return { position: f > 0 ? { lon: p.lon, lat: p.lat, elevation } : rabbit.position,
    action: "forage", travel, yaw: travel === "returning" ? (path.yaw + 180) % 360 : path.yaw };
}
