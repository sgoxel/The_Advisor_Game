import { compareText } from "./compare-text.ts";
import { CANONICAL_METRES_PER_SOURCE_UNIT, greatCircleDistance, sourceToLonLat, wrapSourceX } from "./planet.ts";
import type { Resident, QueryStats } from "./simulation.ts";

/** Camera frame rate must never advance a SEED actor ahead of Simulation time.
 * Clock-tick interpolation is stable on reload, pause, frozen screenshot,
 * worker handoff, and delayed frames; timing never changes the physical route. */
export function residentMotionFraction(
  currentTick: number, sourceTick: number, ticksPerRealSecond: number,
): number {
  if (!Number.isFinite(currentTick) || !Number.isFinite(sourceTick) ||
      !Number.isFinite(ticksPerRealSecond) || ticksPerRealSecond <= 0) return 0;
  return Math.max(0, Math.min(1, (currentTick - sourceTick) / ticksPerRealSecond));
}

/** A Simulation-validated walk is measured in canonical metres. The
 * equirectangular renderer must not use its horizontal source distances
 * for animation pacing: east-west metres shrink with latitude. The path
 * coordinates are purely visual and may unwrap across the date line; they
 * never revise SEED facts or legal route samples. */
export function residentWalkingPolyline(path: readonly { x: number; z: number }[]) {
  const points: { x: number; z: number }[] = [], lengths: number[] = [];
  let total = 0;
  for (let i = 0; i < path.length; i++) {
    const point = path[i];
    if (i) {
      const previous = path[i - 1];
      total += greatCircleDistance(
        sourceToLonLat(previous.x, previous.z), sourceToLonLat(point.x, point.z));
    }
    lengths.push(total);
    points.push({ x: i ? points[i - 1].x + wrapSourceX(point.x - path[i - 1].x) : point.x, z: point.z });
  }
  return { points, lengths, total };
}

/** Convert a canonical walking segment into a local horizontal bearing.
 * Longitude source units stretch with latitude; this changes only 3D visual
 * facing, never the deterministic SEED path or Simulation walking result. */
export function residentWalkingHeadingDelta(
  a: { x: number; z: number }, b: { x: number; z: number },
) {
  const lat = sourceToLonLat(a.x, (a.z + b.z) / 2).lat;
  return {
    east: wrapSourceX(b.x - a.x) * Math.cos(lat),
    south: b.z - a.z,
  };
}

/** Margin-free orthographic ground footprint. A priority hint, never a visibility
 * or occlusion certificate; the native renderer and picking still own those. */
export type ResidentViewport = { x: number; z: number; halfWidth: number; halfDepth: number; yaw: number; perspectiveFovRad?:number };
/** Existing close actor radius, not the far terrain render distance. A
 * perspective hint is a horizontal sector in the true pose frame; only
 * validated Simulation facts can become actors. Renderer owns occlusion. */
export function residentFpsViewport(point:{x:number;z:number},yaw:number,radius:number,verticalFovDeg:number,aspect:number):ResidentViewport|undefined{
 if(![point.x,point.z,yaw,radius,verticalFovDeg,aspect].every(Number.isFinite)||radius<=0||aspect<=0||verticalFovDeg<=0||verticalFovDeg>=180)return;
 const horizontal=2*Math.atan(Math.tan(verticalFovDeg*Math.PI/360)*aspect);
 if(!(horizontal>0&&horizontal<Math.PI))return;
 const lonScale=Math.max(.02,Math.abs(Math.cos(sourceToLonLat(point.x,point.z).lat))),
   halfDepth=radius*lonScale*.95;
 return {...point,yaw,halfWidth:halfDepth*Math.tan(horizontal/2),halfDepth,perspectiveFovRad:horizontal};
}
export function residentViewportDistance(view: ResidentViewport, x: number, z: number): number {
  const lonScale = Math.max(.02, Math.abs(Math.cos(sourceToLonLat(view.x, view.z).lat))),
    dx = wrapSourceX(x - view.x) * lonScale, dz = z - view.z,
    c = Math.cos(view.yaw), s = Math.sin(view.yaw);
  if(view.perspectiveFovRad!==undefined){
    const length=Math.hypot(dx,dz);if(length<1e-12)return 0;
    const forward=dx*s-dz*c,across=dx*c+dz*s;
    if(forward<=0||view.perspectiveFovRad<=0||view.halfDepth<=0)return Infinity;
    return Math.max(length/view.halfDepth,Math.abs(Math.atan2(across,forward))/(view.perspectiveFovRad/2));
  }
  return Math.max(Math.abs(dx * c - dz * s) / view.halfWidth, Math.abs(dx * s + dz * c) / view.halfDepth);
}
/** Reuse small pans within the priority margin only; a broad prefetch window is no longer proof
 * that this very different close-up viewport has received its priority scan. */
export function residentViewportCanReuse(previous: ResidentViewport | undefined, next: ResidentViewport | undefined): boolean {
  if (!previous || !next) return previous === next;
  if(previous.perspectiveFovRad!==undefined||next.perspectiveFovRad!==undefined){
    if(previous.perspectiveFovRad!==next.perspectiveFovRad||previous.perspectiveFovRad===undefined||
       Math.abs(previous.halfDepth-next.halfDepth)>1e-3)return false;
    const scale=Math.max(.02,Math.abs(Math.cos(sourceToLonLat(previous.x,previous.z).lat))),
      distance=Math.hypot(wrapSourceX(next.x-previous.x)*scale,next.z-previous.z),
      angle=Math.abs(Math.atan2(Math.sin(next.yaw-previous.yaw),Math.cos(next.yaw-previous.yaw)));
    // Small, physically bounded camera movement avoids continuously discarding
    // the current worker. A materially new bearing or pose needs fresh priority.
    return distance<=Math.min(.04*previous.halfDepth,2.5/CANONICAL_METRES_PER_SOURCE_UNIT)&&angle<=Math.PI/36;
  }
  return previous.halfWidth === next.halfWidth && previous.halfDepth === next.halfDepth &&
    previous.yaw === next.yaw && residentViewportDistance(previous, next.x, next.z) <= .1;
}
/** Existing numeric budget or a typed priority context carrying that SAME cap.
 * Workers forward actorBudget unchanged; the Simulation interprets the context. */
export type ResidentActorBudget = number | { evaluations: number; viewport: ResidentViewport };
export type ResidentQuery = { key: string; placeCode: string; x: number; z: number; radius: number; limit: number; tick: number; actors?: boolean; actorBudget?: ResidentActorBudget; viewport?: ResidentViewport };
export function residentViewSearchWindow(
  previous: Omit<ResidentQuery, "tick"> | undefined,
  next: Omit<ResidentQuery, "tick" | "key">, viewportRadius: number,
): Omit<ResidentQuery, "tick"> {
  const displacement = previous ? Math.hypot(wrapSourceX(next.x - previous.x), next.z - previous.z) : Infinity,
    covered = previous && previous.placeCode === next.placeCode && previous.actors === next.actors &&
      previous.limit === next.limit && displacement + viewportRadius <= previous.radius;
  if (covered && residentViewportCanReuse(previous.viewport, next.viewport)) return previous;
  const { x, z, radius } = covered && next.viewport?.perspectiveFovRad===undefined ? previous : next,
    viewport = next.viewport;
  return { ...next, x, z, radius,
    key: `${next.placeCode}|${x}|${z}|${radius}|${next.limit}|${next.actors}${viewport ? `|${viewport.x}|${viewport.z}|${viewport.halfWidth}|${viewport.halfDepth}|${viewport.yaw}${viewport.perspectiveFovRad===undefined?"":`|fps|${viewport.perspectiveFovRad}`}` : ""}` };
}
export type ResidentQueryJob = ResidentQuery & { kind: "residents"; id: number; shard?: { index: number; count: number }; mainSentEpochMs?: number; routeProbes?: boolean; authority?:import("./resident-main-provenance.ts").ResidentWorkerAuthority };
export type ResidentQueryResult = { residents: Resident[]; query: QueryStats };
/** The initially coherent world may supply resident facts during later zoom
 * refinement; optional current-view detail must not indefinitely starve a
 * bounded query. Only idle existing workers participate. In-flight shards
 * may finish after navigation so the next request can take their place. */
export function residentDispatchAllowed(
  selectionDirty: boolean, worldReady: boolean,
  idleWorkerCount: number, batchStarted: boolean,
): boolean {
  if (idleWorkerCount === 0) return false;
  if (batchStarted) return true;
  return !selectionDirty && worldReady;
}

/** Mandatory terrain/coverage jobs always outrank a resident query for the LAST idle worker.
 * Without this a resident batch (tens of seconds on a one-worker device) took the only worker the
 * moment the view settled, no terrain tile could be generated, and the screen showed only the
 * coarse world-root fallback: a flat single-colour field with no meshes or textures. */
export function residentMayTakeIdleWorker(idleWorkerCount: number, terrainWorkOutstanding: boolean): boolean {
  return idleWorkerCount > (terrainWorkOutstanding ? 1 : 0);
}

/** Before first coherent terrain, use one idle worker for the first actual
 * resident query. If a terrain worker is already generating required coverage,
 * that worker remains untouched; otherwise reserve one idle worker AND one
 * admission slot for the first terrain tile. Never preempt the only worker.
 * Renderer readiness still gates actor presentation. */
export function residentColdQueryCanStart(
  selectionDirty: boolean, halfHeight: number,
  idleWorkerCount: number, inUse: number, admissionLimit: number,
  terrainInFlight: number,
): boolean {
  const reserve = terrainInFlight > 0 ? 0 : 1;
  return !selectionDirty && Number.isFinite(halfHeight) && halfHeight < 20 &&
    idleWorkerCount > reserve && admissionLimit - inUse > reserve;
}

/** A precomputed actor result remains unconsumed for presentation until
 * coherent terrain allows actual sprites. Inspector-only results still mark
 * their usual snapshot revision immediately. */
export function residentActorSnapshotMayMarkPresented(actorsVisible: boolean, queryActors: boolean): boolean {
  return actorsVisible || !queryActors;
}

/** Split ordinary cold resident facts across at most two existing idle
 * workers; each owns exactly its own SEED index and legal route checks.
 * Actor queries retain a single worker so progressive real outdoor facts arrive
 * in canonical order, independently of transient worker availability.
 * No new workers or direct actor actions. */
export function residentWorkerShardPlan(
  idleWorkerIds: readonly number[], warmedWorkerIds: ReadonlySet<number> = new Set(),
  prioritizeActors = false,
) {
  const idle = [...new Set(idleWorkerIds.filter(id => Number.isInteger(id) && id >= 0))]
    .sort((a, b) => a - b);
  const warm = idle.filter(id => warmedWorkerIds.has(id));
  const selected = (warm.length ? warm : idle).slice(0, prioritizeActors ? 1 : 2);
  return selected.map((workerId, shardIndex) => ({
    workerId, shardIndex, count: selected.length,
  }));
}

/** Reuse the resident worker's expensive cold index when other workers can
 * still perform terrain jobs. Never withhold the only idle worker from mandatory
 * terrain: fall back to previous LIFO selection if all available are warmed.
 * This only chooses which existing worker gets a job, never what SEED builds. */
export function terrainWorkerIndexAvoidingWarmResident(
  idleWorkerIds: readonly number[], warmResidentWorkerIds: ReadonlySet<number>,
): number {
  for (let i = idleWorkerIds.length - 1; i >= 0; i--)
    if (!warmResidentWorkerIds.has(idleWorkerIds[i])) return i;
  return idleWorkerIds.length - 1;
}

/** Initial actor queries must return authoritative SEED facts before a cold
 * worker evaluates dozens of individually resolved doors and street routes.
 * Keep the first eight in the same deterministic spatial order; no resident
 * gets a synthetic position or bypasses legal path/surface validation.
 * The non-actor inspector retains its existing fact budget. */
export function residentQueryLimitForView(actors: boolean): number {
  return actors ? 8 : 24;
}

/** The first close-up 2D actor preview must be a resident the canvas
 * may actually draw. Indoor and legally ungrounded people remain valid
 * inspector facts but cannot count as the first visible street character. */
export function residentFirstPreviewVisible(
  resident: Pick<Resident, "grounded" | "indoors">, prioritizeActors: boolean,
): boolean {
  return !prioritizeActors || (resident.grounded && !resident.indoors);
}

/** After an initial indoor-only result, inspect at most one further eight-person
 * batch for a real outdoor actor. Stop as soon as the first street actor is
 * found after the original quota, or when the eight-actor quota is full.
 * This is a deterministic work bound, not permission to invent actors. */
export function residentActorSearchContinues(evaluated: number, outdoorCount: number, limit: number): boolean {
  return limit > 0 && outdoorCount < limit && evaluated < limit * 2 &&
    (outdoorCount === 0 || evaluated < limit);
}

/** Upper bound on how many residents one actor query may evaluate in order to
 * fill a view with visible people.
 *
 * The worker publishes outdoor actors progressively, and an unbounded scan made
 * that mean "evaluate the whole settlement": measured at Ashcrest mid-afternoon,
 * one Hero-scale view evaluated 2,400 residents and took 241 s, against 8
 * residents and 5.2 s for the same view without the progressive callback. The
 * extra work bought actors far outside anything a player can see or click.
 *
 * A bound is honest only if it is visible: a query that stops here reports
 * `bounded`, so presentation can say the population is bounded rather than claim
 * the whole view is settled. Every resident that IS evaluated and returned is an
 * exact SEED fact. Residents beyond the bound are not invented - they are simply
 * not part of this answer, and the existing reuse/re-derivation path keeps the
 * drawn population consistent with absolute Fantasy Time. */
export const RESIDENT_ACTOR_SCAN_BUDGET = 160;

/** Evaluations a FIRST actor look at a view may spend, before its population is
 * fully known.
 *
 * The first query of a view is the only expensive one: 27.3 s cold for the full
 * 160-evaluation budget on a software-GL machine, against 13.6 s for 32
 * evaluations and 7.1 s for 16. Every later query of the same view costs
 * milliseconds, because the composed-surface and canonical-path caches are then
 * warm for that view.
 *
 * So the first look asks for a small, useful crowd the player can see and click,
 * and the follow-up full-budget queries fill the street in within a frame or two.
 * Nothing is invented: the small look returns exact residents, and the view keeps
 * filling in through appendPartial while it stays settled.
 *
 * 32 is chosen over 16 because the first ~16 evaluations are dominated by the cold
 * index build, so 32 buys twice the crowd for a little more than half the time. */
export const RESIDENT_ACTOR_FIRST_LOOK_BUDGET = 32;

/** Does a progressive actor scan continue past this point? A progressive scan is
 * filling a visible crowd rather than one inspector slot, so it may exceed the
 * single-actor quota, but never the budget above. */
export function residentActorScanContinues(
  evaluated: number, budget: number = RESIDENT_ACTOR_SCAN_BUDGET,
): boolean {
  return budget > 0 && Number.isFinite(evaluated) && evaluated < budget;
}

/** Frame the real physically present watch, not an unoccupied design-time
 * post. With two on-duty guards, frame their wrapped source-space midpoint
 * so the second person is not forced off-screen by the first guard's location.
 * This moves only the observer camera; Simulation owns both original positions.
 * Missing/invalid duty falls back to the existing SEED post. */
export function residentGateWatchFocus(
  residentCodes: readonly string[] | undefined,
  lookup: (code: string) => Pick<Resident, "x" | "z" | "grounded" | "indoors" | "activity"> | undefined,
  fallback: { x: number; z: number },
): { x: number; z: number } {
  let first: { x: number; z: number } | undefined;
  let sumDx = 0, sumDz = 0, count = 0;
  for (const code of new Set(residentCodes ?? [])) {
    const resident = lookup(code);
    if (!resident || !resident.grounded || resident.indoors || resident.activity !== "guard" ||
        !Number.isFinite(resident.x) || !Number.isFinite(resident.z)) continue;
    if (!first) first = { x: resident.x, z: resident.z };
    sumDx += wrapSourceX(resident.x - first.x);
    sumDz += resident.z - first.z;
    count++;
  }
  if (!first) return fallback;
  if (count === 1) return first;
  return { x: wrapSourceX(first.x + sumDx / count), z: first.z + sumDz / count };
}

/** Place the world-anchored selected-resident caption away from the inspector
 * in tall viewports. Positioning alone changes; actor and identity stay fixed.
 * No per-frame DOM geometry reads or camera-dependent Simulation behavior. */
export function residentLabelRightOfActor(x: number, width: number, height: number): boolean {
  return x < width - 260 && !(height > width && x >= width * .36);
}

/** The owned-door label is a DOM overlay, not physical geometry. Suppress
 * it anywhere along the original resident's *actual projected body*; checking
 * only head-to-door distance hid the returning 2D resident behind the label
 * while its canonical feet were exactly on the doorway. No actor movement. */
export function ownedDoorLabelClearOfResident(
  door: { x: number; y: number },
  feet: { x: number; y: number },
  head: { x: number; y: number },
  clearancePx = 48,
): boolean {
  const values = [door.x, door.y, feet.x, feet.y, head.x, head.y, clearancePx];
  if (!values.every(Number.isFinite) || clearancePx < 0) return false;
  const dx = head.x - feet.x, dy = head.y - feet.y, lengthSq = dx * dx + dy * dy;
  const t = lengthSq > 0
    ? Math.max(0, Math.min(1, ((door.x - feet.x) * dx + (door.y - feet.y) * dy) / lengthSq))
    : 0;
  return Math.hypot(door.x - feet.x - dx * t, door.y - feet.y - dy * t) > clearancePx;
}

/** Keep only the actually inspected, grounded actor visible while a new nearby
 * population snapshot is pending. It cannot invent a resident or move one
 * into view; a distant pan, indoor state or blocked ground revokes the hold. */
export function selectedResidentVisibleInView(
  resident: Pick<Resident, "x" | "z" | "grounded" | "indoors"> | undefined,
  view: { x: number; z: number; radius: number } | undefined,
): boolean {
  return !!resident && !!view && resident.grounded && !resident.indoors &&
    Number.isFinite(view.radius) && view.radius >= 0 &&
    Math.hypot(wrapSourceX(resident.x - view.x), resident.z - view.z) <= view.radius;
}

/** During a cold camera-only refocus, only the already displayed SAME actor
 * may continue, and only at their freshly queried Simulation-owned outdoor
 * position. No time-based expiry, stale coordinates or phantom selection. */
export function selectedResidentCurrentCarryover(
  actorCode: string | undefined,
  current: Pick<Resident, "code" | "x" | "z" | "grounded" | "indoors"> | undefined,
  view: { x: number; z: number; radius: number } | undefined,
): boolean {
  return !!actorCode && current?.code === actorCode &&
    selectedResidentVisibleInView(current, view);
}

/**
 * The single source of truth for an ACTOR or an OPEN CARD describing one
 * resident. The authoritative current Simulation projection always wins; the
 * same tick's worker snapshot is the only fallback.
 *
 * A remembered object attached to a pooled actor must never be a source: it
 * carries no tick, so nothing can prove it current. Reusing one is how a
 * day-shift guard kept claiming "Guard duty 06:00–18:00, 80%" hours after
 * going home to sleep, and how a stale outdoor actor stayed on screen.
 */
export function inspectedResidentSource<T>(
  authoritative: T | undefined,
  sameTickSnapshot: T | undefined,
): T | undefined {
  return authoritative ?? sameTickSnapshot;
}

/** Previously validated stationary NPCs may remain in the next actual
 * viewport after a wider pan. Overlap is geometric, not an arbitrary
 * quarter-radius camera-motion threshold or a new Simulation authority.
 * The caller separately checks every NPC's legal ground, unchanged routine,
 * local day and inclusion in the requested view. */
export function residentQueryAreasOverlap(
  previous: Pick<ResidentQuery, "x" | "z" | "radius">,
  current: Pick<ResidentQuery, "x" | "z" | "radius">,
): boolean {
  if (![previous.x, previous.z, previous.radius, current.x, current.z, current.radius].every(Number.isFinite) ||
      previous.radius <= 0 || current.radius <= 0) return false;
  return Math.hypot(wrapSourceX(previous.x - current.x), previous.z - current.z) <=
    previous.radius + current.radius;
}

/** When the first genuine result for a panned view arrives, don't drop
 * still-in-view original stationary actors just because the new partial batch
 * contains fewer people. The caller checks their actual local day/activity
 * against SEED/Simulation before supplying any carryover; this helper also
 * requires same settlement, actual overlapping views and original positions.
 * Final authoritative worker results replace these temporary visuals. */
export function residentStationaryPartialCarryover(
  previous: ResidentQuery & ResidentQueryResult,
  next: ResidentQuery,
  unchangedActivity: (resident: Resident, originalTick: number, nextTick: number) => boolean,
): Resident[] {
  if (!previous.actors || !next.actors || previous.placeCode !== next.placeCode ||
      !residentQueryAreasOverlap(previous, next)) return [];
  return previous.residents.filter(resident =>
    unchangedActivity(resident, previous.tick, next.tick) &&
    resident.grounded && !resident.indoors &&
    Math.hypot(wrapSourceX(resident.x - next.x), resident.z - next.z) <= next.radius);
}

/** A small visible resident must still be individually tappable. Screen-space
 * distances are CSS pixels, independent of device pixel ratio or 3D model LOD.
 * Return null outside a minimum 44px target; nearest projected actor wins. */
export function residentActorPickDistance(
  x: number, y: number,
  feet: { x: number; y: number }, head: { x: number; y: number },
): number | null {
  const cx = (feet.x + head.x) * .5, cy = (feet.y + head.y) * .5,
    height = Math.abs(feet.y - head.y),
    halfWidth = Math.max(22, height * .26 + 4),
    halfHeight = Math.max(22, height * .5 + 4);
  if (![x, y, cx, cy, halfWidth, halfHeight].every(Number.isFinite) ||
      Math.abs(x - cx) > halfWidth || Math.abs(y - cy) > halfHeight) return null;
  return Math.hypot(x - cx, y - cy);
}

/** Read the tapped station along the original projected painted body.
 * A pitched 2D cutout can have different camera depths at head and feet.
 * Comparing only midpoint depth could wrongly choose a rear person when
 * silhouettes cross. The station is visual-only, never a Simulation move. */
export function residentActorPaintedTapFraction(
  x: number, y: number,
  feet: { x: number; y: number }, head: { x: number; y: number },
): number | null {
  if (![x, y, feet.x, feet.y, head.x, head.y].every(Number.isFinite)) return null;
  const dx = head.x - feet.x, dy = head.y - feet.y, lengthSq = dx * dx + dy * dy;
  if (!Number.isFinite(lengthSq)) return null;
  if (lengthSq <= 1e-8) return .5;
  return Math.max(0, Math.min(1,
    ((x - feet.x) * dx + (y - feet.y) * dy) / lengthSq));
}

/** Two projected cutouts can share a touch target. Prefer the actually
 * frontmost painted plane, as the world depth buffer does, rather than a
 * rear actor whose screen-space centre happens to be nearer the tap.
 * A depth tie uses the same finite projected distance and stable SEED code,
 * not pool order, worker timing or a new Simulation identity. */
export function residentActorPickPrefersFront(
  candidate: { code: string; distance: number; viewDepth: number },
  previous?: { code: string; distance: number; viewDepth: number },
): boolean {
  if (!Number.isFinite(candidate.distance) || candidate.distance < 0 ||
      !Number.isFinite(candidate.viewDepth) || candidate.viewDepth >= 0) return false;
  if (!previous) return true;
  if (candidate.viewDepth !== previous.viewDepth) return candidate.viewDepth > previous.viewDepth;
  if (candidate.distance !== previous.distance) return candidate.distance < previous.distance;
  return compareText(candidate.code, previous.code) < 0;
}

/** An actor's painted head AND grounded feet must be in front of the camera.
 * PlayCanvas view space has negative Z in front; a screen projection of an
 * actor behind the eye cannot become a real hit, label or visual proof. */
export function residentActorInFront(feetViewZ: number, headViewZ: number): boolean {
  return Number.isFinite(feetViewZ) && Number.isFinite(headViewZ) &&
    feetViewZ < 0 && headViewZ < 0;
}

/** Choose one already-validated on-canvas resident for keyboard inspection.
 * The caller supplies only true mesh-visible, front-facing, pointer-pickable
 * residents. Camera choice changes UI focus, never Simulation identity. */
export function nearestKeyboardResident<T extends { code: string; x: number; y: number }>(
  candidates: readonly T[], width: number, height: number,
): T | undefined {
  if (!(width > 0 && height > 0)) return undefined;
  let best: T | undefined, bestDistance = Infinity;
  for (const candidate of candidates) {
    if (!Number.isFinite(candidate.x) || !Number.isFinite(candidate.y)) continue;
    const distance = Math.hypot(candidate.x - width * .5, candidate.y - height * .5);
    if (!best || distance < bestDistance || (distance === bestDistance && candidate.code < best.code)) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best;
}

/** Keyboard selection inspects the nearest eligible original actor first.
 * The old caller ran the full pointer hit test for EVERY in-view resident
 * before ranking, which multiplied work in a crowded street. Rank cheap
 * projected centres once, then stop at the first genuinely pickable actor.
 * The same depth-aware pointer picker still makes the final decision; no
 * inferred resident, hidden-actor promotion or Simulation action occurs. */
export function nearestPickableKeyboardResident<T extends { code: string; x: number; y: number }>(
  candidates: readonly T[], width: number, height: number,
  isPickable: (candidate: T) => boolean,
): T | undefined {
  if (!(width > 0 && height > 0)) return undefined;
  const centerX = width * .5, centerY = height * .5;
  const ordered = candidates.filter(candidate =>
    Number.isFinite(candidate.x) && Number.isFinite(candidate.y))
    .map(candidate => ({
      candidate,
      distance: Math.hypot(candidate.x - centerX, candidate.y - centerY),
    })).sort((a, b) => a.distance - b.distance ||
      compareText(a.candidate.code, b.candidate.code));
  for (const { candidate } of ordered) if (isPickable(candidate)) return candidate;
  return undefined;
}

/** At most two bounded requests: an obsolete in-flight camera query may
 * finish while the latest view uses another already-idle worker. Each query's
 * actor ordering and Simulation validations stay inside its own worker.
 * Responses are accepted only for the current view/clock, never by arrival order. */
export class ResidentQueryQueue {
  private desired?: ResidentQuery;
  private readonly flights = new Map<number, ResidentQueryJob>();
  private sequence = 0;
  private snapshot?: ResidentQueryJob & ResidentQueryResult & { partial?: boolean };
  private maxAgeTicks: number;
  private sampleIntervalTicks: number;
  constructor(maxAgeTicks: number, sampleIntervalTicks = 0) {
    this.maxAgeTicks = maxAgeTicks;
    this.sampleIntervalTicks = sampleIntervalTicks;
  }
  /** The first-look budget is deliberately smaller than the existing warm
   * actor cap. A paused clock must not strand a bounded first answer forever.
   * Permit only the single promotion to the caller's full existing budget;
   * no retry after a full-budget answer, no other view and no non-actor work. */
  private needsWarmRefinement(query: ResidentQuery) {
    const snapshot=this.current;
    const evaluations=(budget:ResidentActorBudget|undefined)=>typeof budget==="number"?budget:budget?.evaluations??RESIDENT_ACTOR_SCAN_BUDGET;
    return query.actors===true&&snapshot?.actors===true&&!snapshot.partial&&snapshot.query.bounded===true&&
      snapshot.key===query.key&&snapshot.tick===query.tick&&
      evaluations(snapshot.actorBudget)<RESIDENT_ACTOR_SCAN_BUDGET&&evaluations(query.actorBudget)===RESIDENT_ACTOR_SCAN_BUDGET;
  }
  offer(query: ResidentQuery) {
    if (this.desired?.key === query.key && query.tick >= this.desired.tick &&
      this.sampleIntervalTicks > 0 && Math.floor(query.tick / this.sampleIntervalTicks) === Math.floor(this.desired.tick / this.sampleIntervalTicks)) {
      // Same clock sample: retain its exact tick and view, changing only the
      // existing budget once a completed bounded first look has arrived.
      const promoted={...this.desired,actorBudget:query.actorBudget};
      if(this.needsWarmRefinement(promoted))this.desired=promoted;
      return;
    }
    this.desired = query;
  }
  clear() { this.desired = undefined; this.snapshot = undefined; }
  get busy() { return this.flights.size > 0; }
  /** A first fact may update inspection, but cannot complete/release its worker
   * or alter the canonical final batch. Ignore superseded camera/tick messages. */
  acceptsPreview(id: number, currentTick = this.desired?.tick) {
    const flight = this.flights.get(id);
    return !!flight && flight.key === this.desired?.key &&
      currentTick !== undefined && Math.abs(currentTick - flight.tick) <= this.maxAgeTicks;
  }
  readyFor(key: string | undefined, tick = this.desired?.tick) {
    // Partial discoveries may already be rendered; they are not a completed
    // current-view population or a valid 100%-ready indicator.
    return !!key && !this.snapshot?.partial && this.snapshot?.key === key &&
      tick !== undefined && Math.abs(tick - this.snapshot.tick) <= this.maxAgeTicks;
  }
  get ready() { return this.readyFor(this.desired?.key); }
  /** A prior fully validated camera result is eligible only after the
   * renderer confirms overlap and freshness for its current source view. */
  get latest() { return this.snapshot; }
  get current() {
    const snapshot = this.snapshot;
    return snapshot && snapshot.key === this.desired?.key && this.desired &&
      Math.abs(this.desired.tick - snapshot.tick) <= this.maxAgeTicks ? snapshot : undefined;
  }
  /** Read-only lifecycle view of what the queue is still waiting on, for field
   * diagnosis of an unfinished snapshot. Two stuck states look identical from the
   * outside (busy forever, nothing ready, no error) but are different defects: a
   * dispatched shard that was never handed to a worker, versus a worker that never
   * answers. This distinguishes them without changing any world state. */
  lifecycleEvidence() {
    return {
      desired: this.desired
        ? { key: this.desired.key, tick: this.desired.tick, actors: !!this.desired.actors } : null,
      flights: [...this.flights.values()].map(job => ({
        id: job.id, key: job.key, tick: job.tick, actors: !!job.actors,
      })),
      snapshot: this.snapshot
        ? {
          id: this.snapshot.id, key: this.snapshot.key, tick: this.snapshot.tick,
          residents: this.snapshot.residents.length, partial: !!this.snapshot.partial,
          /** Exact SEED facts, but the set stopped at its actor budget rather than
           * covering the whole view. Reported so a bounded crowd is never mistaken
           * for a settled population. */
          bounded: !!this.snapshot.query?.bounded,
          evaluatedResidents: this.snapshot.query?.evaluatedResidents ?? null,
        }
        : null,
    };
  }
  take(allowLatestBesideObsolete = false): ResidentQueryJob | undefined {
    if (!this.desired || this.current?.tick === this.desired.tick&&!this.needsWarmRefinement(this.desired)) return;
    if (this.flights.size >= (allowLatestBesideObsolete ? 2 : 1)) return;
    // Never duplicate a still-computing view; bounded overtaking is only for
    // a different focus, never for a newer tick at the same expensive focus.
    if ([...this.flights.values()].some(job => job.key === this.desired!.key)) return;
    const job: ResidentQueryJob = { ...this.desired, kind: "residents", id: ++this.sequence };
    this.flights.set(job.id, job);
    return job;
  }
  /** Progressive authentic outdoor actors, plus only caller-revalidated
   * stationary holdovers from an overlapping previous camera view. */
  appendPartial(id: number, residents: readonly Resident[], currentTick = this.desired?.tick,
    retained: readonly Resident[] = []) {
    const flight = this.flights.get(id);
    if (!flight?.actors || !this.desired || flight.key !== this.desired.key ||
        currentTick === undefined || Math.abs(currentTick - flight.tick) > this.maxAgeTicks ||
        residents.length === 0) return false;
    // A complete answer for this same view that is still inside its freshness bound
    // outranks a partial one. Every refresh used to republish partials, which flipped
    // a settled view back to "residents pending" for several seconds on each cycle
    // (measured: ready -> pending -> ready roughly every ten seconds). Partial facts
    // are only a first look; they must never downgrade a completed answer.
    const settled = this.snapshot;
    if (settled && !settled.partial && settled.key === flight.key &&
        Math.abs(flight.tick - settled.tick) <= this.maxAgeTicks) {
      // The view stays settled, but a longer scan may have found people the first
      // look did not reach. Add only genuinely new outdoor residents and keep the
      // completed state, so a crowd can fill in without the view flickering back to
      // pending and without ever dropping somebody already drawn.
      const known = new Set(settled.residents.map(resident => resident.code));
      const added = residents.filter(resident => {
        if (!resident.grounded || resident.indoors || known.has(resident.code)) return false;
        known.add(resident.code);
        return true;
      });
      if (!added.length) return false;
      this.snapshot = {
        ...settled,
        residents: [...settled.residents, ...added],
        query: settled.query
          ? { ...settled.query, returnedResidents: settled.residents.length + added.length }
          : settled.query,
      };
      return true;
    }
    const previous = this.snapshot?.id === id ? this.snapshot.residents
      : retained.filter(resident => resident.grounded && !resident.indoors);
    const seen = new Set(previous.map(resident => resident.code));
    const incoming = residents.filter(resident => {
      if (!resident.grounded || resident.indoors || seen.has(resident.code)) return false;
      seen.add(resident.code);
      return true;
    });
    if (!incoming.length) return false;
    const all = [...previous, ...incoming];
    this.snapshot = { ...flight, residents: all, partial: true, query: {
      settlements: 0, candidateResidents: 0, evaluatedResidents: 0, returnedResidents: all.length,
    } };
    return true;
  }
  /** Drop only the stale affected local view/job; unrelated flights remain.
   * A prior settled snapshot may have had partial facts appended, so never
   * leave this same view's potentially changed authority marked complete. */
  invalidateAuthority(id:number){
    const flight=this.flights.get(id);if(!flight)return false;
    if(this.snapshot?.key===flight.key)this.snapshot=undefined;
    return true; // keep flight until workers finish; never duplicate same view
  }
  rejectAuthority(id:number){
    if(!this.invalidateAuthority(id))return false;
    this.flights.delete(id);return true;
  }
  /** Ordinary obsolete camera/tick response: no authority mutation and no
   * unrelated retained-snapshot invalidation. */
  discard(id:number){return this.flights.delete(id);}

  complete(id: number, result: ResidentQueryResult, currentTick = this.desired?.tick) {
    const finished = this.flights.get(id);
    if (!finished) return false;
    this.flights.delete(id);
    if (finished.key !== this.desired?.key || currentTick === undefined || Math.abs(currentTick - finished.tick) > this.maxAgeTicks) return false;
    this.snapshot = { ...finished, ...result };
    return true;
  }
}

/** Bound, in fantasy ticks, for how far a worker-owned actor snapshot may lag
 * behind authoritative Fantasy Time before the presentation layer must re-derive
 * the same residents at the current tick instead of drawing them at the snapshot's
 * own instant.
 *
 * A snapshot normally lags by the seconds its query takes, which on a slow device
 * is a few minutes of fantasy time: drawing those verified facts unchanged is the
 * reviewed behaviour. A discontinuous jump (an evidence time hop, or a long
 * offline catch-up) can leave it behind a whole shift boundary, and then a watch
 * member would keep standing at a post the world has already left. Re-deriving
 * the SAME identities at the current tick is safe because routines are analytical
 * from absolute Fantasy Time; nothing is invented, moved by the camera or teleported. */
export const RESIDENT_SNAPSHOT_MAX_LAG_TICKS = 3_600;

/** The instant the drawn residents must represent: their snapshot's own tick while
 * the snapshot still tracks the world, otherwise the authoritative current tick. */
export function residentSnapshotDisplayTick(
  snapshotTick: number, currentTick: number,
  maxLagTicks: number = RESIDENT_SNAPSHOT_MAX_LAG_TICKS,
): number {
  if (!Number.isFinite(snapshotTick) || !Number.isFinite(currentTick)) return snapshotTick;
  return currentTick - snapshotTick > maxLagTicks ? currentTick : snapshotTick;
}

/** Previously validated stationary outdoor actors keep their physical
 * post only within the same schedule interval. A duty that runs past midnight
 * keeps the post into the next local day, because the interval itself continues
 * there; every other case stays inside its original local day.
 * Moving/blocked/indoor facts cannot be reused as stationary scenery. */
export function residentStationaryWithinActivity(
  resident: Pick<Resident, "grounded" | "indoors" | "activity" | "activityStart" | "activityEnd" | "travelProgress" | "route">,
  originalDay: number, currentDay: number, currentLocalSecond: number,
): boolean {
  if (!(originalDay === currentDay ||
      // `activityEnd` beyond a day is the schedule's own statement that this
      // interval continues after midnight, so the following day is still inside
      // it. Without the wrap the guard would be dropped from a post they never
      // left, or kept on one they should have.
      (resident.activityEnd > 86_400 && currentDay === originalDay + 1))) return false;
  // Measured in the interval's own day: after midnight the elapsed local second
  // is small again, so it is read as the continuation of the previous day.
  const second = currentDay > originalDay ? currentLocalSecond + 86_400 : currentLocalSecond;
  return resident.grounded && !resident.indoors &&
    resident.activity !== "commute" && resident.travelProgress === undefined &&
    !resident.route.startsWith("BLOCKED:") &&
    second >= resident.activityStart &&
    second < resident.activityEnd;
}

/** Count only actually running resident shards in the shared streaming queue.
 * Planned but not yet submitted shards cannot consume a worker slot. */
export function activeResidentWorkers(batches: Iterable<{ count: number; completed: Set<number>; unsent: Set<number> }>): number {
  let occupied = 0;
  for (const batch of batches) occupied += batch.count - batch.completed.size - batch.unsent.size;
  return occupied;
}

/** A worker may fill unused outdoor-query slots with indoor or unresolved
 * inspector facts. If an actual carried resident is then added by main, that
 * filler cannot take priority over already admitted grounded outdoor facts.
 * Keep the existing exact quota, carry priority and surviving relative order.
 * Inspection-only views retain their original ordered limit. */
export function trimCarriedResidentProjection<T extends {grounded:boolean;indoors:boolean}>(
 rows:readonly T[],limit:number,actors:boolean,
):T[]{
  if(!actors||rows.length<=limit)return rows.slice(0,limit);
  const drop=new Set<number>(),excess=rows.length-limit;
  for(let i=rows.length-1;i>=0&&drop.size<excess;i--)
    if(!rows[i].grounded||rows[i].indoors)drop.add(i);
  return rows.filter((_,i)=>!drop.has(i)).slice(0,limit);
}

/** Reconstruct the same stable first-N query order regardless of worker completion order. */
export function mergeResidentQueries(results: ResidentQueryResult[], limit: number, rank: (resident: Resident) => number): ResidentQueryResult {
  const residents = results.flatMap(result => result.residents).sort((a, b) =>
    compareText(a.code.slice(0, a.code.lastIndexOf("/RESIDENT/")), b.code.slice(0, b.code.lastIndexOf("/RESIDENT/"))) || rank(a) - rank(b)).slice(0, limit);
  return { residents, query: {
    settlements: Math.max(0, ...results.map(result => result.query.settlements)),
    candidateResidents: results.reduce((sum, result) => sum + result.query.candidateResidents, 0),
    evaluatedResidents: results.reduce((sum, result) => sum + result.query.evaluatedResidents, 0),
    returnedResidents: residents.length,
    // A shard set is bounded if any shard stopped at its budget, so a merged
    // answer never claims more than its parts did.
    ...(results.some(result => result.query.bounded) ? { bounded: true } : {}),
  } };
}


/** Retain a recent nearby snapshot only while the camera still overlaps its
 * bounded source-space search. The same city name is not a valid nearby query
 * after a long pan to another neighbourhood. */
export function currentResidentSnapshot<T extends { placeCode: string; tick: number; x?: number; z?: number; radius?: number }>(
  current: T | undefined, previous: T | undefined, placeCode: string | undefined, tick: number, maxAgeTicks: number,
  view?: Pick<ResidentQuery, "x" | "z" | "radius">,
): T | undefined {
  const relevant = (snapshot: T | undefined) => !!snapshot &&
    snapshot.placeCode === placeCode && tick >= snapshot.tick && tick - snapshot.tick <= maxAgeTicks &&
    (!view || (snapshot.x !== undefined && snapshot.z !== undefined && snapshot.radius !== undefined &&
      Math.hypot(wrapSourceX(snapshot.x - view.x), snapshot.z - view.z) <= Math.min(snapshot.radius, view.radius) * 0.25));
  return relevant(current) ? current : relevant(previous) ? previous : undefined;
}
