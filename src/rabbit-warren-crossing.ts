import { localDayIndex, localSecondOfDay } from "./clock.ts";
import { enuToPosition, positionToEnu, type CanonicalPosition } from "./planet.ts";
import { RABBIT_THROAT_STEPS, type RabbitEntrance } from "./rabbit-warren-entrance.ts";

// At the same 32 Fantasy seconds per metre as the proved forage motion.
const CROSS_SECONDS = 88;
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
    free = start + CROSS_SECONDS;
    return { ...request, start, end: free };
  });
}

export function rabbitCrossingsForDay(entrance: RabbitEntrance, day: number): readonly Crossing[] {
  const requests: CrossingRequest[] = [];
  for (const { rabbitCode } of entrance.approaches) {
    for (const window of OUTINGS) {
      const key = `${entrance.code}/${day}/${window}/${rabbitCode}`;
      if (digest(`${key}/STAY`) % 5 === 0) continue;
      const due = window + digest(`${key}/EXIT`) % 181;
      // Long enough that no return precedes its exit even if all 5 queue.
      const home = window + 780 + digest(`${key}/RETURN`) % 1201;
      requests.push({ rabbitCode, direction: "exit", due }, { rabbitCode, direction: "return", due: home });
    }
  }
  return reserveRabbitCrossings(requests);
}

export type RabbitEntranceState = Readonly<{
  rabbitCode: string;
  phase: "inside" | "exiting" | "linger" | "waiting" | "returning";
  position: CanonicalPosition | null;
  bearing: number;
  tucked: boolean;
}>;

function along(points: readonly CanonicalPosition[], fraction: number, returning: boolean) {
  const n = points.length - 1, step = fraction * n, i = Math.min(n - 1, Math.floor(step)), mix = step - i;
  const a = points[i], b = points[i + 1];
  const { east, north } = positionToEnu(b, a),
    p = mix === 0 ? a : mix === 1 ? b : enuToPosition({ east: east * mix, north: north * mix, up: 0 }, a);
  return { position: { lon: p.lon, lat: p.lat, elevation: a.elevation + (b.elevation - a.elevation) * mix },
    bearing: (Math.atan2(east, north) * 180 / Math.PI + (returning ? 540 : 360)) % 360,
    tucked: step <= RABBIT_THROAT_STEPS + 2 };

}

/** Evaluate any Fantasy tick directly. Offscreen time is not replayed from
 * a previous frame, and an inside rabbit has no above-ground position. */
export function rabbitEntranceStatesAt(entrance: RabbitEntrance, fantasyTick: number): readonly RabbitEntranceState[] {
  if (!Number.isSafeInteger(fantasyTick) || fantasyTick < 0) throw new RangeError("Expected a non-negative Fantasy tick");
  const lon = entrance.mouth.lon, second = localSecondOfDay(fantasyTick, lon),
    crossings = rabbitCrossingsForDay(entrance, localDayIndex(fantasyTick, lon));
  return [...entrance.approaches].sort((a, b) => a.rabbitCode < b.rabbitCode ? -1 : a.rabbitCode > b.rabbitCode ? 1 : 0)
    .map(({ rabbitCode, points }) => {
      const route = [...entrance.throat, ...points];
      const events = crossings.filter(c => c.rabbitCode === rabbitCode);
      for (let i = 0; i < events.length; i += 2) {
        const exit = events[i], home = events[i + 1];
        if (second < exit.start || second >= home.end) continue;
        if (second < exit.end)
          return { rabbitCode, phase: "exiting", ...along(route, (second - exit.start) / CROSS_SECONDS, false) };
        if (second < home.start)
          return { rabbitCode, phase: second >= home.due ? "waiting" : "linger", position: points[points.length - 1], bearing: entrance.bearing, tucked: false };
        return { rabbitCode, phase: "returning", ...along(route, (home.end - second) / CROSS_SECONDS, true) };
      }
      return { rabbitCode, phase: "inside", position: null, bearing: entrance.bearing, tucked: false };
    });
}
