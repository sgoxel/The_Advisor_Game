import { localDayIndex, localSecondOfDay } from "./clock.ts";
import { greatCircleDistance, sourceToLonLat } from "./planet.ts";
import {
  WOLF_ROUTE_RADIUS_M, wildWolfPackAt, wolfLanePointAt, wolfPatrolLegSeconds, wolfPatrolStart,
  type WildWolfPack, type WolfGround,
} from "./wild-wolf-pack.ts";

const rushSeconds = 4, rushMps = 2.25;
const minimumSeparationM = 2.5, routeToleranceM = .35, maxDetectionM = 8;

type WolfState = ReturnType<typeof wildWolfPackAt>[number];
export type WolfPreySample = Readonly<{
  code: string; alive: boolean; eligible: boolean; territoryId: string;
  laneMetres: number; position: WolfState["position"];
}>;
export type WolfChase = Readonly<{
  id: string; packCode: string; leadCode: string; preyCode: string; startTick: number;
}>;

function isTick(tick: number) { return Number.isSafeInteger(tick) && tick >= 0; }
const slotId = (pack: WildWolfPack, day: number, window: string) => `${pack.code}/CHASE/${day}/${window}`;
function checkedStart(pack: WildWolfPack, tick: number) {
  const second = localSecondOfDay(tick, pack.lon), day = localDayIndex(tick, pack.lon);
  const window = second < 17 * 3600 + 1800 ? "dawn" : "dusk";
  const patrol = wolfPatrolStart(pack, day, window);
  return { day, window, scheduled: tick - second + patrol + wolfPatrolLegSeconds(pack) + 1 + patrol % 3 };
}

/** One immutable, non-contact pursuit proposal. The caller supplies a
 * committed, deterministic prey trajectory following the certified lane between
 * ticks over the short window, plus current
 * swept-route evidence. No camera, animal spawning, injury or save writes. */
export function resolveWolfChase(pack: WildWolfPack, decisionTick: number,
  preyAt: (tick: number) => WolfPreySample | null, certifiesNow: WolfGround["certifies"]): WolfChase | null {
  if (!isTick(decisionTick) || !isTick(decisionTick + 2 * rushSeconds)) return null;
  const { day, window, scheduled } = checkedStart(pack, decisionTick);
  if (decisionTick !== scheduled) return null;
  const lead = pack.members[0], length = pack.distanceM;
  const point = (m: number) => wolfLanePointAt(lead.lane, m / length);

  // Certify the *polyline*, including small bends and elevation breakpoints.
  function clear(a: number, b: number) {
    const low = Math.min(a, b), high = Math.max(a, b), width = length / (lead.lane.length - 1);
    let prev = point(low);
    for (let i = Math.floor(low / width) + 1; i * width < high; i++) {
      const next = lead.lane[i];
      if (!certifiesNow(prev, next, WOLF_ROUTE_RADIUS_M)) return false;
      prev = next;
    }
    return certifiesNow(prev, point(high), WOLF_ROUTE_RADIUS_M);
  }

  let preyCode = "", prior = Infinity;
  // Certify both outward and recovery motion in the same snapshot.
  if (!clear(length - rushMps * rushSeconds, length)) return null;
  for (let dt = 0; dt <= rushSeconds; dt++) {
    const p = preyAt(decisionTick + dt), wolfM = length - dt * rushMps;
    if (!p?.alive || !p.eligible || !p.code || p.territoryId !== pack.territoryId
      || pack.members.some(w => w.code === p.code)
      || (dt > 0 && (p.code !== preyCode || prior - p.laneMetres < .25 || prior - p.laneMetres > 5))
      || !(p.laneMetres >= 0 && wolfM - p.laneMetres >= minimumSeparationM)
      || (dt === 0 && wolfM - p.laneMetres > maxDetectionM)) return null;
    const expected = point(p.laneMetres);
    if (!Number.isFinite(p.position.lon) || !Number.isFinite(p.position.lat)
      || !(greatCircleDistance(sourceToLonLat(expected.x, expected.z), p.position) <= routeToleranceM)
      || !(Math.abs(expected.elevation - p.position.elevation) <= .5)) return null;
    if (dt > 0 && !clear(p.laneMetres, prior)) return null;
    prior = p.laneMetres;
    preyCode = p.code;
  }
  // Keep the ID stable even if two competing prey proposals are compared for
  // the same decision slot. Persistence/selection belongs to Simulation.
  return Object.freeze({ id: slotId(pack, day, window), packCode: pack.code,
    leadCode: lead.code, preyCode, startTick: decisionTick });
}

/** Materialize a committed chase record without running the decision again. */
export function wildWolfPackWithChaseAt(pack: WildWolfPack, tick: number, event: WolfChase | null):
  Array<Omit<WolfState, "action"> & { action: WolfState["action"] | "pursue" | "recover" }> {
  const states = wildWolfPackAt(pack, tick);
  if (!event || event.packCode !== pack.code || event.leadCode !== states[0].code) return states;
  const dt = tick - event.startTick;
  if (!isTick(event.startTick) || !(dt >= 0 && dt < 2 * rushSeconds)
    || states[0].action !== "watch" || !event.preyCode) return states;
  const { day, window, scheduled } = checkedStart(pack, event.startTick);
  if (event.startTick !== scheduled || event.id !== slotId(pack, day, window)) return states;
  const fraction = 1 - (dt <= rushSeconds ? dt : 2 * rushSeconds - dt) * rushMps / pack.distanceM;
  const p = wolfLanePointAt(pack.members[0].lane, fraction);
  const angle = pack.bearing + (dt < rushSeconds ? Math.PI : 0);
  return [{ ...states[0], position: { ...sourceToLonLat(p.x, p.z), elevation: p.elevation },
    bearing: Math.atan2(Math.sin(angle), Math.cos(angle)), action: dt < rushSeconds ? "pursue" : "recover" },
    ...states.slice(1)];
}
