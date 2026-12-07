import {
  appendCampaignEvent, createCampaignEvent, validateCampaignEvent,
  type CampaignEvent, type CampaignJournal,
} from "./campaign-journal.ts";
import { sourceToLonLat, greatCircleDistance, wrapSourceX } from "./planet.ts";
import { validRoadObstructionPlan, type RoadObstructionPlan } from "./road-obstruction-plan.ts";
import { transportObstacleFrame, type ResidentJourneyObstruction, type ResidentJourneyObstructionSource } from "./resident-transport-journey.ts";
import type { TransportRoadEdge } from "./transport-network.ts";
import type { FinalSurface } from "./final-surface.ts";
import { finalSurfaceAt } from "./world-core.ts";

type Road = Pick<TransportRoadEdge, "code" | "centerline">;
type Sample = (x: number, z: number) => FinalSurface;
const verifiedIncidents = new WeakMap<ResidentJourneyObstruction, string>();

/** Runtime proof that the current campaign verifier, not a raw caller or
 * saved position, resolved this exact world fact against SEED. */
export function isVerifiedCampaignRoadObstruction(value: ResidentJourneyObstruction, campaignId: string) {
  return verifiedIncidents.get(value) === campaignId;
}

const LOG_LENGTH_M = 2.4, LOG_RADIUS_M = .2, RESIDENT_CLEARANCE_M = .28;

function verifyRoadObstruction(
  event: CampaignEvent, roads: ReadonlyMap<string, Road>, sample: Sample,
): ResidentJourneyObstruction | null {
  if (event.type !== "road-obstruction" || !validateCampaignEvent(event)) return null;
  const plan = JSON.parse(event.detail) as RoadObstructionPlan,
    road = roads.get(event.subject);
  if (!road || road.code !== event.subject || plan.segment + 1 >= road.centerline.length) return null;
  const a = road.centerline[plan.segment], b = road.centerline[plan.segment + 1],
    ratio = plan.stationPermille / 1000,
    dx = wrapSourceX(b.x - a.x), dz = b.z - a.z,
    origin = { x: wrapSourceX(a.x + ratio * dx), z: a.z + ratio * dz },
    lengthM = greatCircleDistance(sourceToLonLat(a.x, a.z), sourceToLonLat(b.x, b.z));
  if (!(lengthM > .5) || !Number.isSafeInteger(event.tick + plan.durationSeconds)) return null;
  const project = transportObstacleFrame(origin), from = project(a), to = project(b),
    east = to.eastM - from.eastM, north = to.northM - from.northM,
    d = Math.hypot(east, north);
  if (!(d > .5)) return null;
  const halfE = -north / d * LOG_LENGTH_M / 2, halfN = east / d * LOG_LENGTH_M / 2;
  // Own the exact road center; reject water and hard exclusions throughout
  // the footprint. Coordinates are derived from the current canonical road.
  const centre = sample(origin.x, origin.z);
  if (centre.traversal !== "road" || centre.groundMaterialOwnerId !== road.code ||
      !centre.contributingModifierIds.includes(road.code)) return null;
  for (let i = -2; i <= 2; i++) {
    const point = project.unproject({ eastM: halfE * i / 2, northM: halfN * i / 2 }),
      surface = sample(point.x, point.z);
    if (!surface.walkable || surface.water.kind !== "none" ||
        !Number.isFinite(surface.surfaceHeight) || surface.traversal === "blocked") return null;
  }
  const verified = Object.freeze({ origin: Object.freeze(origin), clearanceM: RESIDENT_CLEARANCE_M, roadCode: road.code,
    persistedSeparately: true as const,
    fact: Object.freeze({ id: event.id, activeFrom: event.tick, activeUntil: event.tick + plan.durationSeconds,
      footprint: Object.freeze({
        a: Object.freeze({ eastM: -halfE, northM: -halfN }),
        b: Object.freeze({ eastM: halfE, northM: halfN }), radiusM: LOG_RADIUS_M,
      }) }),
  });
  verifiedIncidents.set(verified, event.campaignId);
  return verified;
}

/** Called only for an accepted world incident. Adds the verified fact to
 * the existing campaign journal; never edits or disables the SEED road.
 * This pilot admits one closed incident, not overlapping world events. */
export function recordCampaignRoadObstruction(
  journal: CampaignJournal, roadCode: string, tick: number, plan: RoadObstructionPlan,
  roads: ReadonlyMap<string, Road>, sample: Sample = finalSurfaceAt,
) {
  if (!validRoadObstructionPlan(plan)) return { ok: false as const, reason: "Invalid road incident plan." };
  const { kind, segment, stationPermille, durationSeconds } = plan;
  const created = createCampaignEvent(journal.campaignId, {
    type: "road-obstruction", tick, subject: roadCode,
    detail: JSON.stringify({ kind, segment, stationPermille, durationSeconds }),
  });
  if (!created.ok) return created;
  const existing = journal.events.find(event => event.type === "road-obstruction");
  if (existing && existing.id !== created.event.id)
    return { ok: false as const, reason: "This campaign already has a bounded road incident." };
  const fact = verifyRoadObstruction(created.event, roads, sample);
  if (!fact) return { ok: false as const, reason: "The incident did not resolve to a dry, owned SEED road." };
  const appended = appendCampaignEvent(journal, created.event);
  if (!appended.applied && !appended.duplicate) return { ok: false as const, reason: appended.reason };
  return { ok: true as const, journal: appended.journal, fact };
}

/** Build the actual Simulation input from verified campaign history, not
 * camera focus. Use the same rebuild on both a fresh journey and reload. */
export function restoreCampaignRoadObstructionSource(
  journal: CampaignJournal, roads: ReadonlyMap<string, Road>, sample: Sample = finalSurfaceAt,
): { ok: true; source: ResidentJourneyObstructionSource; incident?: ResidentJourneyObstruction } | { ok: false; reason: string } {
  const events = journal.events.filter(event => event.type === "road-obstruction");
  if (events.length > 1) return { ok: false, reason: "Multiple road incidents exceed the pilot limit." };
  const event = events[0];
  if (!event) return { ok: true, source: () => undefined };
  const fact = event.campaignId === journal.campaignId ? verifyRoadObstruction(event, roads, sample) : null;
  if (!fact) return { ok: false, reason: "A saved road incident no longer resolves to its original SEED road." };
  return { ok: true, incident: fact, source: journey => journey.edgeCodes.includes(event.subject) &&
    journey.departedTick < fact.fact.activeUntil ? fact : undefined };
}
