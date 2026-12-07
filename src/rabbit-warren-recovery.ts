import { FANTASY_DAY_SECONDS, localDayIndex, localSecondOfDay } from "./clock.ts";
import type { CanonicalPosition, LonLat } from "./planet.ts";
import { isRabbitHabitat, type RabbitSite } from "./rabbit-warren.ts";
import type { RabbitEntrance } from "./rabbit-warren-entrance.ts";
import {
  positionOnRabbitGroundPath, positionOnRabbitPassage, rabbitCrossingsForDay, RABBIT_CROSS_SECONDS,
} from "./rabbit-warren-crossing.ts";
import { warrenRetreatStateAt, type WarrenRetreat } from "./rabbit-warren-retreat.ts";

type Slot = Readonly<{ start: number; end: number }>;
type WarrenRecovery = Readonly<{
  eventCode: string;
  walkStart: number;
  atLanding: number;
  crossing: Slot;
  passage: readonly CanonicalPosition[];
}>;

/** One-event pilot: resume from the exact protected route back to this
 * member's own landing. If they fled from elsewhere or the corridor is no
 * longer valid at the confirmed safe time, leave the prior hold unchanged. */
export function planWarrenRecovery(
  event: WarrenRetreat, entrance: RabbitEntrance, safeTick: number,
  sample: (p: LonLat) => RabbitSite, reserved: readonly Slot[] = [],
): WarrenRecovery | null {
  if (!Number.isSafeInteger(safeTick) || safeTick < 0 ||
      event.code !== JSON.stringify([entrance.code, "RETREAT", event.rabbitCode, event.residentCode, event.applyTick])) return null;
  const member = entrance.approaches.find(m => m.rabbitCode === event.rabbitCode),
    landing = member?.points.at(-1);
  if (!member || !landing || landing.lon !== event.origin.lon || landing.lat !== event.origin.lat ||
      landing.elevation !== event.origin.elevation) return null;
  const path = event.route.path, duration = path?.travelSeconds ?? 0;
  const usable = (point: CanonicalPosition) => {
    const site = sample(point);
    return isRabbitHabitat(site) && Math.abs(site.elevation - point.elevation) < .01;
  };
  if (!member.points.every(usable)) return null;
  if (path) {
    for (let i = 0; i < path.heights.length; i++)
      if (!usable(positionOnRabbitGroundPath(path, event.origin, i / (path.heights.length - 1)))) return null;
  }
  const walkStart = Math.max(safeTick, event.applyTick + duration), atLanding = walkStart + duration,
    lon = entrance.mouth.lon, day = localDayIndex(atLanding, lon),
    midnight = atLanding - localSecondOfDay(atLanding, lon), deadline = midnight + 2 * FANTASY_DAY_SECONDS;
  if (!Number.isSafeInteger(atLanding)) return null;
  // localDayIndex is an absolute calendar day, not an index from this
  // campaign's epoch. Anchor slot offsets to the actual tick of midnight.
  const stock = [0, 1].flatMap(i => rabbitCrossingsForDay(entrance, day + i).map(c =>
    ({ start: midnight + i * FANTASY_DAY_SECONDS + c.start, end: midnight + i * FANTASY_DAY_SECONDS + c.end })));
  if (reserved.some(s => !Number.isSafeInteger(s.start) || !Number.isSafeInteger(s.end) || s.end <= s.start))
    return null;
  const occupied = [...stock, ...reserved].sort((a, b) => a.start - b.start || a.end - b.end);
  let start = atLanding;
  for (const slot of occupied) {
    if (start + RABBIT_CROSS_SECONDS <= slot.start) break;
    if (start < slot.end) start = slot.end;
  }
  const end = start + RABBIT_CROSS_SECONDS;
  if (end > deadline) return null;
  return { eventCode: event.code, walkStart, atLanding, crossing: { start, end }, passage: [...entrance.throat, ...member.points] };
}

/** A recovery never teleports to the old stock route. Before rejoining, use
 * the active override; after the reserved entrance motion the agent is inside.
 * The authority, not this reader, decides when a future scheduled outing resumes. */
export function warrenRecoveryStateAt(event: WarrenRetreat, recovery: WarrenRecovery, tick: number) {
  if (!Number.isSafeInteger(tick) || tick < 0) throw new RangeError("Expected a non-negative Fantasy tick");
  if (recovery.eventCode !== event.code || tick < recovery.walkStart) return warrenRetreatStateAt(event, tick);
  const base = { rabbitCode: event.rabbitCode, eventCode: event.code };
  if (tick >= recovery.crossing.end) return { ...base, position: null, bearing: event.bearing, tucked: false, phase: "inside" as const };
  if (tick >= recovery.crossing.start) return { ...base,
    ...positionOnRabbitPassage(recovery.passage, (recovery.crossing.end - tick) / RABBIT_CROSS_SECONDS, true), phase: "returning" as const };
  const path = event.route.path;
  return { ...base, tucked: false, bearing: path ? (720 - path.yaw) % 360 : event.bearing,
    position: tick < recovery.atLanding && path
      ? positionOnRabbitGroundPath(path, event.origin, (recovery.atLanding - tick) / path.travelSeconds) : event.origin,
    phase: tick < recovery.atLanding ? "rejoining" as const : "waiting" as const };
}
