import type { TerrainClass } from "./climate.ts";
import { localDayIndex, localSecondOfDay } from "./clock.ts";
import {livingWindowPhase} from "./living-schedule-window.ts";
import { sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { SOURCE_PRESENTATION_POLE_DISTANCE, SOURCE_PRESENTATION_WIDTH, sourceToLonLat, wrapSourceX } from "./planet.ts";

type Point = Readonly<{ x: number; z: number }>;
export type WolfHabitat = Readonly<{ id: string; centre: Point; terrain: TerrainClass }>;
export type WolfTerritory = Readonly<{ id: string; habitatId: string; centre: Point; bearing: number; distanceM: number; packSize: number }>;
type Ground = Readonly<{ terrain: TerrainClass; elevation: number; grade: number; openCountry: boolean }>;
export type WolfGround = Readonly<{
  at: (p: Point) => Ground | null;
  /** Full swept dry/unreserved coverage including actual obstacles; not point samples. */
  certifies: (from: Point, to: Point, radiusM: number) => boolean;
}>;
type Node = Point & Readonly<{ elevation: number }>;
type Wolf = Readonly<{ code: string; lane: readonly Node[]; delay: number }>;
export type WildWolfPack = Readonly<{
  code: string; territoryId: string; lon: number; bearing: number; distanceM: number; members: readonly Wolf[];
}>;

const starts = { dawn: 5 * 3600 + 1800, dusk: 17 * 3600 + 1800 } as const;
export const WOLF_WALK_MPS = 1.65, WOLF_WATCH_TICKS = 12;
const separationM = 1.8;
export const WOLF_ROUTE_RADIUS_M = .65;
const maxGrade = Math.tan(22 * Math.PI / 180);
const coreHabitat = new Set<TerrainClass>(["temperate-forest", "conifer-forest", "dry-woodland"]);
const routeHabitat = new Set<TerrainClass>([...coreHabitat, "grassland", "highland"]);
export const wolfWoodlandHabitat = (terrain: TerrainClass) => coreHabitat.has(terrain);

function digest(s: string) {
  let n = 2166136261;
  for (let i = 0; i < s.length; i++) n = Math.imul(n ^ s.charCodeAt(i), 16777619);
  return n >>> 0;
}
function valid(p: Point) {
  return p.x >= -SOURCE_PRESENTATION_WIDTH / 2 && p.x < SOURCE_PRESENTATION_WIDTH / 2
    && Math.abs(p.z) < SOURCE_PRESENTATION_POLE_DISTANCE;
}

/** Accept a valid declared territory and its one assigned corridor. No inferred
 * den, camera-dependent pack, or search over alternate world locations. */
export function resolveWildWolfPack(habitat: WolfHabitat, territory: WolfTerritory | null, ground: WolfGround,
  seed: string, generation: string): WildWolfPack | null {
  if (!territory || !seed || !generation || !habitat.id || !territory.id || territory.habitatId !== habitat.id
    || !valid(habitat.centre) || territory.centre.x !== habitat.centre.x || territory.centre.z !== habitat.centre.z
    || !coreHabitat.has(habitat.terrain) || !Number.isFinite(territory.bearing) || Math.abs(territory.bearing) > 2 * Math.PI
    || !(territory.distanceM >= 12 && territory.distanceM <= 48) || !Number.isInteger(territory.packSize)
    || territory.packSize < 2 || territory.packSize > 5) return null;
  const centre = ground.at(habitat.centre);
  if (!centre?.openCountry || centre.terrain !== habitat.terrain || !Number.isFinite(centre.elevation)
    || !(centre.grade >= 0 && centre.grade <= maxGrade)) return null;
  const { x, z } = habitat.centre, scale = sourceUnitsPerMetreAt(z);
  const { bearing, distanceM, packSize } = territory;
  const s = Math.sin(bearing), c = Math.cos(bearing), n = Math.ceil(distanceM * 2), stepM = distanceM / n;
  const code = [seed, generation, habitat.id, territory.id, "WILD-WOLF"].map(encodeURIComponent).join("/");
  const wolves: Wolf[] = [];
  for (let i = 0; i < packSize; i++) {
    // The lead lane is central. Other wolves take alternating flank lanes.
    // Their parallel tracks stay separated even during the staggered turn.
    const side = Math.ceil(i / 2) * (i % 2 ? -1 : 1) * separationM;
    const lane: Node[] = [];
    const id = `${code}/${i + 1}`, delay = i ? i * 2 + digest(id) % 2 : 0;
    for (let j = 0; j <= n; j++) {
      const forward = j * stepM;
      const pt = { x: wrapSourceX(x + (side * c + forward * s) * scale.x),
        z: z + (side * s - forward * c) * scale.z };
      if (!valid(pt)) return null;
      const at = ground.at(pt), prev = lane.at(-1);
      if (!at?.openCountry || !routeHabitat.has(at.terrain) || (j === 0 && !coreHabitat.has(at.terrain))
        || !Number.isFinite(at.elevation) || !(at.grade >= 0 && at.grade <= maxGrade)
        || (prev && (Math.abs(at.elevation - prev.elevation) > maxGrade * stepM
          || !ground.certifies(prev, pt, WOLF_ROUTE_RADIUS_M)))) return null;
      lane.push(Object.freeze({ ...pt, elevation: at.elevation }));
    }
    wolves.push(Object.freeze({ code: id, delay, lane: Object.freeze(lane) }));
  }
  return Object.freeze({ code, territoryId: territory.id, lon: sourceToLonLat(x, z).lon, bearing,
    distanceM, members: Object.freeze(wolves) });
}

export function wolfPatrolStart(pack: WildWolfPack, day: number, window: keyof typeof starts) {
  return starts[window] + digest(`${pack.code}/PATROL/${day}/${window}`) % 180;
}
export const wolfPatrolLegSeconds = (pack: Pick<WildWolfPack, "distanceM">) => Math.ceil(pack.distanceM / WOLF_WALK_MPS);

/** Interpolate within the same certified polyline used by patrol and pursuit. */
export function wolfLanePointAt(lane: readonly Node[], fraction: number): Node {
  const index = fraction * (lane.length - 1), i = Math.min(Math.floor(index), lane.length - 2), mix = index - i;
  const a = lane[i], b = lane[i + 1];
  return mix === 0 ? a : mix === 1 ? b : {
    x: wrapSourceX(a.x + wrapSourceX(b.x - a.x) * mix), z: a.z + (b.z - a.z) * mix,
    elevation: a.elevation + (b.elevation - a.elevation) * mix,
  };
}

/** Order-independent analytical Simulation state. A caller can omit all meshes
 * offscreen without changing a single wildlife fact. */
export function wildWolfPackAt(pack: WildWolfPack, tick: number) {
  if (!Number.isSafeInteger(tick) || tick < 0) throw new RangeError("Expected a non-negative Fantasy tick");
  const second = localSecondOfDay(tick, pack.lon), day = localDayIndex(tick, pack.lon);
  const window = second < starts.dusk ? "dawn" : "dusk";
  const start = wolfPatrolStart(pack, day, window), leg = wolfPatrolLegSeconds(pack);
  return pack.members.map(wolf => {
    const t = second - start - wolf.delay;
    let f = 0, action: "rest" | "roam" | "watch" | "return" = "rest";
    const phase=livingWindowPhase(t,leg,WOLF_WATCH_TICKS);
    if (phase === "outbound") { action = "roam"; f = t / leg; }
    else if (phase === "dwell") { action = "watch"; f = 1; }
    else if (phase === "returning") {
      action = "return"; f = (2 * leg + WOLF_WATCH_TICKS - t) / leg;
    }
    const p = wolfLanePointAt(wolf.lane, f);
    const angle = pack.bearing + (action === "return" ? Math.PI : 0);
    return { code: wolf.code, territoryId: pack.territoryId, action, position: { ...sourceToLonLat(p.x, p.z), elevation: p.elevation },
      bearing: Math.atan2(Math.sin(angle), Math.cos(angle)) };
  });
}
