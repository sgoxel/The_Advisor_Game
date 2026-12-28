/** Simulation-only prototype. Route certification and canonical encounter
 * election must come from the existing world authorities, not presentation. */
export type WildlifeChaseIdentity = Readonly<{
  eventId: string; predatorId: string; preyId: string; homeId: string; startTick: number;
}>;
type ChaseBranch = "escape" | "caught";
export type WildlifeChaseScope = Readonly<{ campaignId: string; seed: string; foundation: string }>;
export type WildlifeChaseRouteRef = Readonly<{ version: string; id: string }>;
type ChaseRouteRefs = Readonly<Record<ChaseBranch, WildlifeChaseRouteRef>>;
export type WildlifeChaseRoute = Readonly<{
  branch: ChaseBranch; event: WildlifeChaseIdentity; endTick: number; ref: WildlifeChaseRouteRef;
  /** Escape must terminate at the original home. Catch must terminate in lawful contact. */
  terminal: "original-home" | "legal-contact";
}>;
export type WildlifeChaseOutcome = Readonly<WildlifeChaseIdentity & {
  branch: ChaseBranch; endTick: number; routeRefs: ChaseRouteRefs;
}>;
export type WildlifeChaseLedger = Readonly<{
  version: 2; scope: WildlifeChaseScope; events: readonly WildlifeChaseOutcome[];
}>;
export type WildlifeChaseDecision = Readonly<{
  identity: WildlifeChaseIdentity; tick: number; phase: "encounter";
  routes: Readonly<{ escape: WildlifeChaseRoute; caught: WildlifeChaseRoute }>;
}>;

const id = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
const isScope = (s: WildlifeChaseScope | undefined | null): s is WildlifeChaseScope =>
  !!s && id(s.campaignId) && id(s.seed) && id(s.foundation);
const scopeOf = ({campaignId, seed, foundation}: WildlifeChaseScope) =>
  Object.freeze({campaignId, seed, foundation});
const isRef = (ref: WildlifeChaseRouteRef | null | undefined): ref is WildlifeChaseRouteRef =>
  !!ref && id(ref.version) && id(ref.id);
const sameRef = (a: WildlifeChaseRouteRef, b: WildlifeChaseRouteRef) =>
  a.version === b.version && a.id === b.id;
const refOf = ({version, id}: WildlifeChaseRouteRef) => Object.freeze({version, id});
const refsOf = ({escape, caught}: ChaseRouteRefs) =>
  Object.freeze({escape:refOf(escape), caught:refOf(caught)});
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

export function createWildlifeChaseLedger(scope: WildlifeChaseScope): WildlifeChaseLedger {
  if (!isScope(scope)) throw new RangeError("Campaign identity, SEED and foundation are required");
  return Object.freeze({ version: 2, scope: scopeOf(scope), events: Object.freeze([]) });
}

function conflict(prior: WildlifeChaseOutcome, next: WildlifeChaseIdentity) {
  if (prior.eventId === next.eventId || prior.startTick > next.startTick) return true;
  if (prior.preyId === next.preyId && prior.homeId !== next.homeId) return true;
  const sharesPrey = prior.preyId === next.preyId || prior.preyId === next.predatorId;
  const sharesActor = sharesPrey || prior.predatorId === next.predatorId || prior.predatorId === next.preyId;
  return sharesActor && (prior.endTick > next.startTick || (sharesPrey && prior.branch === "caught"));
}

function validRoute(route: WildlifeChaseRoute | null | undefined, event: WildlifeChaseIdentity, branch: ChaseBranch) {
  return !!route && isRef(route.ref) && route.branch === branch && validIdentity(route.event) && sameIdentity(route.event, event)
    && tick(route.endTick) && route.endTick > event.startTick
    && route.terminal === (branch === "escape" ? "original-home" : "legal-contact");
}

/** Called at the elected Simulation tick (never by render). The callback must
 * validate that actors genuinely meet, plus the route's terrain, safety/roads,
 * occupancy, motion and terminal conditions as supplied by native authorities.
 * A committed replay leaves the ledger unchanged without consulting the certifier. */
export function commitWildlifeChase(ledger: WildlifeChaseLedger, decision: WildlifeChaseDecision,
  certifies: (route: WildlifeChaseRoute, scope: WildlifeChaseScope) => boolean): WildlifeChaseLedger {
  const e = decision.identity;
  if (!validIdentity(e) || decision.phase !== "encounter" || decision.tick !== e.startTick
    || ledger.events.some(prior => conflict(prior, e))) return ledger;
  const { escape, caught } = decision.routes ?? {};
  if (!validRoute(escape, e, "escape") || !validRoute(caught, e, "caught")
    || sameRef(escape.ref, caught.ref) || certifies(escape, ledger.scope) !== true || certifies(caught, ledger.scope) !== true) return ledger;
  const branch = pick(ledger.scope.seed, e);
  const outcome = Object.freeze({ ...identity(e), branch, endTick: decision.routes[branch].endTick,
    routeRefs: refsOf({escape: escape.ref, caught: caught.ref}) });
  return Object.freeze({ ...ledger, events: Object.freeze([...ledger.events, outcome]) });
}

/** Resolve an immutable, previously certified native receipt in exact campaign/foundation authority.
 * Do not accept coordinates, terminal tick, or certificate content from the save itself. */
export type ReadCertifiedChaseRoute = (scope: WildlifeChaseScope, ref: WildlifeChaseRouteRef) => WildlifeChaseRoute | null;

/** Fail closed on unknown route revisions or incompatible draft snapshots.
 * No v1 migration: no gameplay release or production writer used v1. */
export function restoreWildlifeChaseLedger(scope: WildlifeChaseScope, snapshot: unknown,
  readCertifiedRoute: ReadCertifiedChaseRoute): WildlifeChaseLedger | null {
  if (!isScope(scope) || !snapshot || typeof snapshot !== "object") return null;
  const s = snapshot as Partial<WildlifeChaseLedger>;
  if (s.version !== 2 || !isScope(s.scope) || s.scope.campaignId !== scope.campaignId ||
    s.scope.foundation !== scope.foundation || s.scope.seed !== scope.seed || !Array.isArray(s.events)) return null;
  const canonicalScope = scopeOf(scope), events: WildlifeChaseOutcome[] = [];
  for (const e of s.events as readonly WildlifeChaseOutcome[]) {
    if (!validIdentity(e) || e.branch !== pick(scope.seed, e) || !isRef(e.routeRefs?.escape) ||
      !isRef(e.routeRefs?.caught) || sameRef(e.routeRefs.escape, e.routeRefs.caught) ||
      !tick(e.endTick) || e.endTick <= e.startTick || events.some(prior => conflict(prior, e))) return null;
    let escape: WildlifeChaseRoute | null, caught: WildlifeChaseRoute | null;
    try {
      escape = readCertifiedRoute(canonicalScope, refOf(e.routeRefs.escape));
      caught = readCertifiedRoute(canonicalScope, refOf(e.routeRefs.caught));
    } catch { return null; }
    if (!escape || !caught || !validRoute(escape, e, "escape") || !validRoute(caught, e, "caught") ||
      !sameRef(escape.ref, e.routeRefs.escape) || !sameRef(caught.ref, e.routeRefs.caught) ||
      e.endTick !== (e.branch === "escape" ? escape.endTick : caught.endTick)) return null;
    events.push(Object.freeze({ ...identity(e), branch: e.branch, endTick: e.endTick, routeRefs: refsOf(e.routeRefs) }));
  }
  return Object.freeze({ version: 2, scope: canonicalScope, events: Object.freeze(events) });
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
