import {livingWindowPhase} from "./living-schedule-window.ts";
import { localDayIndex, localSecondOfDay } from "./clock.ts";
import type { TerrainClass } from "./climate.ts";
import { CANONICAL_PLANET_RADIUS, canonicalCell, type CanonicalPosition, type LonLat } from "./planet.ts";

const WATER_START_M = 1.6;
export const SWIM_LEG_M = 6;
const LANE_GAP_M = 1.25;
const BANK_SLOPE = Math.tan(8 * Math.PI / 180);
const MIN_SWIM_DEPTH_M = 0.2;
const PERIOD_SECONDS = 120;
export const LEG_SECONDS = 24;
export const DUCK_SWIM_START_TICK = 25;
export const DUCK_RETURN_TICK = 76;
export const DUCK_DABBLE_TICKS = DUCK_RETURN_TICK - DUCK_SWIM_START_TICK - LEG_SECONDS;

export type DuckShore = Readonly<{
  terrain: TerrainClass;
  /** Nonnegative grade (rise/run), supplied by the final surface authority. */
  gradient: number;
  clearOfReservations: boolean;
  water: Readonly<{ kind: "lake"; id: string; surfaceElevation: number; depthM: number }> | null;
}>;

/** A caller-supplied, canonical shoreline anchor, not the focus point. Supply
 * only one designated anchor per water body/cell; this resolver does not
 * discover shoreline anchors, global herds, or domestic ownership. */
export type DuckShoreAnchor = Readonly<{ shore: LonLat; inwardBearing: number; lakeId: string; firstWetOffsetM?: number }>;
type Duck = Readonly<{ code: string; bankward: LonLat }>;
export type WildDuckRaft = Readonly<{
  code: string;
  shore: LonLat;
  inwardBearing: number;
  waterElevation: number;
  firstWetOffsetM: number;
  members: readonly Duck[];
}>;

function digest(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function duckOffset(start: LonLat, bearing: number, m: number): LonLat {
  const a = m / CANONICAL_PLANET_RADIUS,
    lat = Math.asin(Math.sin(start.lat) * Math.cos(a) + Math.cos(start.lat) * Math.sin(a) * Math.cos(bearing)),
    lon = start.lon + Math.atan2(Math.sin(bearing) * Math.sin(a) * Math.cos(start.lat),
      Math.cos(a) - Math.sin(start.lat) * Math.sin(lat));
  return { lon: ((lon + 3 * Math.PI) % (2 * Math.PI)) - Math.PI, lat };
}

function validBank(site: DuckShore): boolean {
  return site.clearOfReservations && site.water === null &&
    (site.terrain === "grassland" || site.terrain === "beach") &&
    Number.isFinite(site.gradient) && site.gradient >= 0 && site.gradient <= BANK_SLOPE;
}

/** Bounded wild-lake pilot: 3–5 wet, parallel lanes backed by a legal bank.
 * Every quarter metre of every lane must belong to the same lake and surface
 * plane. An invalid lane invalidates the whole raft; no partial flock appears. */
export function resolveWildDuckRaft(anchor: DuckShoreAnchor, seed: string, generation: string,
  sample: (point: LonLat) => DuckShore, certifies?: (a:LonLat,b:LonLat)=>boolean): WildDuckRaft | null {
  const { shore, inwardBearing, lakeId, firstWetOffsetM = WATER_START_M } = anchor;
  if (!lakeId || !Number.isFinite(firstWetOffsetM) || firstWetOffsetM < WATER_START_M || firstWetOffsetM > 12 ||
    !Number.isFinite(inwardBearing) || !Number.isFinite(shore.lon) || Math.abs(shore.lon) > Math.PI ||
    !Number.isFinite(shore.lat) || Math.abs(shore.lat) >= Math.PI / 2 || !validBank(sample(shore))) return null;
  const cell = canonicalCell(shore.lon, shore.lat, 12, seed, generation),
    code = `${cell.id}/WILD/ducks/LAKE/${encodeURIComponent(lakeId)}/HERD/0`,
    count = 3 + digest(code + "/SIZE") % 3;
  let waterElevation: number | undefined;
  const members: Duck[] = [];
  for (let i = 0; i < count; i++) {
    const offset = (i - (count - 1) / 2) * LANE_GAP_M,
      bankward = duckOffset(shore, inwardBearing + (offset < 0 ? -1 : 1) * Math.PI / 2, Math.abs(offset));
    if (!validBank(sample(bankward)) || certifies && (!certifies(shore,bankward) ||
      !certifies(bankward,duckOffset(bankward,inwardBearing,firstWetOffsetM+SWIM_LEG_M)))) return null;
    const steps = Math.ceil(SWIM_LEG_M / 0.25);
    for (let j = 0; j <= steps; j++) {
      const site = sample(duckOffset(bankward, inwardBearing, firstWetOffsetM + SWIM_LEG_M * j / steps)),
        w = site.water;
      if (!site.clearOfReservations || !w || w.kind !== "lake" || w.id !== lakeId ||
        (site.terrain !== "lake" && site.terrain !== "beach" && site.terrain !== "grassland") ||
        !Number.isFinite(w.depthM) || w.depthM < MIN_SWIM_DEPTH_M || !Number.isFinite(w.surfaceElevation)) return null;
      waterElevation ??= w.surfaceElevation;
      if (Math.abs(waterElevation - w.surfaceElevation) > 0.005) return null;
    }
    members.push(Object.freeze({ code: `${code}/${i}`, bankward: Object.freeze(bankward) }));
  }
  return Object.freeze({ code, shore: Object.freeze({ ...shore }), inwardBearing, firstWetOffsetM, waterElevation: waterElevation!,
    members: Object.freeze(members) });
}

export type WildDuckState = Readonly<{
  code: string;
  position: Readonly<CanonicalPosition>;
  action: "swim" | "dabble" | "preen";
  bearing: number;
}>;

export function duckSwimCycleAt(raft:WildDuckRaft,code:string,tick:number) {
  const second=localSecondOfDay(tick,raft.shore.lon),day=localDayIndex(tick,raft.shore.lon);
  return (second + digest(`${code}/${day}/SWIM`) % 25) % PERIOD_SECONDS;
}

/** Continuous out-and-back, with a bankward idle phase aligned across each local-day boundary. Query order and camera visibility are not simulation inputs. */
export function wildDucksAt(raft: WildDuckRaft, fantasyTick: number): WildDuckState[] {
  if (!Number.isSafeInteger(fantasyTick) || fantasyTick < 0) throw new RangeError("Expected a non-negative Fantasy tick");
  return raft.members.map(member => {
    const phase=duckSwimCycleAt(raft,member.code,fantasyTick),
      window=livingWindowPhase(phase-DUCK_SWIM_START_TICK,LEG_SECONDS,DUCK_DABBLE_TICKS);
    const [fraction, action] = (window==="outbound" ? [(phase - DUCK_SWIM_START_TICK) / LEG_SECONDS, "swim"] :
      window==="dwell" ? [1, "dabble"] :
      window==="returning" ? [1 - (phase - DUCK_RETURN_TICK) / LEG_SECONDS, "swim"] : [0, "preen"]) as [number, WildDuckState["action"]];
    const point = duckOffset(member.bankward, raft.inwardBearing, raft.firstWetOffsetM + fraction * SWIM_LEG_M);
    const bearing = raft.inwardBearing + (window==="returning" ? Math.PI : 0);
    return { code: member.code, action, bearing, position: { ...point, elevation: raft.waterElevation } };
  });
}

/** A local, metre-scale direction reference, independent of camera and LOD. */
export function duckFacingPoint(state: WildDuckState): LonLat {
  return duckOffset(state.position, state.bearing, 1);
}
