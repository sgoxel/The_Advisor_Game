import { localDayIndex, localSecondOfDay } from "./clock.ts";
import { enuToPosition, positionToEnu, type CanonicalPosition } from "./planet.ts";
import type { ForagePath } from "./rabbit-warren.ts";
import { RABBIT_THROAT_STEPS, type RabbitEntrance } from "./rabbit-warren-entrance.ts";

// At the same 32 Fantasy seconds per metre as the proved forage motion.
export const RABBIT_CROSS_SECONDS = 88;
const OUTINGS = [5 * 3600, 16 * 3600] as const;
type Direction = "exit" | "return";
type CrossingRequest = Readonly<{ rabbitCode: string; direction: Direction; due: number }>;
type Crossing = Readonly<CrossingRequest & { start: number; end: number }>;

function digest(value: string) {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) h = Math.imul(h ^ value.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Reserve the throat and the whole 2 m fan for one mover. Its rays converge close to the
 * mouth even though their waiting positions are well separated. The input
 * represents due Fantasy seconds (not rendered frames). */
export function reserveRabbitCrossings(requests: readonly CrossingRequest[]): readonly Crossing[] {
  const ordered = [...requests].sort((a, b) => a.due - b.due ||
    (a.rabbitCode < b.rabbitCode ? -1 : a.rabbitCode > b.rabbitCode ? 1 : 0) ||
    Number(a.direction === "return") - Number(b.direction === "return"));
  let free = -Infinity;
  return ordered.map(request => {
    const start = Math.max(free, request.due);
    free = start + RABBIT_CROSS_SECONDS;
    return { ...request, start, end: free };
  });
}

type Outing = Readonly<{ rabbitCode: string; depart: number; preferredReturn: number; outsideSeconds: number }>;

export function reserveRabbitOutings(outings: readonly Outing[]): readonly Crossing[] {
  const planned = [...outings].sort((a, b) => a.depart - b.depart ||
    (a.rabbitCode < b.rabbitCode ? -1 : a.rabbitCode > b.rabbitCode ? 1 : 0));
  const exits = reserveRabbitCrossings(planned.map(o => ({ rabbitCode: o.rabbitCode, direction: "exit", due: o.depart })));
  const returns = planned.map((o, i): CrossingRequest => ({ rabbitCode: o.rabbitCode, direction: "return",
    due: Math.max(o.preferredReturn, exits[i].end + o.outsideSeconds) }));
  // The two outings are separated by hours, and all exit reservations for
  // one outing end before its earliest preferred return.
  return reserveRabbitCrossings([...exits, ...returns]);
}

function lingerFor(rabbitCode: string, day: number, window: number) {
  return 22 + digest(`${rabbitCode}/${day}/${window}/LINGER`) % 111;
}

export function rabbitCrossingsForDay(entrance: RabbitEntrance, day: number): readonly Crossing[] {
  const outings: Outing[] = [];
  for (const { rabbitCode, forage } of entrance.approaches) {
    for (const window of OUTINGS) {
      const key = `${entrance.code}/${day}/${window}/${rabbitCode}`;
      if (digest(`${key}/STAY`) % 5 === 0) continue;
      const depart = window + digest(`${key}/EXIT`) % 181,
        preferredReturn = window + 780 + digest(`${key}/RETURN`) % 1201,
        feed = 100 + digest(`${key}/FEED`) % 301;
      outings.push({ rabbitCode, depart, preferredReturn, outsideSeconds: forage ?
        lingerFor(rabbitCode, day, window) + 2 * forage.travelSeconds + feed : 0 });
    }
  }
  return reserveRabbitOutings(outings);
}

export type RabbitEntranceState = Readonly<{
  rabbitCode: string;
  phase: "inside" | "exiting" | "linger" | "forage-outbound" | "feeding" | "forage-inbound" | "waiting" | "returning";
  position: CanonicalPosition | null;
  bearing: number;
  tucked: boolean;
  forageStride?: Readonly<{ elapsed: number; duration: number }>;
}>;

export function positionOnRabbitPassage(points: readonly CanonicalPosition[], fraction: number, returning: boolean) {
  const n = points.length - 1, step = fraction * n, i = Math.min(n - 1, Math.floor(step)), mix = step - i;
  const a = points[i], b = points[i + 1];
  const { east, north } = positionToEnu(b, a),
    p = mix === 0 ? a : mix === 1 ? b : enuToPosition({ east: east * mix, north: north * mix, up: 0 }, a);
  return { position: { lon: p.lon, lat: p.lat, elevation: a.elevation + (b.elevation - a.elevation) * mix },
    bearing: (Math.atan2(east, north) * 180 / Math.PI + (returning ? 540 : 360)) % 360,
    tucked: step <= RABBIT_THROAT_STEPS + 2 };

}

export function positionOnRabbitGroundPath(path: ForagePath, landing: CanonicalPosition, fraction: number) {
  if (fraction === 0) return landing;
  const step = fraction * (path.heights.length - 1), i = Math.min(path.heights.length - 2, Math.floor(step)),
    mix = step - i, p = enuToPosition({ east: path.east * fraction, north: path.north * fraction, up: 0 }, landing);
  return { lon: p.lon, lat: p.lat, elevation: path.heights[i] * (1 - mix) + path.heights[i + 1] * mix };
}

/** Evaluate any Fantasy tick directly. Offscreen time is not replayed from
 * a previous frame, and an inside rabbit has no above-ground position. */
export function rabbitEntranceStatesAt(entrance: RabbitEntrance, fantasyTick: number): readonly RabbitEntranceState[] {
  if (!Number.isSafeInteger(fantasyTick) || fantasyTick < 0) throw new RangeError("Expected a non-negative Fantasy tick");
  const lon = entrance.mouth.lon, second = localSecondOfDay(fantasyTick, lon),
    day = localDayIndex(fantasyTick, lon), crossings = rabbitCrossingsForDay(entrance, day);
  return [...entrance.approaches].sort((a, b) => a.rabbitCode < b.rabbitCode ? -1 : a.rabbitCode > b.rabbitCode ? 1 : 0)
    .map(({ rabbitCode, points, forage }) => {
      const route = [...entrance.throat, ...points];
      const events = crossings.filter(c => c.rabbitCode === rabbitCode);
      for (let i = 0; i < events.length; i += 2) {
        const exit = events[i], home = events[i + 1];
        if (second < exit.start || second >= home.end) continue;
        if (second < exit.end)
          return { rabbitCode, phase: "exiting", ...positionOnRabbitPassage(route, (second - exit.start) / RABBIT_CROSS_SECONDS, false) };
        if (second < home.start) {
          const landing = points[points.length - 1],
            window = exit.due >= OUTINGS[1] ? OUTINGS[1] : OUTINGS[0],
            begin = exit.end + lingerFor(rabbitCode, day, window);
          if (!forage || second < begin || second >= home.due)
            return { rabbitCode, phase: second >= home.due ? "waiting" : "linger", position: landing, bearing: entrance.bearing, tucked: false };
          const duration = forage.travelSeconds, from = second - begin, remaining = home.due - second,
            phase = from < duration ? "forage-outbound" : remaining <= duration ? "forage-inbound" : "feeding",
            bearing = (540 - forage.yaw + (phase === "forage-inbound" ? 180 : 0)) % 360;
          return { rabbitCode, phase, position: positionOnRabbitGroundPath(forage, landing, Math.min(duration, from, remaining) / duration),
            bearing, tucked: false,
            ...(phase !== "feeding" ? { forageStride: {
              elapsed: phase === "forage-inbound" ? duration - remaining : from, duration,
            } } : {}) };
        }
        return { rabbitCode, phase: "returning", ...positionOnRabbitPassage(route, (home.end - second) / RABBIT_CROSS_SECONDS, true) };
      }
      return { rabbitCode, phase: "inside", position: null, bearing: entrance.bearing, tucked: false };
    });
}
