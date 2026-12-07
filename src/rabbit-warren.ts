import { localSecondOfDay } from "./clock.ts";
import type { TerrainClass } from "./climate.ts";
import { canonicalCell, cubeFaceToUnit, enuToPosition, greatCircleDistance, positionToEnu, unitToLonLat, type CanonicalPosition, type LonLat } from "./planet.ts";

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
const FORAGE_REACH_M = 7.5;
const FORAGE_SAMPLE_M = .25;
const FORAGE_STEPS = FORAGE_REACH_M / FORAGE_SAMPLE_M;
const MIN_SAFE_REACH_M = .75;
const RABBIT_CLEARANCE_M = .7;
const CANDIDATE_TURN_DEGREES = [0, 40, -40, 95, -95] as const;
export type ForagePath = Readonly<{ yaw: number; east: number; north: number; heights: readonly number[]; travelSeconds: number }>;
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
    if (rabbits.length === 3) {
      const routed: Rabbit[] = [];
      for (const rabbit of rabbits) {
        const others = rabbits.filter(other => other !== rabbit),
          foragePath = proveForagePath(rabbit, cell.id, seed, generation, sample, others, routed);
        routed.push(foragePath ? Object.freeze({ ...rabbit, foragePath }) : rabbit);
      }
      return Object.freeze({ code, territory: cell.id, rabbits: Object.freeze(routed) });
    }
  }
  return null;
}

type XZ = readonly [number, number];
function pointToSegment(x: number, z: number, [ax, az]: XZ, [bx, bz]: XZ) {
  const dx = bx - ax, dz = bz - az, lengthSquared = dx * dx + dz * dz,
    along = lengthSquared ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lengthSquared)) : 0;
  return Math.hypot(x - ax - dx * along, z - az - dz * along);
}

type Lane = readonly [XZ, XZ];

function rabbitOffset(origin: CanonicalPosition, p: CanonicalPosition): XZ {
  const point = positionToEnu(p, origin);
  return [point.east, point.north];
}

function traceRabbitBearing(origin: CanonicalPosition, territory: string, seed: string, generation: string,
  sample: (point: LonLat) => RabbitSite, reserved: readonly Lane[], clearance: number,
  bearing: number, secondsPerMetre: number): ForagePath {
  const rad = bearing * Math.PI / 180, eastM = Math.sin(rad), northM = Math.cos(rad),
    heights = [origin.elevation];
  for (let step = 1; step <= FORAGE_STEPS; step++) {
    const east = eastM * FORAGE_SAMPLE_M * step, north = northM * FORAGE_SAMPLE_M * step,
      p = enuToPosition({ east, north, up: 0 }, origin);
    if (reserved.some(([a, b]) => pointToSegment(east, north, a, b) < clearance) ||
        canonicalCell(p.lon, p.lat, RABBIT_TERRITORY_LEVEL, seed, generation).id !== territory) break;
    const site = sample(p);
    if (!isRabbitHabitat(site) || Math.abs(site.elevation - heights[step - 1]) > MAX_GRADIENT * FORAGE_SAMPLE_M) break;
    heights.push(site.elevation);
  }
  const distance = (heights.length - 1) * FORAGE_SAMPLE_M;
  return Object.freeze({ yaw: (540 - bearing) % 360, east: eastM * distance, north: northM * distance,
    heights: Object.freeze(heights), travelSeconds: Math.round(secondsPerMetre * distance) });
}

/** Try a bounded sequence of directions and keep the longest legal prefix.
 * Reserve other rabbits' anchors and earlier certified paths. The clearance
 * includes a margin for the gap between each pair of samples. */
export function proveForagePath(rabbit: Rabbit, territory: string, seed: string, generation: string,
  sample: (point: LonLat) => RabbitSite, others: readonly Rabbit[], routed: readonly Rabbit[],
  group?: { bearing: number; lanes: readonly (readonly CanonicalPosition[])[] }): ForagePath | undefined {
  const base = group?.bearing ?? digest(`${rabbit.code}/FORAGE`) % 360,
    at = (p: CanonicalPosition) => rabbitOffset(rabbit.position, p),
    reserved: Lane[] = others.map(other => {
      const start = at(other.position), previous = routed.find(member => member.code === other.code)?.foragePath;
      return [start, previous ? at(enuToPosition({ east: previous.east, north: previous.north, up: 0 }, other.position)) : start];
    });
  for (const lane of group?.lanes ?? []) {
    for (let i = 1; i < lane.length; i++) reserved.push([at(lane[i - 1]), at(lane[i])]);
  }
  const clearance = RABBIT_CLEARANCE_M + (group ? FORAGE_SAMPLE_M / 2 : 0);
  let best: ForagePath | undefined;
  for (const turn of CANDIDATE_TURN_DEGREES) {
    const path = traceRabbitBearing(rabbit.position, territory, seed, generation, sample, reserved, clearance,
      (base + turn + 360) % 360, 32);
    const reach = (path.heights.length - 1) * FORAGE_SAMPLE_M;
    if (reach >= MIN_SAFE_REACH_M && (!best || path.heights.length > best.heights.length)) best = path;
    if (reach === FORAGE_REACH_M) break;
  }
  return best;
}

const RETREAT_REACH_MIN_M = 3;

export type RabbitRetreat = Readonly<{ kind: "away" | "lateral"; path: ForagePath }>
  | Readonly<{ kind: "hold"; path: null }>;

/** Given a proven encounter direction, try a useful directly-away run first.
 * Otherwise choose the longest legal forward/lateral detour; never turn back
 * toward the source or jump past a failed sample. Occupied approaches and
 * reservations are passed in world coordinates by the authoritative caller. */
export function proveRabbitRetreat(origin: CanonicalPosition, awayEast: number, awayNorth: number,
  territory: string, seed: string, generation: string, sample: (point: LonLat) => RabbitSite,
  occupied: readonly (readonly CanonicalPosition[])[] = []): RabbitRetreat {
  const hold = { kind: "hold", path: null } as const;
  if (!Number.isFinite(awayEast) || !Number.isFinite(awayNorth) || (!awayEast && !awayNorth) ||
      !isRabbitHabitat(sample(origin)) ||
      canonicalCell(origin.lon, origin.lat, RABBIT_TERRITORY_LEVEL, seed, generation).id !== territory)
    return hold;
  const base = (Math.atan2(awayEast, awayNorth) * 180 / Math.PI + 360) % 360,
    rightFirst = digest(`${territory}/RETREAT_SIDE`) % 2 === 0 ? 1 : -1,
    reserved: Lane[] = [];
  for (const lane of occupied) {
    for (let i = 0; i < lane.length; i++) {
      const point = rabbitOffset(origin, lane[i]);
      reserved.push([i === 0 ? point : rabbitOffset(origin, lane[i - 1]), point]);
    }
  }
  const clearance = RABBIT_CLEARANCE_M + FORAGE_SAMPLE_M / 2;
  if (reserved.some(([a, b]) => pointToSegment(0, 0, a, b) < clearance)) return hold;
  const trace = (turn: number) => traceRabbitBearing(origin, territory, seed, generation, sample, reserved,
    clearance, (base + turn + 360) % 360, 12),
    canRun = (path: ForagePath) => (path.heights.length - 1) * FORAGE_SAMPLE_M >= RETREAT_REACH_MIN_M,
    direct = trace(0);
  if (canRun(direct)) return { kind: "away", path: direct };
  let alternate: ForagePath | null = null;
  for (const turn of [45 * rightFirst, -45 * rightFirst, 90 * rightFirst, -90 * rightFirst]) {
    const path = trace(turn);
    if (canRun(path) && (!alternate || path.heights.length > alternate.heights.length)) alternate = path;
    if ((path.heights.length - 1) * FORAGE_SAMPLE_M === FORAGE_REACH_M) break;
  }
  return alternate ? { kind: "lateral", path: alternate } : hold;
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
    duration = path.travelSeconds, steps = path.heights.length - 1,
    travel = outward < duration ? "outbound" : remaining <= duration ? "returning" : null,
    f = Math.min(outward, remaining, duration) / duration,
    step = f * steps, lo = Math.min(steps - 1, Math.floor(step)), part = step - lo,
    p = enuToPosition({ east: path.east * f, north: path.north * f, up: 0 }, rabbit.position),
    elevation = path.heights[lo] * (1 - part) + path.heights[lo + 1] * part;
  return { position: f > 0 ? { lon: p.lon, lat: p.lat, elevation } : rabbit.position,
    action: "forage", travel, yaw: travel === "returning" ? (path.yaw + 180) % 360 : path.yaw };
}
