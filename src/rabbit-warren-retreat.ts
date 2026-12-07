import type { FaunaApproach } from "./fauna-approach.ts";
import type { CanonicalPosition, LonLat } from "./planet.ts";
import type { RabbitEntrance } from "./rabbit-warren-entrance.ts";
import { positionOnRabbitGroundPath, rabbitEntranceStatesAt } from "./rabbit-warren-crossing.ts";
import { proveRabbitRetreat, type RabbitRetreat, type RabbitSite } from "./rabbit-warren.ts";

export type WarrenRetreat = Readonly<{
  code: string;
  rabbitCode: string;
  residentCode: string;
  entryTick: number;
  applyTick: number;
  origin: CanonicalPosition;
  bearing: number;
  route: RabbitRetreat;
}>;

/** Translate a proved approach into a canonical pilot event. The caller must
 * supply an eligible outdoor resident's swept contact at this particular warren,
 * plus any current campaign reservations and terrain. Never re-sample the
 * trigger at applyTick: the resident can already be outside the trigger radius. */
export function planWarrenRetreat(
  entrance: RabbitEntrance, rabbitCode: string, residentCode: string, contact: FaunaApproach,
  world: Readonly<{ territory: string; seed: string; generation: string; sample: (p: LonLat) => RabbitSite }>,
  extraOccupied: readonly (readonly CanonicalPosition[])[] = [],
): WarrenRetreat | null {
  const applyTick = Math.ceil(contact.tick);
  if (!residentCode || !Number.isSafeInteger(applyTick) || contact.tick < 0) return null;
  const state = rabbitEntranceStatesAt(entrance, applyTick).find(s => s.rabbitCode === rabbitCode);
  if (!state?.position || state.tucked ||
      state.phase === "exiting" || state.phase === "returning") return null;
  const occupied = [...extraOccupied];
  for (const member of entrance.approaches) {
    if (member.rabbitCode === rabbitCode) continue;
    occupied.push(member.points);
    if (member.forage) {
      const landing = member.points[member.points.length - 1];
      occupied.push([landing, positionOnRabbitGroundPath(member.forage, landing, 1)]);
    }
  }
  const origin = Object.freeze({ ...state.position }),
    route = proveRabbitRetreat(origin, contact.awayEast, contact.awayNorth,
      world.territory, world.seed, world.generation, world.sample, occupied);
  return Object.freeze({ code: JSON.stringify([entrance.code, "RETREAT", rabbitCode, residentCode, applyTick]),
    rabbitCode, residentCode, entryTick: contact.tick, applyTick, origin, bearing: state.bearing, route });
}

/** Read this member's active override directly at an authoritative integer tick.
 * On arrival, hold at the certified endpoint. The stock warren schedule cannot
 * be restored until another decision certifies a rejoin and any mouth slot.
 * Other members' original reservations are not changed by this projection. */
export function warrenRetreatStateAt(event: WarrenRetreat, tick: number) {
  if (!Number.isSafeInteger(tick) || tick < 0) throw new RangeError("Expected a non-negative Fantasy tick");
  if (tick < event.applyTick) return null;
  const path = event.route.path, elapsed = tick - event.applyTick,
    fleeing = !!path && elapsed < path.travelSeconds;
  return { rabbitCode: event.rabbitCode, eventCode: event.code,
    position: path ? positionOnRabbitGroundPath(path, event.origin, Math.min(1, elapsed / path.travelSeconds)) : event.origin,
    bearing: path ? (540 - path.yaw) % 360 : event.bearing,
    phase: fleeing ? "fleeing" as const : "retreat-hold" as const };
}
