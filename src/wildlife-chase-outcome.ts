/** Simulation-only prototype. Route certification and canonical encounter
 * election must come from the existing world authorities, not presentation. */
export type WildlifeChaseIdentity = Readonly<{
  eventId: string; predatorId: string; preyId: string; homeId: string; startTick: number;
}>;
type ChaseBranch = "escape" | "caught";
export type WildlifeChaseRoute = Readonly<{
  branch: ChaseBranch; event: WildlifeChaseIdentity; endTick: number;
  /** Escape must terminate at the original home. Catch must terminate in lawful contact. */
  terminal: "original-home" | "legal-contact";
}>;
export type WildlifeChaseOutcome = Readonly<WildlifeChaseIdentity & {
  branch: ChaseBranch; endTick: number;
}>;
export type WildlifeChaseLedger = Readonly<{
  version: 1; seed: string; events: readonly WildlifeChaseOutcome[];
}>;
export type WildlifeChaseDecision = Readonly<{
  identity: WildlifeChaseIdentity; tick: number; phase: "encounter";
  routes: Readonly<{ escape: WildlifeChaseRoute; caught: WildlifeChaseRoute }>;
}>;

const id = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
const tick = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
function validIdentity(value: WildlifeChaseIdentity | null | undefined): value is WildlifeChaseIdentity {
  return !!value && id(value.eventId) && id(value.predatorId) && id(value.preyId) && id(value.homeId)
    && value.predatorId !== value.preyId && tick(value.startTick);
}
const sameIdentity = (a: WildlifeChaseIdentity, b: WildlifeChaseIdentity) =>
  a.eventId === b.eventId && a.predatorId === b.predatorId && a.preyId === b.preyId
    && a.homeId === b.homeId && a.startTick === b.startTick;
function identity(value: WildlifeChaseIdentity): WildlifeChaseIdentity {
  const { eventId, predatorId, preyId, homeId, startTick } = value;
  return { eventId, predatorId, preyId, homeId, startTick };
}

/** Versioned hash domain, with structured identity encoding and final avalanche.
 * Only the high bit is used: neither retries nor view state enter this roll. */
function pick(seed: string, e: WildlifeChaseIdentity): ChaseBranch {
  const bytes = JSON.stringify(["wildlife-chase-outcome:v1", seed, e.predatorId, e.preyId, e.eventId, e.startTick]);
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 31) === 0 ? "escape" : "caught";
}

export function createWildlifeChaseLedger(seed: string): WildlifeChaseLedger {
  if (!id(seed)) throw new RangeError("Campaign SEED required");
  return Object.freeze({ version: 1, seed, events: Object.freeze([]) });
}

function conflict(prior: WildlifeChaseOutcome, next: WildlifeChaseIdentity) {
  if (prior.eventId === next.eventId || prior.startTick > next.startTick) return true;
  if (prior.preyId === next.preyId && prior.homeId !== next.homeId) return true;
  const sharesPrey = prior.preyId === next.preyId || prior.preyId === next.predatorId;
  const sharesActor = sharesPrey || prior.predatorId === next.predatorId || prior.predatorId === next.preyId;
  return sharesActor && (prior.endTick > next.startTick || (sharesPrey && prior.branch === "caught"));
}

function validRoute(route: WildlifeChaseRoute | null | undefined, event: WildlifeChaseIdentity, branch: ChaseBranch) {
  return !!route && route.branch === branch && validIdentity(route.event) && sameIdentity(route.event, event)
    && tick(route.endTick) && route.endTick > event.startTick
    && route.terminal === (branch === "escape" ? "original-home" : "legal-contact");
}

/** Called at the elected Simulation tick (never by render). The callback must
 * validate that actors genuinely meet, plus the route's terrain, safety/roads,
 * occupancy, motion and terminal conditions as supplied by native authorities.
 * A committed replay leaves the ledger unchanged without consulting the certifier. */
export function commitWildlifeChase(ledger: WildlifeChaseLedger, decision: WildlifeChaseDecision,
  certifies: (route: WildlifeChaseRoute) => boolean): WildlifeChaseLedger {
  const e = decision.identity;
  if (!validIdentity(e) || decision.phase !== "encounter" || decision.tick !== e.startTick
    || ledger.events.some(prior => conflict(prior, e))) return ledger;
  const { escape, caught } = decision.routes ?? {};
  if (!validRoute(escape, e, "escape") || !validRoute(caught, e, "caught")
    || certifies(escape) !== true || certifies(caught) !== true) return ledger;
  const branch = pick(ledger.seed, e);
  const outcome = Object.freeze({ ...identity(e), branch, endTick: decision.routes[branch].endTick });
  return Object.freeze({ ...ledger, events: Object.freeze([...ledger.events, outcome]) });
}

/** Restore only a structurally valid, ordered campaign ledger; duplicates,
 * changed outcomes and impossible actor histories fail closed. Persist the
 * ledger with the canonical Simulation save, not in a render-owned cache. */
export function restoreWildlifeChaseLedger(seed: string, snapshot: unknown): WildlifeChaseLedger | null {
  if (!id(seed) || !snapshot || typeof snapshot !== "object") return null;
  const s = snapshot as Partial<WildlifeChaseLedger>;
  if (s.version !== 1 || s.seed !== seed || !Array.isArray(s.events)) return null;
  const events: WildlifeChaseOutcome[] = [];
  for (const e of s.events as readonly WildlifeChaseOutcome[]) {
    if (!validIdentity(e) || e.branch !== pick(seed, e) || !tick(e.endTick) || e.endTick <= e.startTick
      || events.some(prior => conflict(prior, e))) return null;
    events.push(Object.freeze({ ...identity(e), branch: e.branch, endTick: e.endTick }));
  }
  return Object.freeze({ version: 1, seed, events: Object.freeze(events) });
}

export function wildlifeChaseStateAt(ledger: WildlifeChaseLedger, preyId: string, gameTick: number) {
  if (!tick(gameTick) || !id(preyId)) return null;
  for (let i = ledger.events.length - 1; i >= 0; i--) {
    const event = ledger.events[i];
    if (event.preyId !== preyId || gameTick < event.startTick) continue;
    if (gameTick < event.endTick) return { event, state: "in-progress" as const };
    return { event, state: event.branch === "caught" ? "absent" as const : "returned-home" as const };
  }
  return null;
}

/** Focus distance is canonical world metres to the encounter; a transient
 * frustum/camera edge does not affect Simulation or detailed activation. The
 * caller handles actual draw culling separately. */
export const WILDLIFE_CHASE_REMOTE_M = 1000;
export function projectWildlifeChase(ledger: WildlifeChaseLedger, preyId: string, gameTick: number,
  focusDistanceM: number) {
  const coarse = wildlifeChaseStateAt(ledger, preyId, gameTick);
  return { coarse, detailedAnimation: coarse?.state === "in-progress"
    && Number.isFinite(focusDistanceM) && focusDistanceM >= 0 && focusDistanceM < WILDLIFE_CHASE_REMOTE_M };
}
