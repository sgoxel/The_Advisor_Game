import {mayCertifyCurrentHomeSleep,hasCurrentHomeSleepFact} from "./resident-home-current-policy.ts";
import {untouchedRoutineDecision,currentUntouchedWalkReach,workerDefersToCarriedResident,mayMergeCarriedCurrentSchedule} from "./resident-untouched-routine.ts";
import type {ResidentProvenance} from "./resident-provenance-packet.ts";
import { setText } from "./idle-write-guard.ts";
import { isHeroScale } from "./handoff.ts";
import { compareText } from "./compare-text.ts";
import { trimCarriedResidentProjection,residentActorSearchContinues, residentActorScanContinues, residentFirstPreviewVisible, residentViewportDistance, type ResidentViewport, type ResidentActorBudget, RESIDENT_ACTOR_SCAN_BUDGET,RESIDENT_SNAPSHOT_MAX_LAG_TICKS } from "./resident-query.ts";
import { climateSampleAt } from "./climate.ts";
import { countries, places, type Place } from "./geography.ts";
import { characterForRole, type CharacterAge, type CharacterSex } from "./characters.ts";
import { politicalSettlementSiteById } from "./political-settlement-access.ts";
import {residenceInteriorSource} from "./residence-interior-source.ts";
import { digest, finalSurfaceAt, GENERATOR_VERSION, resolvedSettlementHomeDoorFor,effectiveSettlementHomeAnchorFor,featuresFor,tileForPosition } from "./world.ts";
import { drainageSegmentsInBounds, RIVER_BANK_HALF_WIDTH_SOURCE } from "./hydrology.ts";
import type { FinalSurface } from "./final-surface.ts";
import { settlementExteriorFor, GUARD_POST_BUILDING_WIDTH_M } from "./settlement-exterior.ts";
import { characterAdviceChangesSince, characterScope, eveningAdviceFor } from "./character-state.ts";
import { createStandingAreaSchedule, createStandingRosterCache, type ResidentTimeRow } from "./resident-local-time-index.ts";
import { activityAt, cachedDailyPlan, dailyStandingActivities, moodAt, personalityFor, scheduledActivitySpanEnd, traitsFor, type ActivityKind, type Mood, type ResidentTraits, type RoutineAnchor } from "./routines.ts";
import { FANTASY_DAY_SECONDS, localDayIndex, localSecondOfDay, localWeekday, TIME_SCALE } from "./clock.ts";
import { familyName, personName } from "./names.ts";
import { sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { transportNetwork, transportRoadsNear } from "./transport-network.ts";
import { transportRoadArcStations } from "./transport-bridge-surface.ts";
import { GOOD_ROAD_WALK_SPEED_MPS } from "./travel.ts";
import type { ResidentSiteVisitJournal } from "./resident-transport-events.ts";
import {
  CANONICAL_METRES_PER_SOURCE_UNIT,
  CANONICAL_PLANET_RADIUS,
  SOURCE_PRESENTATION_WIDTH,
  clampLatitude,
  lonLatToSource,
  normalizeLongitude,
  wrapSourceX,
  sourceToLonLat,
  greatCircleDistance,
  type CanonicalPosition,
} from "./planet.ts";
import { itemExchangeLegal, type TransferVerdict } from "./inventory.ts";
import { WORLD_FOUNDATION_VERSION, WORLD_SEED } from "./config.ts";
import { campaignIdFor, validateCampaign, type CampaignRecord } from "./campaign.ts";
import { inFocusAdmissionArea, type FocusFootprint } from "./focus-locomotion.ts";
import { residentFocusFootprint, trackResidentRoutineWalk, type ResidentFocusCursorReceipt, type ResidentFocusView } from "./resident-focus-route.ts";
import { LivingActiveRouteDependencies, needsLivingRouteObstacleCheck, scheduleTravelEnvelope } from "./living-route-admission.ts";
import {createRouteObstacleEvents,nativeStreetEdge,historicalOwnerClosures,type StreetSelection,type OwnerClosures} from "./route-obstacle-delta.ts";
import {decodeResidentRoadHistory,MAX_ROAD_HISTORY_EVENTS,MAX_ROAD_HISTORY_BYTES,type ResidentRoadHistoryEvent} from "./resident-road-history.ts";
import {ActiveOwnerRoadRoutes,nativeStreetClosureAllows} from "./native-street-route-dependencies.ts";
import type {MutableDeltaStorage} from "./world-entity-delta.ts";

export type ResidentRole =
  | "innkeeper"
  | "merchant"
  | "blacksmith"
  | "farmer"
  | "butcher"
  | "guard-officer"
  | "guard"
  | "artisan"
  | "laborer"
  | "trader"
  | "clergy"
  | "noble"
  | "beggar"
  | "elder";

export type ResidentFoundation = {
  code: string;
  name: string;
  home: string;
  settlement: string;
  homeBuilding: string;
  homeEntrance: string;
  homeOwner: string;
  workplace: string;
  role: ResidentRole;
  gatePost?: string;
  guardShift?: 0 | 1;
  index: number;
  variant: number;
  birthDay: number;
  appearance: {
    silhouette: number;
    hair: number;
    clothing: number;
  };
  /** Illustrated character type (public/characters/<character>.webp); its sex and age match the picture. */
  character: string;
  sex: CharacterSex;
  ageGroup: CharacterAge;
  /** Seeded ability scores, personality and temperament (see routines.ts). */
  traits: ResidentTraits;
  /** The resident's own house lot and real workplace, metres east/north of the settlement centre. */
  homeOffset: { eastM: number; northM: number };
  workOffset: { eastM: number; northM: number };
};

export type HomeIndoorTiming = Readonly<{dayStartTick:number;arrivedTick?:number;departureTick?:number;entryActivity?:ActivityKind}>;
export type Resident = ResidentFoundation & {
  /** False when no legal house door or scheduled surface exists; never render or claim travel. */
  grounded: boolean;
  position: CanonicalPosition;
  x: number;
  z: number;
  task: string;
  route: string;
  /** What the daily routine is doing now, and whether that happens inside a building. */
  activity: ActivityKind;
  indoors: boolean;
  /** Actual completed outdoor home-entry leg (not the room pose). Initial
   * daily home intent alone carries no arrival; a lazy query may prove carryover. */
  homeIndoorTiming?: HomeIndoorTiming;
  mood: Mood;
  /** Current routine step: local start/end second and progress 0-1. */
  activityStart: number;
  activityEnd: number;
  activityProgress: number;
  /** While walking between places: share of the street route covered (0-1) and its length. */
  travelProgress?: number;
  travelDistanceM?: number;
  /** While walking: source x/z points along the legal street path for the next TIME_SCALE fantasy seconds (the next real second), so the drawn actor follows corners instead of a chord. */
  walkAhead?: { x: number; z: number }[];
};

export type HomeIndoorArrivalReceipt=Readonly<{resident:Resident;tick:number}>;
const homeIndoorArrivals=new WeakSet<object>();
function certifyHomeIndoorArrival(resident:Resident,tick:number):HomeIndoorArrivalReceipt{
  const value=Object.freeze({resident:Object.freeze({...resident,homeIndoorTiming:Object.freeze({...resident.homeIndoorTiming!})}),tick});homeIndoorArrivals.add(value);return value;
}
export function isHomeIndoorArrivalReceipt(receipt:HomeIndoorArrivalReceipt){return homeIndoorArrivals.has(receipt);}

/** A current scheduled-home fact is NOT an observed entry or arrival. A
 * different brand prevents it from authorizing any indoor walking path. */
export type HomeIndoorCurrentOccupancyReceipt=Readonly<{kind:"scheduled-home-current";resident:Resident;tick:number}>;
const homeIndoorCurrentOccupancy=new WeakSet<object>();
function certifyHomeIndoorCurrentOccupancy(resident:Resident,tick:number):HomeIndoorCurrentOccupancyReceipt|undefined{
 if(!hasCurrentHomeSleepFact(resident,tick))return;
 const value=Object.freeze({kind:"scheduled-home-current" as const,
   resident:Object.freeze({...resident,homeIndoorTiming:Object.freeze({...resident.homeIndoorTiming!})}),tick});
 homeIndoorCurrentOccupancy.add(value);return value;
}
export function isHomeIndoorCurrentOccupancyReceipt(receipt:HomeIndoorCurrentOccupancyReceipt){return homeIndoorCurrentOccupancy.has(receipt);}


export type CountryState = {
  code: string;
  population: number;
  grain: number;
  lastTick: number;
  tier: "live" | "interested" | "coarse";
};

type GuardAssignment = {
  gatePost: string;
  gateIndex: number;
  slot: number;
  shift: 0 | 1;
};

export type QueryStats = {
  settlements: number;
  candidateResidents: number;
  evaluatedResidents: number;
  returnedResidents: number;
  /** True when the scan stopped at its evaluation budget instead of exhausting
   * the view. The returned residents are still exact SEED facts; only the set is
   * bounded. Never set for a completed exact query. */
  bounded?: boolean;
};

type ResidentBucketBounds = { bx0: number; bx1: number; bz0: number; bz1: number };
type ResidentSpatialIndex = {
  // Equivalent to inserting every resident in all cells of its SEED-derived
  // bounding rectangle, without allocating those potentially thousands of
  // string-keyed cells for each cold city query.
  // Sparse at original SEED indices when a worker owns only one shard.
  // An absent bound is not a resident and can never become a candidate.
  bounds: (ResidentBucketBounds | undefined)[];
  population: number;
};
/** Exact bucket-rectangle intersection; preserves all original candidates. */
export function residentBucketBoundsOverlap(a: ResidentBucketBounds, b: ResidentBucketBounds): boolean {
  return a.bx0 <= b.bx1 && a.bx1 >= b.bx0 &&
    a.bz0 <= b.bz1 && a.bz1 >= b.bz0;
}

const SERVICE_ROLES: readonly ResidentRole[] = [
  "innkeeper",
  "merchant",
  "blacksmith",
  "farmer",
  "butcher",
  "guard-officer",
];
/** Weighted townsfolk mix (per 100): farmers and craft/labour dominate; clergy, nobles and beggars are few. */
// Keep the seeded role slots stable: former child slots now select adult labourers.
const CITIZEN_ROLES: readonly ResidentRole[] = ([
  ["farmer", 24], ["artisan", 22], ["laborer", 21], ["trader", 8], ["laborer", 9], ["elder", 7],
  ["clergy", 3], ["beggar", 3], ["noble", 2],
] as const).flatMap(([role, weight]) => Array.from({ length: weight }, () => role));
const ROLE_WORKPLACE: Readonly<Record<ResidentRole, string>> = {
  innkeeper: "INN",
  merchant: "MARKET",
  blacksmith: "BLACKSMITH",
  farmer: "FARMSTEAD",
  butcher: "BUTCHER",
  "guard-officer": "GUARD_OFFICE",
  guard: "GUARD_POST",
  artisan: "WORKSHOP",
  laborer: "YARD",
  trader: "MARKET",
  clergy: "CHAPEL",
  noble: "KEEP",
  beggar: "MARKET",
  elder: "HOME",
};
const DAY_SECONDS = 86_400;
const HOUR = 3_600;
const PLACE_BUCKET_SOURCE = 128;
const RESIDENT_BUCKET_SOURCE = 4;
const MAX_RESIDENT_ROAM_M = 3600; // Includes a bounded walk to outlying fishing/woodland work.
const MAX_RESIDENT_ROAM_SOURCE =
  MAX_RESIDENT_ROAM_M / CANONICAL_METRES_PER_SOURCE_UNIT;
const DEFAULT_VISIBLE_LIMIT = 128;
export const RESIDENTIAL_CAPACITY = 1;

export const populationOf = (place: Place) =>
  place.kind === "city" ? 2400 : 80;

const tangentMetrics = new Map<
  string,
  { radiansPerEastM: number; radiansPerNorthM: number }
>();
function metricsFor(place: Place) {
  let result = tangentMetrics.get(place.code);
  if (!result) {
    const cosLat = Math.max(1e-9, Math.abs(Math.cos(place.canonicalPosition.lat)));
    result = {
      radiansPerEastM: 1 / (CANONICAL_PLANET_RADIUS * cosLat),
      radiansPerNorthM: 1 / CANONICAL_PLANET_RADIUS,
    };
    tangentMetrics.set(place.code, result);
  }
  return result;
}
function canonicalOffset(
  place: Place,
  eastM: number,
  northM: number,
): CanonicalPosition {
  const metrics = metricsFor(place);
  return {
    lon: normalizeLongitude(
      place.canonicalPosition.lon + eastM * metrics.radiansPerEastM,
    ),
    lat: clampLatitude(
      place.canonicalPosition.lat + northM * metrics.radiansPerNorthM,
    ),
    elevation: place.canonicalPosition.elevation,
  };
}

/** Metres east/north of the settlement centre for a source-space point (inverse of canonicalOffset). */
export function offsetForSource(place: Place, x: number, z: number) {
  const metrics = metricsFor(place), ll = sourceToLonLat(x, z);
  return {
    eastM: normalizeLongitude(ll.lon - place.canonicalPosition.lon) / metrics.radiansPerEastM,
    northM: (ll.lat - place.canonicalPosition.lat) / metrics.radiansPerNorthM,
  };
}
type Offset = { eastM: number; northM: number };
type ActivitySite = Offset & { id: string; label: string };
/** A shared outdoor standing ground (square, trading pitch, garden, field, gate post...): residents stand on seeded slots inside it. */
type StandArea = { key: string; eastM: number; northM: number; radiusM: number; kerbM: number; clearM: number; field?: boolean };
type SlotState = { valid: Offset[]; next: number; exhausted: boolean; rivals?: StandArea[] };
type StreetSegment = { ax: number; az: number; bx: number; bz: number; halfM: number };
type StandTable = {
  /** Raw canonical rank/index pairs; order each ground only if someone stands there. */
  users: Map<string, number[]>;
  slots: Map<string, Map<number, number>>;
};
type NatureCatalog=Readonly<{fishing:readonly ActivitySite[];woodland:readonly ActivitySite[];maintenance:readonly ActivitySite[]}>;
type SettlementAnchors = {
  markets: ActivitySite[]; gardens: ActivitySite[]; fieldsSites: ActivitySite[]; nature?: NatureCatalog; inn: Offset; market: Offset; plaza: Offset; keep: Offset; services: Map<string, Offset>; posts: Offset[][];
  /** Standing grounds by anchor coordinates, all of them (each once), the slots generated so far, street segments in metres and the resident-to-slot table. */
  areas: Map<string, StandArea>; areaList: StandArea[]; slots: Map<string, SlotState>; streetCells?: Map<string, StreetSegment[]>; stand?: StandTable;
};
const coordKey = (offset: Offset) => `${offset.eastM.toFixed(2)}/${offset.northM.toFixed(2)}`;
/** Width of the pavement beside a street (mirrors world.ts): nobody stands on the road or its pavement. */
const STREET_CLEAR_M = 1.8;
/** Golden-angle (Vogel) spiral constant: neighbouring slots are at least 0.9 m apart. */
const SLOT_SPIRAL = 0.6;
const SLOT_GAP_M = 0.9;
/** Registers a standing ground at an anchor (the first one registered at a spot wins). */
function standArea(anchors: SettlementAnchors, centre: Offset, radiusM: number, kerbM = STREET_CLEAR_M, clearM = 0, key = coordKey(centre)) {
  const taken = anchors.areas.get(coordKey(centre));
  if (taken) return taken;
  const made: StandArea = { key, eastM: centre.eastM, northM: centre.northM, radiusM, kerbM, clearM };
  anchors.areas.set(coordKey(centre), made); anchors.areaList.push(made);
  return made;
}
const anchorCache = new Map<string, SettlementAnchors>();
/** Real public places of the focused settlement (inn, market, well square, keep, workshops, fields, gate posts); bounded cache. */
function settlementAnchors(place: Place): SettlementAnchors {
  const cached = anchorCache.get(place.code);
  if (cached) return cached;
  const plan = settlementExteriorFor(place), at = (point: { x: number; z: number } | undefined) => point ? offsetForSource(place, point.x, point.z) : { eastM: 0, northM: 0 },
    plotPoint = (kind: string, service?: string) => plan.plots.find((plot) => plot.kind === kind && (!service || plot.service === service))?.candidates[0],
    services = new Map<string, Offset>();
  for (const plot of plan.plots) if (plot.kind === "service" && plot.service) services.set(plot.service, at(plot.candidates[0]));
  // Public trading pitches at street edges, spread through neighbourhoods and thinned evenly over all streets.
  const allPitches = plan.streets.flatMap(street => street.points.slice(0, -1).flatMap((point, i) => {
    if (i % Math.max(1, Math.ceil(street.points.length / 4))) return [];
    const next = street.points[i + 1], scale = sourceUnitsPerMetreAt(point.z),
      dx = wrapSourceX(next.x - point.x) / scale.x, dz = (next.z - point.z) / scale.z,
      length = Math.hypot(dx, dz);
    if (length < 6) return [];
    const side = (i % 2 ? -1 : 1) * (street.width * CANONICAL_METRES_PER_SOURCE_UNIT * .5 + .7);
    return [{ ...at({ x: wrapSourceX(point.x + (next.x - point.x) * .5 - dz / length * side * scale.x),
      z: (point.z + next.z) * .5 + dx / length * side * scale.z }),
      id: `${street.id}/TRADING/${i}`, label: "Trading along the high street" }];
  })).filter(site => outdoorSiteLegal(place, site)),
    pitchCap = place.kind === "city" ? 64 : 16,
    pitches = allPitches.length <= pitchCap ? allPitches : Array.from({ length: pitchCap }, (_, i) => allPitches[Math.floor(i * allPitches.length / pitchCap)]);
  const anchors: SettlementAnchors = {
    inn: at(plotPoint("service", "inn")), market: at(plotPoint("service", "market")),
    plaza: at(plotPoint("well")), keep: at(plotPoint("keep")), services,
    markets: pitches,
    gardens: plan.plots.filter(plot => plot.kind === "garden").map(plot => ({ ...at(plot.candidates[0]), id: plot.id, label: "Neighbourhood garden" })).filter(site => outdoorSiteLegal(place, site)),
    fieldsSites: plan.plots.filter(plot => plot.kind === "field").flatMap(plot => {
      // Separate working patches across a real cultivated plot, not one shared centre.
      const width = plot.width * CANONICAL_METRES_PER_SOURCE_UNIT,
        depth = plot.depth * CANONICAL_METRES_PER_SOURCE_UNIT;
      const columns = place.kind === "city" ? 5 : 3, rows = place.kind === "city" ? 5 : 2;
      return Array.from({ length: columns * rows }, (_, i) => {
        const x = ((i % columns + .5) / columns - .5) * width * .75, z = ((Math.floor(i / columns) + .5) / rows - .5) * depth * .75;
        return { ...at({ x: plot.candidates[0].x + (Math.cos(plot.yawRad) * x + Math.sin(plot.yawRad) * z) * sourceUnitsPerMetreAt(plot.candidates[0].z).x,
            z: plot.candidates[0].z + (-Math.sin(plot.yawRad) * x + Math.cos(plot.yawRad) * z) * sourceUnitsPerMetreAt(plot.candidates[0].z).z }),
          id: `${plot.id}/PATCH/${i}`, label: plot.fieldForm === "orchard" ? "Tending the orchard" : "Working the farm" };
      }).filter(site => outdoorSiteLegal(place, site));
    }),
    posts: plan.gates.map((gate) => (gate.guardPosts.length ? gate.guardPosts : [gate]).map((post) => at(post))),
    areas: new Map(), areaList: [], slots: new Map(),
  };
  // Standing grounds sized by the real footprint: the well square 12 m, service plots and the keep by their half size,
  // gardens by their plot, one shared ground per field, trading pitches and gate posts small.
  const area = (centre: Offset, radiusM: number, kerbM = STREET_CLEAR_M, clearM = 0, key = coordKey(centre)) => standArea(anchors, centre, radiusM, kerbM, clearM, key),
    half = (plot: { widthM?: number; depthM?: number }) => Math.min(plot.widthM ?? 8, plot.depthM ?? 8) / 2;
  area(anchors.plaza, 12, STREET_CLEAR_M, 1.9);
  // Field patches are already generated in canonical plot/patch order. Group
  // them once instead of rescanning the entire field roster for every plot
  // during cold settlement setup; preserve the original IDs and area order.
  const fieldPatchesByPlot = new Map<string, typeof anchors.fieldsSites>();
  for (const patch of anchors.fieldsSites) {
    const plotId = patch.id.slice(0, patch.id.lastIndexOf("/PATCH/")),
      patches = fieldPatchesByPlot.get(plotId);
    if (patches) patches.push(patch);
    else fieldPatchesByPlot.set(plotId, [patch]);
  }
  for (const plot of plan.plots) {
    if (plot.kind === "service" || plot.kind === "keep") area(at(plot.candidates[0]), Math.max(2.5, Math.min(12, half(plot) - .5)));
    else if (plot.kind === "garden") area(at(plot.candidates[0]), Math.max(1.8, Math.min(3.2, half(plot) + .6)));
    else if (plot.kind === "field") {
      const field = area(at(plot.candidates[0]), Math.max(3, Math.min(12, half(plot) * .85)), STREET_CLEAR_M, 0, plot.id);
      field.field = true;
      for (const patch of fieldPatchesByPlot.get(plot.id) ?? [])
        if (!anchors.areas.has(coordKey(patch))) anchors.areas.set(coordKey(patch), field);
    }
  }
  for (const post of anchors.posts.flat()) area(post, 2.5);
  for (const site of anchors.markets) area(site, 4.5, .4);
  anchorCache.set(place.code, anchors);
  while (anchorCache.size > 16) anchorCache.delete(anchorCache.keys().next().value!);
  return anchors;
}
/** Check the canonical dry traversable surface once when choosing an activity destination. */
function outdoorSiteLegal(place: Place, offset: Offset) {
  const ll = canonicalOffset(place, offset.eastM, offset.northM), source = lonLatToSource(ll.lon, ll.lat), surface = finalSurfaceAt(source.x, source.z);
  return surface.walkable && surface.water.kind === "none" && surface.groundHeight > .1;
}
// Bounded shared cache of the original, physically verified immutable nature
// site catalog. Geometry anchor eviction need not repeat route searches. This
// is current-process SEED foundation data only, not a persistent route receipt.
const retainedNatureSites=createStandingRosterCache<NatureCatalog>(64,1024*1024);
let natureSiteBuilds=0;
export function residentNatureCatalogCacheEvidence(){return {...retainedNatureSites.stats(),builds:natureSiteBuilds};}
function installNatureCatalog(anchors:SettlementAnchors,catalog:NatureCatalog){
  for(const site of [...catalog.fishing,...catalog.woodland,...catalog.maintenance])standArea(anchors,site,2.5);
  return anchors.nature=catalog;
}
/** Bounded, lazy habitat search; no fishing inland without a shore, no invented hunting site. */
export function natureSites(place: Place):NatureCatalog {
  const anchors = settlementAnchors(place);
  if (anchors.nature) return anchors.nature;
  const retained=retainedNatureSites.read(place.code);
  if(retained)return installNatureCatalog(anchors,retained);
  natureSiteBuilds++;
  const fishing: ActivitySite[] = [], woodland: ActivitySite[] = [], plan = settlementExteriorFor(place);
  // A streetless plan must stay unreachable, even when the gate corridor is dry.
  // Convert/scan street vertices only if no verified gate corridor reaches the
  // habitat; most dry routes need neither costly scan.
  const hasStreetPoints = plan.streets.some(street => street.points.length > 0);
  let streetPoints: Offset[] | undefined;
  // An exterior bank is not a reachable workplace merely because it is dry
  // from a gate. First prove that the actual internal SEED streets can reach
  // that gate from the town square. Resolve at most two approaches, once per
  // lazy settlement, then reuse them for all bounded habitat candidates.
  const connectedGates = plan.gates
    .map(gate => offsetForSource(place, gate.x, gate.z))
    .filter(gate => streetPath(place, anchors.plaza, gate, false) !== null);
  const reachable = (point: Offset) => {
    if (!hasStreetPoints) return false;
    // Most real field/shore work is directly accessible outside a SEED gate.
    // Validate those corridors against continuous metre-spaced final-surface
    // ground/decks first, without running a whole-graph A* for every candidate.
    for (const gate of connectedGates)
      if (legalStreetSegment(place, gate, point)) return true;
    const points = streetPoints ??= plan.streets.flatMap(street =>
      street.points.map(p => offsetForSource(place, p.x, p.z)));
    const start = points.reduce<Offset | undefined>((best, p) => !best || Math.hypot(p.eastM-point.eastM,p.northM-point.northM) < Math.hypot(best.eastM-point.eastM,best.northM-point.northM) ? p : best, undefined);
    if (!start) return false;
    // Cheap coarse negative only: a wet direct chord is not proof that the
    // same SEED site is unreachable via a real road bridge. Do not run the
    // expensive bridge-road query at every ordinarily dry candidate.
    const distance = Math.hypot(start.eastM - point.eastM, start.northM - point.northM),
      probes = Math.max(1, Math.ceil(distance / 20));
    let directGroundHint = true;
    for (let i = 1; i <= probes; i++) {
      if (!outdoorSiteLegal(place, {
        eastM: start.eastM + (point.eastM - start.eastM) * i / probes,
        northM: start.northM + (point.northM - start.northM) * i / probes,
      })) { directGroundHint = false; break; }
    }
    if (!directGroundHint) {
      // A candidate across water may be reached only from the inhabited
      // town's actual connected gate along an existing, metrically proven
      // SEED bridge. No second graph or imaginary bank crossing is accepted.
      for (const gate of connectedGates)
        if (residentTransportBridgePath(place, gate, point)) return true;
      return false;
    }
    // A route from a nearby orphaned street to the bank is not proof that
    // anyone can get there from the inhabited settlement's connected streets.
    return streetPath(place, start, point) !== null &&
      streetPath(place, anchors.plaza, start, false) !== null;
  };
  for (let i = 0; i < 48; i++) {
    const angle = i * 2.399963229728653 + (digest(`${place.code}/HABITAT`) % 360) * Math.PI / 180,
      radius = [Math.max(65, plan.radiusM + 24), 900, 2400, 3500][i % 4],
      point = { eastM: Math.cos(angle) * radius, northM: Math.sin(angle) * radius },
      ll = canonicalOffset(place, point.eastM, point.northM), source = lonLatToSource(ll.lon, ll.lat), surface = finalSurfaceAt(source.x, source.z);
    if (!surface.walkable || surface.water.kind !== "none" || surface.groundHeight <= .1 || (surface.reservedUse && surface.reservedUse !== place.code)) continue;
    // One point may qualify for woodland and shore work: reuse its identical
    // gate/bridge/final-surface verdict without repeating any route search.
    let verified: boolean | undefined;
    const reachableOnce = () => verified ??= reachable(point);
    if (surface.vegetationDensityScale > .5 && climateSampleAt(ll, surface.groundHeight).forestFamily && woodland.length < 8 && reachableOnce())
      woodland.push({ ...point, id: `${place.code}/WOODLAND/${i}`, label: "Working in the woodland" });
    if (fishing.length < 8 && [0, 1, 2, 3, 4, 5, 6, 7].some(n => {
      const near = canonicalOffset(place, point.eastM + Math.cos(n * Math.PI / 4) * 12, point.northM + Math.sin(n * Math.PI / 4) * 12), p = lonLatToSource(near.lon, near.lat);
      return finalSurfaceAt(p.x, p.z).water.kind !== "none";
    }) && reachableOnce()) fishing.push({ ...point, id: `${place.code}/SHORE/${i}`, label: "Fishing from the bank" });
  }
  // Ordinary labour includes upkeep of physically existing bridges. A far
  // bank is work only when a real SEED gate connects to an actual wet deck
  // and the same canonical road leads all the way to a dry bank station.
  // One local bridge and one small outdoor worksite per village: this never
  // constructs a bridge or derives a path from a screen-space icon.
  const maintenance: ActivitySite[] = [];
  if (place.kind === "village" && connectedGates.length) {
    const scale = sourceUnitsPerMetreAt(place.z),
      roads = transportRoadsNear(place.x, place.z,
        Math.min(16_384, 3800 * Math.max(scale.x, scale.z)), 12),
      bridgeRoads = new Map(roads.map(road => [road.code, road])),
      candidates = transportNetwork.bridges
        .filter(bridge => bridgeRoads.has(bridge.roadCode) &&
          Math.hypot(offsetForSource(place, bridge.x, bridge.z).eastM,
            offsetForSource(place, bridge.x, bridge.z).northM) < 3500)
        .sort((a, b) => compareText(a.code, b.code));
    for (const bridge of candidates.slice(0, 3)) {
      const center = finalSurfaceAt(bridge.x, bridge.z);
      if (center.water.kind === "none" || !residentWalkableSurface(center)) continue;
      const owner = bridgeRoads.get(bridge.roadCode)!,
        banks = transportRoadArcStations(owner.centerline, bridge.x, bridge.z,
          -(bridge.spanM / 2 + 24), bridge.spanM / 2 + 24, 1),
        bridgeOffset = offsetForSource(place, bridge.x, bridge.z);
      for (const [bankIndex, bank] of banks.entries()) {
        const site = offsetForSource(place, bank.x, bank.z);
        if (!outdoorSiteLegal(place, site)) continue;
        for (const gate of connectedGates) {
          const route = residentTransportBridgePath(place, gate, site);
          if (!route) continue;
          // Confirm the executed polyline actually reaches the original
          // water-spanning bridge, not an unrelated same-bank road branch.
          const crossesDeck = route.slice(1).some((to, i) => {
            const from = route[i], dx = to.eastM - from.eastM,
              dz = to.northM - from.northM, length2 = dx * dx + dz * dz,
              t = length2 ? Math.max(0, Math.min(1,
                ((bridgeOffset.eastM - from.eastM) * dx +
                  (bridgeOffset.northM - from.northM) * dz) / length2)) : 0;
            return Math.hypot(from.eastM + dx * t - bridgeOffset.eastM,
              from.northM + dz * t - bridgeOffset.northM) <= 2;
          });
          if (!crossesDeck) continue;
          maintenance.push({ ...site, id: `${bridge.code}/MAINTENANCE/BANK/${bankIndex}`,
            label: "Maintaining the bridge approach" });
          break;
        }
        if (maintenance.length) break;
      }
      if (maintenance.length) break;
    }
  }
  // Shared real outdoor slots remain SEED-indexed; no fabricated workers.
  // Freeze only the small generated facts, not the native mutable anchor/slot
  // maps. Reinstall the exact same order against fresh local anchors.
  const immutable=(sites:ActivitySite[])=>Object.freeze(sites.map(site=>Object.freeze({...site}))),
    catalog=Object.freeze({fishing:immutable(fishing),woodland:immutable(woodland),maintenance:immutable(maintenance)});
  let weight=128;for(const site of [...catalog.fishing,...catalog.woodland,...catalog.maintenance])weight+=192+2*(site.id.length+site.label.length);
  retainedNatureSites.remember(place.code,catalog,weight);
  return installNatureCatalog(anchors,catalog);
}
/** Select the identical nearest three as stable distance-sort, without sorting
 * and allocating a full settlement-wide garden/market list for every resident. */
export function threeNearestOffsets<T extends Offset>(candidates: readonly T[], home: Offset): T[] {
  const closest: { site: T; distance: number }[] = [];
  for (const site of candidates) {
    const distance = Math.hypot(site.eastM - home.eastM, site.northM - home.northM);
    let slot = 0;
    // Equal distances retain original SEED site order, matching stable Array.sort.
    while (slot < closest.length && closest[slot].distance <= distance) slot++;
    if (slot >= 3) continue;
    closest.splice(slot, 0, { site, distance });
    if (closest.length > 3) closest.pop();
  }
  return closest.map(entry => entry.site);
}
/** These immutable SEED destinations are requested repeatedly by cold spatial
 * indexing, standing-slot rosters and prior-day routine replay. Cache the exact
 * home offset as well as resident identity: an alternate legally resolved door
 * must never inherit a different starting home's selected site. Bounded across
 * settlements; no actor state, routing verdict or sampled surface is cached. */
const neighbourhoodSiteCache = new Map<string, ActivitySite>();
export function neighbourhoodSite(place: Place, foundation: Pick<ResidentFoundation, "code" | "homeOffset">, kind: "garden" | "market"): ActivitySite {
  const key = `${foundation.code}|${kind}|${foundation.homeOffset.eastM},${foundation.homeOffset.northM}`,
    cached = neighbourhoodSiteCache.get(key);
  if (cached) return cached;
  const anchors = settlementAnchors(place),
    nearby = threeNearestOffsets(kind === "garden" ? anchors.gardens : anchors.markets, foundation.homeOffset),
    selected = nearby[digest(`${foundation.code}/${kind}`) % nearby.length] ?? { ...(kind === "garden" ? anchors.plaza : anchors.market), id: `${place.code}/${kind.toUpperCase()}`, label: kind === "garden" ? "Town square" : "Market" };
  neighbourhoodSiteCache.set(key, selected);
  if (neighbourhoodSiteCache.size > 4096)
    neighbourhoodSiteCache.delete(neighbourhoodSiteCache.keys().next().value!);
  return selected;
}
function gardenSite(place: Place, foundation: Pick<ResidentFoundation, "code" | "homeOffset">): ActivitySite {
  return neighbourhoodSite(place, foundation, "garden");
}
/** Real guard assignments belong to the exact SEED gate geometry.
 * The old independent GATE_COUNT/STAFF hashes disagreed with physical
 * gate/guard-post generation (especially in cities). Never create a duty
 * assignment for a nonexistent post or leave a generated gate unstaffed.
 * This tiny derived roster cache is disposable, not a truth source. */
const gateRosterCache = new Map<string, readonly number[]>();
function gateRosterFor(place: Place): readonly number[] {
  let counts = gateRosterCache.get(place.code);
  if (counts) return counts;
  counts = settlementExteriorFor(place).gates.map(gate => Math.max(1, gate.guardPosts.length));
  gateRosterCache.set(place.code, counts);
  while (gateRosterCache.size > 16) gateRosterCache.delete(gateRosterCache.keys().next().value!);
  return counts;
}
export function gateCountFor(place: Place) {
  return gateRosterFor(place).length;
}
export function guardsPerGateFor(place: Place, gateIndex: number) {
  return gateRosterFor(place)[gateIndex] ?? 0;
}
function guardAssignmentFor(
  place: Place,
  residentIndex: number,
): GuardAssignment | undefined {
  let cursor = SERVICE_ROLES.length;
  const gateCount = gateCountFor(place);
  for (let gateIndex = 0; gateIndex < gateCount; gateIndex++) {
    const slots = guardsPerGateFor(place, gateIndex);
    for (let slot = 0; slot < slots; slot++)
      for (const shift of [0, 1] as const) {
        if (residentIndex === cursor)
          return {
            gatePost: `${place.code}/GATE/${gateIndex}/POST/${slot}`,
            gateIndex,
            slot,
            shift,
          };
        cursor++;
      }
  }
  return undefined;
}
function residentRoleFor(place: Place, index: number): ResidentRole {
  if (index < SERVICE_ROLES.length) return SERVICE_ROLES[index];
  if (guardAssignmentFor(place, index)) return "guard";
  return CITIZEN_ROLES[
    digest(`${place.code}/RESIDENT/${index}/ROLE`) % CITIZEN_ROLES.length
  ];
}
/** The designated bridge-maintenance labourer is immutable SEED identity.
 * Resolve its first eligible slot once per settlement rather than rescanning
 * up to 74 seeded roles for every other labourer's workplace during cold
 * spatial-index construction. Cache only the seed-derived index, never actor state. */
const firstMaintenanceLaborerByPlace = new Map<string, number | undefined>();
function firstMaintenanceLaborerFor(place: Place): number | undefined {
  if (firstMaintenanceLaborerByPlace.has(place.code)) return firstMaintenanceLaborerByPlace.get(place.code);
  const limit = Math.min(80, populationOf(place));
  let first: number | undefined;
  for (let i = SERVICE_ROLES.length; i < limit; i++) {
    if (residentRoleFor(place, i) === "laborer") { first = i; break; }
  }
  firstMaintenanceLaborerByPlace.set(place.code, first);
  while (firstMaintenanceLaborerByPlace.size > 8)
    firstMaintenanceLaborerByPlace.delete(firstMaintenanceLaborerByPlace.keys().next().value!);
  return first;
}
/** The real building or plot where a resident works. */
function workOffsetFor(place: Place, index: number, role: ResidentRole, assignment: GuardAssignment | undefined, home: Offset, character: string): Offset {
  const anchors = settlementAnchors(place), pick = <T>(list: readonly T[], salt: string) => list[digest(`${place.code}/RESIDENT/${index}/${salt}`) % list.length];
  if (assignment && anchors.posts.length) {
    const gate = settlementExteriorFor(place).gates[assignment.gateIndex],
      posts = anchors.posts[assignment.gateIndex % anchors.posts.length],
      post = posts[assignment.slot % posts.length];
    if (!gate) return post;
    // Guard-post features are real roofed buildings centred ON their SEED
    // post anchors. The earlier "outdoor" guard at that exact centre was
    // invisible under the roof. The lawful duty station is a fixed cleared
    // point beside the gate opening, inside the border and outside both the
    // guardhouse roof and the gate arch. The actual route and final surface
    // must still validate; this never teleports or invents a guard.
    const gateCentre = offsetForSource(place, gate.x, gate.z),
      dx = gateCentre.eastM - post.eastM,
      dz = gateCentre.northM - post.northM,
      distance = Math.hypot(dx, dz);
    if (!distance) return post;
    const clear = GUARD_POST_BUILDING_WIDTH_M / 2 + 1.75;
    return {
      eastM: post.eastM + dx / distance * clear - Math.cos(gate.bearingRad) * clear,
      northM: post.northM + dz / distance * clear - Math.sin(gate.bearingRad) * clear,
    };
  }
  const service = (name: string) => anchors.services.get(name) ?? anchors.market;
  switch (role) {
    case "innkeeper": return anchors.inn;
    case "merchant": return anchors.market;
    case "trader": case "beggar": return neighbourhoodSite(place, {code: `${place.code}/RESIDENT/${index}`, homeOffset: home}, "market");
    case "blacksmith": return service("blacksmith");
    case "butcher": return service("butcher");
    case "guard-officer": return service("guard-office");
    case "farmer": return index < SERVICE_ROLES.length || !anchors.fieldsSites.length ? service("farmstead") : pick(anchors.fieldsSites, "FIELD");
    case "laborer": {
      const fishing = character.startsWith("fisherman"),
        woodland = /^(hunter|woodcutter|herbalist)/.test(character),
        // Only this original first SEED labourer could be reassigned to real
        // bridge upkeep; all other ordinary labourers always used fields/home.
        maintenanceCandidate = place.kind === "village" && index === firstMaintenanceLaborerFor(place);
      // Habitat lookup is expensive: it builds verified final-surface routes.
      // Do not do it for a generic field worker who cannot use any habitat,
      // but never skip it for the canonical bridge candidate or nature trades.
      if (!fishing && !woodland && !maintenanceCandidate)
        return anchors.fieldsSites.length ? pick(anchors.fieldsSites, "FIELD") : home;
      const habitat = natureSites(place),
        sites = fishing ? habitat.fishing : woodland ? habitat.woodland : [];
      const firstLaborer = habitat.maintenance.length ? firstMaintenanceLaborerFor(place) : undefined;
      if (index === firstLaborer) return habitat.maintenance[0];
      return sites.length ? pick(sites, "TRADE") : anchors.fieldsSites.length ? pick(anchors.fieldsSites, "FIELD") : home;
    }
    // City ministries use the existing legal neighbourhood garden shrines.
    // A small central clerical presence remains at the original civic well;
    // the former one-in-three allocation made dozens stand at one tiny square.
    case "clergy": {
      if (place.kind !== "city" || !anchors.gardens.length ||
          !(digest(`${place.code}/RESIDENT/${index}/SHRINE`) % 17)) return anchors.plaza;
      const shrine: ActivitySite = { ...neighbourhoodSite(place, { code: `${place.code}/RESIDENT/${index}`, homeOffset: home }, "garden"), label: "Tending the shrine" };
      return shrine;
    }
    case "noble": return anchors.keep;
    default: return home; // artisans keep their workshop at home; elders have no workplace
  }
}

/** Exact immutable fields required for spatial indexing, before the character
 * is actually inspected. Building all 2,400 full biographies per cold city
 * query needlessly computes names, birthdays, appearance and traits. */
function uncachedResidentSpatialFactsAt(
  place: Place, index: number,
  exteriorPlan?: ReturnType<typeof settlementExteriorFor>,
) {
  const code = `${place.code}/RESIDENT/${index}`,
    role = residentRoleFor(place, index),
    assignment = guardAssignmentFor(place, index),
    waterContext = politicalSettlementSiteById.get(place.id)?.waterContext,
    character = characterForRole(role, digest(`${code}/CHARACTER`),
      waterContext === "coast" || waterContext === "freshwater-lake"),
    homeLot = effectiveSettlementHomeAnchorFor(place, index, exteriorPlan),
    homeOffset = offsetForSource(place, homeLot.x, homeLot.z),
    workOffset = workOffsetFor(place, index, role, assignment, homeOffset, character.key);
  return { code, role, index, assignment, character, homeOffset, workOffset };
}
/** Shared immutable per-resident home/work facts used by both the cold
 * spatial index and the standing-slot roster. The first traversal computes
 * each exact SEED-derived offset once; subsequent views never cache actor
 * positions, route legality, or simulation-time decisions. */
const residentSpatialFactsCache = new Map<string, ReturnType<typeof uncachedResidentSpatialFactsAt>>();
function residentSpatialFactsAt(
  place: Place, index: number,
  exteriorPlan?: ReturnType<typeof settlementExteriorFor>,
) {
  const code = `${place.code}/RESIDENT/${index}`,
    cached = residentSpatialFactsCache.get(code);
  if (cached) return cached;
  const facts = uncachedResidentSpatialFactsAt(place, index, exteriorPlan);
  residentSpatialFactsCache.set(code, facts);
  if (residentSpatialFactsCache.size > 3200)
    residentSpatialFactsCache.delete(residentSpatialFactsCache.keys().next().value!);
  return facts;
}

/** Standing-slot rankings need canonical role, traits and anchor offsets, not
 * thousands of full city biographies, birthdays or appearance sprites.
 * Preserve exactly the inputs used by residentFoundationAt + dailyPlan. */
export function residentStandSeedFor(
  place: Place, index: number,
  exteriorPlan?: ReturnType<typeof settlementExteriorFor>,
): Pick<ResidentFoundation, "code" | "role" | "ageGroup" | "guardShift" | "traits" | "homeOffset" | "workOffset"> {
  if (!Number.isInteger(index) || index < 0 || index >= populationOf(place))
    throw new RangeError(`Resident index ${index} is outside ${place.code}`);
  const code = `${place.code}/RESIDENT/${index}`,
    full = residentFoundationCache.get(code);
  if (full) return { code: full.code, role: full.role, ageGroup: full.ageGroup,
    guardShift: full.guardShift, traits: full.traits,
    homeOffset: full.homeOffset, workOffset: full.workOffset };
  const seeded = residentSpatialFactsAt(place, index, exteriorPlan);
  return { code: seeded.code, role: seeded.role, ageGroup: seeded.character.age,
    guardShift: seeded.assignment?.shift,
    traits: traitsFor(seeded.code, seeded.role, seeded.character.age),
    homeOffset: seeded.homeOffset, workOffset: seeded.workOffset };
}

/** Expensive immutable SEED identities are shared by the spatial index, standing-slot
 * roster and route evaluation. Cache data, never a mutable Simulation position.
 * The bounded cache only changes reconstruction cost, not identity or output. */
const residentFoundationCache = new Map<string, ResidentFoundation>();
const RESIDENT_FOUNDATION_CACHE_LIMIT = 3200;
export function residentFoundationAt(
  place: Place,
  index: number,
  exteriorPlan?: ReturnType<typeof settlementExteriorFor>,
): ResidentFoundation {
  if (!Number.isInteger(index) || index < 0 || index >= populationOf(place))
    throw new RangeError(`Resident index ${index} is outside ${place.code}`);
  const code = `${place.code}/RESIDENT/${index}`;
  const cached = residentFoundationCache.get(code);
  if (cached) return cached;
  const { role, assignment, character, homeOffset, workOffset } =
      residentSpatialFactsAt(place, index, exteriorPlan),
    variant = digest(code),
    homeBuilding = `${place.code}/RESIDENCE/${index}`;
  const foundation: ResidentFoundation = {
    code,
    name: personName(code, character.sex, place.continent),
    home: homeBuilding,
    settlement: place.id,
    homeBuilding,
    homeEntrance: `${homeBuilding}/ENTRANCE`,
    homeOwner: code,
    workplace:
      assignment?.gatePost ?? (workOffset as ActivitySite).id ?? (workOffset === homeOffset ? `${homeBuilding}/${role === "artisan" ? "WORKSHOP" : "HOME"}` : `${place.code}/SERVICE/${ROLE_WORKPLACE[role]}`),
    role,
    gatePost: assignment?.gatePost,
    guardShift: assignment?.shift,
    index,
    variant,
    // Age in days, inside the range the picture shows (adult 16-59 y, elder 60-80 y).
    birthDay: (character.age === "elder" ? 60 * 365 : 16 * 365) +
      digest(`${code}/BIRTH_DAY`) % ((character.age === "elder" ? 21 : 44) * 365),
    appearance: {
      silhouette: digest(`${code}/SILHOUETTE`) % 5,
      hair: digest(`${code}/HAIR`) % 8,
      clothing: digest(`${code}/CLOTHING`) % 9,
    },
    character: character.key,
    sex: character.sex,
    ageGroup: character.age,
    traits: traitsFor(code, role, character.age),
    homeOffset,
    workOffset,
  };
  residentFoundationCache.set(code, foundation);
  while (residentFoundationCache.size > RESIDENT_FOUNDATION_CACHE_LIMIT)
    residentFoundationCache.delete(residentFoundationCache.keys().next().value!);
  return foundation;
}

/** Second of the fantasy day as shown by the HUD clock (tick 0 is not midnight). */
/** Local second of the day at a settlement (realm Fantasy Time shifted by its time zone). */
function daySecond(tick: number, place: Place) {
  return localSecondOfDay(tick, place.canonicalPosition.lon);
}
function isGuardOnDuty(foundation: Pick<ResidentFoundation, "role" | "guardShift">, tick: number, place: Place) {
  if (foundation.role !== "guard") return false;
  const second = daySecond(tick, place), daytime = second >= 6 * HOUR && second < 18 * HOUR;
  return foundation.guardShift === (daytime ? 0 : 1);
}
/** Give the inspector an individual guard verdict from the same physically
 * verified roster that drives group staffing. Off-shift is not a vacancy. */
export function residentGuardPresence(
  resident: Pick<ResidentFoundation, "code" | "role" | "guardShift">,
  tick: number, place: Place, physicallyPresent: readonly string[],
): "off-duty" | "at-post" | "absent" {
  if (!isGuardOnDuty(resident, tick, place)) return "off-duty";
  return physicallyPresent.includes(resident.code) ? "at-post" : "absent";
}
/** Prioritize only real on-duty residents whose lawful gate posts are
 * within a close camera query. This does not create people or alter truth. */
export function dutyGuardCodesNearView(
  place: Place, tick: number, x: number, z: number, radius: number,
): string[] {
  if (!(radius >= 0) || !Number.isFinite(radius)) return [];
  const gates = settlementExteriorFor(place).gates;
  const nearby = gates.flatMap((gate, gateIndex) =>
    (gate.guardPosts.length ? gate.guardPosts : [gate]).some(post =>
      sourceDistance(post.x, post.z, x, z) <= radius) ? [gateIndex] : []);
  if (!nearby.length) return [];
  const coverage = guardCoverageAt(place, tick);
  return nearby.flatMap(gateIndex => coverage[gateIndex]?.residentCodes ?? []);
}

/** Scheduled assignment and physical gate coverage are different facts.
 * A guard with an unresolved house or illegal commute cannot fill a post. */
/** Single currently projected guard only. No roster evaluation or route replay. */
export function residentAtAssignedGatePost(resident:Resident,place:Place,tick:number):boolean{
 if(resident.settlement!==place.id||!resident.grounded||resident.indoors||
    resident.activity!=="guard"||resident.travelProgress!==undefined||!resident.gatePost||
    resident.gatePost!==resident.workplace||resident.route!==resident.gatePost||
    !isGuardOnDuty(resident,tick,place))return false;
 const destination=canonicalOffset(place,resident.workOffset.eastM,resident.workOffset.northM),
   east=normalizeLongitude(resident.position.lon-destination.lon)*CANONICAL_PLANET_RADIUS*Math.cos(destination.lat),
   north=(resident.position.lat-destination.lat)*CANONICAL_PLANET_RADIUS;
 return Number.isFinite(east)&&Number.isFinite(north)&&Math.hypot(east,north)<=2;
}

export function guardCoverageAt(place: Place, tick: number) {
  const coverage = Array.from({ length: gateCountFor(place) }, (_, gateIndex) => ({
    gateIndex, required: guardsPerGateFor(place, gateIndex),
    scheduled: 0, onDuty: 0, missing: 0,
    residentCodes: [] as string[], unresolvedCodes: [] as string[],
  }));
  let index = SERVICE_ROLES.length;
  for (let gateIndex = 0; gateIndex < coverage.length; gateIndex++)
    for (let slot = 0; slot < coverage[gateIndex].required; slot++)
      for (let shift = 0; shift < 2; shift++, index++) {
        const foundation = residentFoundationAt(place, index);
        if (!isGuardOnDuty(foundation, tick, place)) continue;
        const gate = coverage[gateIndex], resident = residentAt(place, index, tick),
          destination = canonicalOffset(place, foundation.workOffset.eastM, foundation.workOffset.northM),
          east = normalizeLongitude(resident.position.lon - destination.lon) *
            CANONICAL_PLANET_RADIUS * Math.cos(destination.lat),
          north = (resident.position.lat - destination.lat) * CANONICAL_PLANET_RADIUS;
        gate.scheduled++;
        if (resident.grounded && resident.activity === "guard" &&
            !resident.route.startsWith("BLOCKED:") && Math.hypot(east, north) <= 2) {
          gate.onDuty++;
          gate.residentCodes.push(foundation.code);
        } else gate.unresolvedCodes.push(foundation.code);
      }
  for (const gate of coverage) gate.missing = gate.required - gate.onDuty;
  return coverage;
}

function anchorOffset(place: Place, foundation: Pick<ResidentFoundation, "code" | "homeOffset" | "workOffset">, anchor: RoutineAnchor): Offset {
  if (anchor === "home") return foundation.homeOffset;
  if (anchor === "work") return foundation.workOffset;
  const anchors = settlementAnchors(place);
  if (anchor === "garden") return gardenSite(place, foundation);
  if (anchor === "market") return neighbourhoodSite(place, foundation, "market");
  return anchor === "inn" ? anchors.inn : anchor === "keep" ? anchors.keep : anchors.plaza;
}
function anchorRoute(place: Place, foundation: ResidentFoundation, anchor: RoutineAnchor) {
  if (anchor === "garden" || anchor === "market") return (anchorOffset(place, foundation, anchor) as ActivitySite).id;
  return anchor === "home" ? foundation.homeEntrance : anchor === "work" ? ((foundation.workOffset as ActivitySite).id ?? foundation.workplace) : `${foundation.settlement}/${anchor.toUpperCase()}`;
}
/** Street centre lines in local metres with their half widths, bucketed in 24 m cells (cached per settlement). */
function streetCellsFor(place: Place, anchors: SettlementAnchors) {
  if (anchors.streetCells) return anchors.streetCells;
  const cells = new Map<string, StreetSegment[]>(), size = 24;
  for (const street of settlementExteriorFor(place).streets) {
    const halfM = street.width * CANONICAL_METRES_PER_SOURCE_UNIT * .5, points = street.points.map((point) => offsetForSource(place, point.x, point.z));
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i], segment: StreetSegment = { ax: a.eastM, az: a.northM, bx: b.eastM, bz: b.northM, halfM }, reach = halfM + STREET_CLEAR_M + 1;
      for (let cx = Math.floor((Math.min(a.eastM, b.eastM) - reach) / size); cx <= Math.floor((Math.max(a.eastM, b.eastM) + reach) / size); cx++)
        for (let cz = Math.floor((Math.min(a.northM, b.northM) - reach) / size); cz <= Math.floor((Math.max(a.northM, b.northM) + reach) / size); cz++) {
          const key = `${cx}/${cz}`, bucket = cells.get(key);
          if (bucket) bucket.push(segment); else cells.set(key, [segment]);
        }
    }
  }
  return anchors.streetCells = cells;
}
/** True when a point is on a street's road or closer than `kerbM` beyond its edge. */
function onStreetBand(place: Place, anchors: SettlementAnchors, point: Offset, kerbM: number) {
  for (const s of streetCellsFor(place, anchors).get(`${Math.floor(point.eastM / 24)}/${Math.floor(point.northM / 24)}`) ?? []) {
    const dx = s.bx - s.ax, dz = s.bz - s.az, t = Math.max(0, Math.min(1, ((point.eastM - s.ax) * dx + (point.northM - s.az) * dz) / (dx * dx + dz * dz || 1)));
    if (Math.hypot(point.eastM - s.ax - dx * t, point.northM - s.az - dz * t) < s.halfM + kerbM) return true;
  }
  return false;
}
/**
 * The n-th free standing slot of an area: a golden-angle spiral around its centre (seeded start angle), skipping
 * the street band, the middle clearance and the discs of smaller neighbouring areas, so slots never share a spot.
 * Slots beyond four times its radius wrap, which only happens for a crowd far larger than the ground.
 */
function slotOffset(place: Place, anchors: SettlementAnchors, area: StandArea, n: number): Offset {
  let state = anchors.slots.get(area.key);
  if (!state) anchors.slots.set(area.key, state = { valid: [], next: 0, exhausted: false });
  // A seeded area already contains its ordered legal slots. Repeated resident
  // visits must reuse them without rebuilding rivals, a digest or a closure.
  if (state.valid.length <= n && !state.exhausted) {
    const rivals = state.rivals ?? (state.rivals = anchors.areaList.filter((other) => other !== area && (other.radiusM < area.radiusM || (other.radiusM === area.radiusM && other.key < area.key))
      && Math.hypot(other.eastM - area.eastM, other.northM - area.northM) < area.radiusM * 2 + other.radiusM + 1)),
      phase = (digest(`${area.key}/SLOTS`) % 360) * Math.PI / 180,
      overlapsRival = (point: Offset) => {
        for (const other of rivals)
          if (Math.hypot(point.eastM - other.eastM, point.northM - other.northM) < other.radiusM + SLOT_GAP_M) return true;
        return false;
      };
    while (state.valid.length <= n && !state.exhausted) {
      // Distinct farm patches share one valid SEED field ground. The old
      // 0.6 m spiral placed an entire field workforce in a single tight knot
      // by the road; spread their standing slots farther across that SAME
      // legal field while keeping the original street/ground/rival checks.
      const spacing = area.field ? Math.min(1.1, Math.max(.8, area.radiusM / 9)) : SLOT_SPIRAL,
        j = state.next++, radius = spacing * Math.sqrt(j + .5);
      if (radius > area.radiusM * 4) { state.exhausted = true; break; }
      const angle = phase + j * 2.399963229728653, point = { eastM: area.eastM + Math.cos(angle) * radius, northM: area.northM + Math.sin(angle) * radius };
      if (radius < area.clearM || onStreetBand(place, anchors, point, area.kerbM)
        || overlapsRival(point)) continue;
      state.valid.push(point);
    }
  }
  return state.valid.length ? state.valid[n % state.valid.length] : area;
}
const KIND_RANK: Readonly<Partial<Record<ActivityKind, number>>> = { guard: 0, work: 1, lunch: 2, errand: 3, play: 4, stroll: 5, rest: 6, socialise: 7, pray: 8, commute: 9 };
/**
 * Which residents use which standing ground, from their workday and rest-day plans. Each resident gets one slot per
 * ground, numbered by (most frequent use first, resident index), so any two residents at a ground are on different slots.
 */
/** Rank 0–9 then increasing canonical index, matching the original comparator.
 * Input indices are already ascending from the complete SEED population scan.
 * Return the same slot order without comparison sorting large ground rosters. */
export function orderedResidentIndicesByStandingRank(list: readonly (readonly [number, number])[]): Uint32Array {
  const next = new Uint32Array(10);
  for (const [rank] of list) next[rank]++;
  let start = 0;
  for (let rank = 0; rank < next.length; rank++) {
    const count = next[rank];
    next[rank] = start;
    start += count;
  }
  const ordered = new Uint32Array(list.length);
  for (const [rank, index] of list) ordered[next[rank]++] = index;
  return ordered;
}

/** Compact rank/index pairs in the canonical resident order avoid allocating a
 * separate two-number tuple for every standing-ground membership. The stable
 * 0–9 counting order remains exactly rank, then ascending resident index. */
export function orderedPackedResidentIndicesByStandingRank(pairs: readonly number[]): Uint32Array {
  if (pairs.length % 2) throw new RangeError("Standing rank/index pairs must be complete");
  const next = new Uint32Array(10);
  for (let i = 0; i < pairs.length; i += 2) next[pairs[i]]++;
  let start = 0;
  for (let rank = 0; rank < next.length; rank++) {
    const count = next[rank];
    next[rank] = start;
    start += count;
  }
  const ordered = new Uint32Array(pairs.length / 2);
  for (let i = 0; i < pairs.length; i += 2) ordered[next[pairs[i]]++] = pairs[i + 1];
  return ordered;
}

// Raw standing membership is immutable world/SEED data, not a geometry cache.
// It must not be generated again just because a transient anchor record aged out.
const standingRosterCache=createStandingRosterCache<StandTable>();
let standingRosterBuilds=0;
export function residentStandingRosterCacheEvidence(){return {...standingRosterCache.stats(),builds:standingRosterBuilds};}
function standTableFor(place: Place): StandTable {
  const anchors = settlementAnchors(place);
  if (anchors.stand) return anchors.stand;
  const retained=standingRosterCache.read(place.code);
  if(retained)return anchors.stand=retained;
  standingRosterBuilds++;
  const exteriorPlan = settlementExteriorFor(place);
  // Flat rank/index pairs avoid thousands of short-lived arrays on a cold city roster.
  const users = new Map<string, number[]>(),
    // The complete SEED roster can contain tens of thousands of residents.
    // Reuse these disposable per-resident maps instead of allocating both
    // maps and two day-pair arrays for every identity. clear() preserves
    // the original insertion order for each resident's ranked anchors.
    byAnchor = new Map<RoutineAnchor, number>(), best = new Map<string, number>();
  for (let index = 0; index < populationOf(place); index++) {
    byAnchor.clear();
    best.clear();
    // Standing ranks need only immutable spatial anchors and personality.
    // The old full residentStandSeedFor rolled every ability die and ranked
    // temperament for thousands of otherwise unseen roster members.
    const spatial = residentSpatialFactsAt(place, index, exteriorPlan),
      foundation = {
        code: spatial.code, role: spatial.role, ageGroup: spatial.character.age,
        guardShift: spatial.assignment?.shift,
        homeOffset: spatial.homeOffset, workOffset: spatial.workOffset,
        traits: residentFoundationCache.get(spatial.code)?.traits ??
          { personality: personalityFor(spatial.code, spatial.role) },
      },
      subject = { code: foundation.code, role: foundation.role,
        ageGroup: foundation.ageGroup, guardShift: foundation.guardShift };
    // Visit the same canonical days (0,0) then (6,6); no per-resident pairs.
    for (let day = 0; day <= 6; day += 6) for (const entry of dailyStandingActivities(subject, foundation.traits, day, day)) {
      if (entry.indoors || entry.anchor === "home") continue;
      byAnchor.set(entry.anchor, Math.min(byAnchor.get(entry.anchor) ?? 99, KIND_RANK[entry.kind] ?? 9));
    }
    for (const [anchor, rank] of byAnchor) {
      const ground = anchors.areas.get(coordKey(anchorOffset(place, foundation, anchor)));
      if (ground) best.set(ground.key, Math.min(best.get(ground.key) ?? 99, rank));
    }
    for (const [key, rank] of best) { const list = users.get(key); if (list) list.push(rank, index); else users.set(key, [rank, index]); }
  }
  // This first cold resident typically visits only a few of the many SEED
  // public grounds. Retain every original rank/index pair but defer its exact
  // stable rank ordering and slot map until a resident actually visits it.
  const table:StandTable={users,slots:new Map()};
  let estimate=128; // estimated table/map overhead plus reserved rank-slot entries
  for(const [key,pairs] of users)estimate+=128+2*key.length+8*pairs.length+48*(pairs.length/2);
  standingRosterCache.remember(place.code,table,estimate);
  return anchors.stand=table;
}
/** Resolve a canonical ground's rank slot without expanding unrelated public
 * grounds. The original counting-sort order (rank, then index) is unchanged. */
export function residentStandingRankSlot(
  table: StandTable, groundKey: string, residentIndex: number,
): { slot: number | undefined; total: number } {
  const pairs = table.users.get(groundKey);
  if (!pairs) return { slot: undefined, total: 0 };
  let slots = table.slots.get(groundKey);
  if (!slots) {
    slots = new Map();
    const ordered = orderedPackedResidentIndicesByStandingRank(pairs);
    for (let i = 0; i < ordered.length; i++) slots.set(ordered[i], i);
    table.slots.set(groundKey, slots);
  }
  return { slot: slots.get(residentIndex), total: pairs.length / 2 };
}
/**
 * Where a resident stands while stationary at an outdoor anchor: a seeded slot inside the shared standing ground
 * (pure function of place, resident and anchor, so walks start and end on the same spot). Indoors and at home: the anchor itself.
 */
// Standing slots are immutable SEED facts, not Simulation positions. A cold
// prior-day risk probe and the same resident's schedule often request the
// identical outdoor stop, even after the settlement's bounded anchor cache
// has been evicted. Reuse only its exact (identity, anchor, base) result.
const outdoorStandingSpotCache = new Map<string, Offset>();
/** Existing seeded standing-ground index, used only to prioritize bounded route
 * evaluations. Planned slots are NOT current resident positions: blocked or
 * incomplete routes still go through residentAt, and renderer occlusion is unchanged.
 * The very first outdoor resident already builds this same standing roster. */
const standingAreaSchedules=new Map<string,{ table: StandTable; memo: ReturnType<typeof createStandingAreaSchedule> }>();
function viewportStandingCandidates(place: Place, tick: number, viewport: ResidentViewport): number[] {
  const anchors = settlementAnchors(place), focus = offsetForSource(place, viewport.x, viewport.z),
    reachM = 1.1 * Math.hypot(viewport.halfWidth, viewport.halfDepth) * CANONICAL_METRES_PER_SOURCE_UNIT,
    areas = anchors.areaList.filter(area => Math.hypot(area.eastM - focus.eastM, area.northM - focus.northM) <= reachM + area.radiusM * 4);
  if (!areas.length) return [];
  const table = standTableFor(place), candidates = new Map<number, number>(), rank = residentOrderFor(place),
    day = localDayIndex(tick, place.canonicalPosition.lon), weekday = localWeekday(tick, place.canonicalPosition.lon),
    second = daySecond(tick, place), exteriorPlan = settlementExteriorFor(place), scope=characterScope();
  for (const area of areas) {
    const members = table.users.get(area.key);
    if (!members) continue;
    const key=JSON.stringify([place.code,day,weekday,scope,area.key]);
    let cached=standingAreaSchedules.get(key);
    const buildMember=(index:number)=>{
      const spatial=residentSpatialFactsAt(place,index,exteriorPlan),
        subject={code:spatial.code,role:spatial.role,ageGroup:spatial.character.age,guardShift:spatial.assignment?.shift},
        traits=residentFoundationCache.get(spatial.code)?.traits ?? {personality:personalityFor(spatial.code,spatial.role)},
        plan=cachedDailyPlan(subject,traits,day,weekday,eveningAdviceFor(spatial.code)),
        rows:ResidentTimeRow[]=[];
      for (let i=0;i<plan.length;i++) {
        const activity=plan[i], end=plan[i+1]?.start ?? 24*HOUR;
        if (end<=activity.start || activity.indoors || activity.anchor==="home" ||
            anchors.areas.get(coordKey(anchorOffset(place,spatial,activity.anchor)))!==area) continue;
        rows.push({id:spatial.code,cell:area.key,start:activity.start,end});
      }
      return {code:spatial.code,rows};
    };
    const changed=characterAdviceChangesSince(cached?.memo.revision ?? -1);
    if (!cached || cached.table!==table || changed.codes===null) {
      const indices:number[]=[];
      for(let i=1;i<members.length;i+=2)indices.push(members[i]);
      cached={table,memo:createStandingAreaSchedule(indices,buildMember,changed.revision)};
    } else if (cached.memo.revision!==changed.revision) cached.memo.refresh({revision:changed.revision,codes:changed.codes},buildMember);
    standingAreaSchedules.delete(key);standingAreaSchedules.set(key,cached);
    while(standingAreaSchedules.size>24)standingAreaSchedules.delete(standingAreaSchedules.keys().next().value!);
    for (const index of cached.memo.query(area.key,second).indices) {
      const spatial=residentSpatialFactsAt(place,index,exteriorPlan);
      const { slot, total } = residentStandingRankSlot(table, area.key, index),
        spot = slotOffset(place, anchors, area, slot ?? total + digest(`${spatial.code}/VISIT/${area.key}`) % 509),
        source = relativeSourceForOffset(place, spot),
        distance = residentViewportDistance(viewport, place.x + source.x, place.z + source.z);
      if (distance <= 1.1) candidates.set(index, Math.min(distance, candidates.get(index) ?? Infinity));
    }
  }
  return [...candidates.keys()].sort((a, b) => candidates.get(a)! - candidates.get(b)! || rank(a) - rank(b));
}

function standingSpot(place: Place, foundation: ResidentFoundation, anchor: RoutineAnchor, base: Offset, outdoors: boolean): Offset {
  if (!outdoors || anchor === "home" || (foundation.role === "guard" && anchor === "work")) return base;
  const key = `${foundation.code}|${anchor}|${base.eastM},${base.northM}`,
    cached = outdoorStandingSpotCache.get(key);
  if (cached) return cached;
  const anchors = settlementAnchors(place), ground = anchors.areas.get(coordKey(base));
  if (!ground) return base;
  const table = standTableFor(place),
    { slot, total } = residentStandingRankSlot(table, ground.key, foundation.index),
    n = slot ?? total + digest(`${foundation.code}/VISIT/${ground.key}`) % 509,
    spot = slotOffset(place, anchors, ground, n);
  outdoorStandingSpotCache.set(key, spot);
  while (outdoorStandingSpotCache.size > 4096)
    outdoorStandingSpotCache.delete(outdoorStandingSpotCache.keys().next().value!);
  return spot;
}
// ---------------------------------------------------------------- street paths

type StreetGraph = { nodes: Offset[]; edges: number[][]; weights: number[][]; components: Int32Array; grid: Map<string, number[]>; nearestLegal: Map<string, number>; nodePaths: Map<string, readonly Offset[] | null>; border: Offset[]; gates: Offset[]; cell: number; gridBounds: { minX: number; maxX: number; minZ: number; maxZ: number } };
const streetGraphs = new Map<string, StreetGraph>();
/**
 * Walkable street network of a settlement in local metres: every street
 * polyline point is a node, consecutive points are linked, and points of
 * different streets closer than 9 m are joined (junctions). Built once per
 * focused settlement; bounded cache.
 */
/** A route cannot connect two components of the original SEED street graph.
 * Ignore legality here only to form an optimistic supergraph: an edge the
 * final surface later blocks can split connectivity, never add a crossing.
 * Deterministic labels are the lowest node index in each component. */
export function streetTopologyComponents(edges: readonly (readonly number[])[]): Int32Array {
  const components = new Int32Array(edges.length).fill(-1);
  for (let first = 0; first < edges.length; first++) {
    if (components[first] !== -1) continue;
    const stack = [first];
    components[first] = first;
    while (stack.length) {
      const node = stack.pop()!;
      for (const next of edges[node])
        if (components[next] === -1) {
          components[next] = first;
          stack.push(next);
        }
    }
  }
  return components;
}

// Wall/gate legality is a SEED exterior fact, not a street-graph lookup.
// A failed field connector or overnight leg must not build every street node
// merely to check the original identical enclosure polygons. Keep the same
// canonical offsets and a bounded immutable working set.
const settlementEnclosures = new Map<string, { border: Offset[]; gates: Offset[] }>();
function enclosureFor(place: Place) {
  const cached = settlementEnclosures.get(place.code);
  if (cached) return cached;
  const plan = settlementExteriorFor(place),
    enclosure = {
      border: plan.border.map(point => offsetForSource(place, point.x, point.z)),
      gates: plan.gates.map(point => offsetForSource(place, point.x, point.z)),
    };
  settlementEnclosures.set(place.code, enclosure);
  while (settlementEnclosures.size > 8)
    settlementEnclosures.delete(settlementEnclosures.keys().next().value!);
  return enclosure;
}

function streetGraphFor(place: Place): StreetGraph {
  const cached = streetGraphs.get(place.code);
  if (cached) return cached;
  const plan = settlementExteriorFor(place), nodes: Offset[] = [], edges: number[][] = [], weights: number[][] = [], streetOf: number[] = [], cell = 12,
    grid = new Map<string, number[]>(), keyOf = (o: Offset) => `${Math.floor(o.eastM / cell)}/${Math.floor(o.northM / cell)}`,
    link = (a: number, b: number) => {
      const w = Math.hypot(nodes[a].eastM - nodes[b].eastM, nodes[a].northM - nodes[b].northM);
      edges[a].push(b); weights[a].push(w); edges[b].push(a); weights[b].push(w);
    };
  plan.streets.forEach((street, streetIndex) => {
    let previous = -1;
    for (const point of street.points) {
      const id = nodes.length, offset = offsetForSource(place, point.x, point.z);
      nodes.push(offset); edges.push([]); weights.push([]);
      const key = keyOf(offset), bucket = grid.get(key) ?? [];
      // Junctions: join to nearby points of other streets.
      const [cx, cz] = key.split("/").map(Number);
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const other of grid.get(`${cx + dx}/${cz + dz}`) ?? [])
        if (streetOf[other] !== streetIndex && Math.hypot(nodes[other].eastM - offset.eastM, nodes[other].northM - offset.northM) < 9) link(id, other);
      bucket.push(id); grid.set(key, bucket); streetOf.push(streetIndex);
      if (previous >= 0) link(previous, id);
      previous = id;
    }
  });
  // The canonical street graph is immutable after construction. Its occupied-cell
  // bounds prove a remote habitat has no vertex in the finite 40-ring search;
  // avoid thousands of empty bucket lookups without changing any legal route.
  const gridBounds = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  for (const key of grid.keys()) {
    const split = key.indexOf("/"), x = Number(key.slice(0, split)), z = Number(key.slice(split + 1));
    gridBounds.minX = Math.min(gridBounds.minX, x);
    gridBounds.maxX = Math.max(gridBounds.maxX, x);
    gridBounds.minZ = Math.min(gridBounds.minZ, z);
    gridBounds.maxZ = Math.max(gridBounds.maxZ, z);
  }
  const { border, gates } = enclosureFor(place);
  const graph = { nodes, edges, weights, components: streetTopologyComponents(edges), grid, gridBounds,
    nearestLegal: new Map<string, number>(), nodePaths: new Map<string, readonly Offset[] | null>(),
    border, gates, cell };
  streetGraphs.set(place.code, graph);
  while (streetGraphs.size > 8) streetGraphs.delete(streetGraphs.keys().next().value!);
  return graph;
}
/** Find the actual closest indexed street vertex, not the first occupied
 * grid bucket. An adjacent cell can contain a closer vertex, especially at
 * cell boundaries. After ring r, unseen cells start at least r cells away. */
export function nearestNode(graph: Pick<StreetGraph, "nodes" | "grid" | "cell">, offset: Offset) {
  let best = -1, bestDistance = Infinity;
  const cx = Math.floor(offset.eastM / graph.cell), cz = Math.floor(offset.northM / graph.cell);
  if (!graph.grid.size) return -1;
  const bounds = (graph as Partial<StreetGraph>).gridBounds;
  // An occupied cell cannot occur inside the Chebyshev distance from
  // this query cell to the graph's exact occupied-grid rectangle. Skip
  // only wholly empty inner rings; preserve every later bucket's order,
  // nearest choice and deterministic exact-distance ties.
  const firstRing = bounds ? Math.max(0,
    bounds.minX - cx, cx - bounds.maxX, bounds.minZ - cz, cz - bounds.maxZ) : 0;
  if (firstRing >= 40) return -1;
  // A distant habitat can sit dozens of empty grid rings away from a
  // small village. For a sparse graph, inspect only actual occupied cells.
  // Equal distances retain the original ring -> dx -> dz -> insertion
  // order, including the first-ring termination tie: no SEED road, endpoint
  // or legal surface predicate changes.
  if (firstRing >= 4 && graph.grid.size <= 96) {
    let bestRing = Infinity, bestDx = Infinity, bestDz = Infinity, bestSlot = Infinity;
    for (const [key, ids] of graph.grid) {
      const slash = key.indexOf("/");
      const dx = Number(key.slice(0, slash)) - cx,
        dz = Number(key.slice(slash + 1)) - cz,
        ring = Math.max(Math.abs(dx), Math.abs(dz));
      if (ring >= 40) continue;
      for (let slot = 0; slot < ids.length; slot++) {
        const id = ids[slot],
          d = Math.hypot(graph.nodes[id].eastM - offset.eastM,
            graph.nodes[id].northM - offset.northM);
        if (d < bestDistance || (d === bestDistance &&
          (ring < bestRing || (ring === bestRing &&
            (dx < bestDx || (dx === bestDx &&
              (dz < bestDz || (dz === bestDz && slot < bestSlot)))))))) {
          best = id; bestDistance = d;
          bestRing = ring; bestDx = dx; bestDz = dz; bestSlot = slot;
        }
      }
    }
    return best;
  }
  for (let ring = firstRing; ring < 40; ring++) {
    // Visit exactly the same perimeter buckets, in the same dx/dz order,
    // without scanning (and rejecting) the growing square's interior.
    for (let dx = -ring; dx <= ring; dx++) {
      const isSide = Math.abs(dx) === ring;
      for (let dz = -ring; dz <= ring; dz += isSide ? 1 : 2 * ring) {
        for (const id of graph.grid.get(`${cx + dx}/${cz + dz}`) ?? []) {
          const d = Math.hypot(graph.nodes[id].eastM - offset.eastM, graph.nodes[id].northM - offset.northM);
          if (d < bestDistance) { best = id; bestDistance = d; }
        }
      }
    }
    if (best >= 0 && bestDistance <= ring * graph.cell) break;
  }
  return best;
}
/** Sample the authoritative final surface at most one physical metre apart, including endpoints.
 * A sub-2 m stream/cut between formerly legal samples cannot authorize an invented shortcut.
 * Presentation streets alone are not walking authority. */
/** Same exact ordered metre samples as the public object callback, without
 * allocating a temporary Offset for each hot-path resident surface query. */
export function continuousWalkableOffsetSegmentCoordinates(
  from: Offset, to: Offset, walkableAt: (eastM: number, northM: number) => boolean,
  /** Spacing of the ordered samples, in metres. One metre is the default and the
   * only spacing street legality uses where a natural watercourse could matter;
   * callers that have already excluded water may pass a coarser spacing. */
  stepM = 1,
): boolean {
  const length = Math.hypot(to.eastM - from.eastM, to.northM - from.northM);
  const steps = Math.max(1, Math.ceil(length / Math.max(1e-9, stepM)));
  const check = (i: number) => {
    if (activeResidentRouteProbes) activeResidentRouteProbes.metreProbes++;
    const t = i / steps;
    return walkableAt(from.eastM + (to.eastM - from.eastM) * t,
      from.northM + (to.northM - from.northM) * t);
  };
  // Rejected off-street doglegs also recur at 40–128 m during cold
  // civilian overnight replay. Probe at most ~16 of the *same exact*
  // one-metre positions first, not a coarser substitute for validation.
  // Successful routes still check every original metre exactly once.
  const stride = steps > 32 ? Math.max(2, Math.ceil(steps / 16)) : 1;
  // Most street edges are shorter than the long-detour stride range. When a
  // short edge crosses a central cut, reject at its original exact metre
  // before sampling the remaining positions. This never changes the set of
  // required samples or licenses a route without full validation.
  if (stride === 1 && steps > 8) {
    const middle = Math.floor(steps / 2);
    if (!check(middle)) return false;
    // Short cold-route connectors can terminate on blocked dry/wet boundaries.
    // Probe the ORIGINAL t=steps/steps sample before the remaining metres.
    // Never replace it with the nominal 'to' offset: float/ULP differences
    // can matter at a bridge edge. All accepted segments still check every
    // original position exactly once, including this terminal.
    if (!check(steps)) return false;
    for (let i = 0; i <= steps; i++) {
      if (i !== middle && i !== steps && !check(i)) return false;
    }
    return true;
  }
  if (stride > 1) {
    // An interior cut is common on rejected overnight doglegs. Preserve
    // the original centre-first one-probe refusal for a blocked middle.
    const middle = Math.floor(Math.floor(steps / stride) / 2) * stride;
    if (!check(middle)) return false;
    // A blocked terminal can also reject a long approach before the
    // remaining stride samples. Probe the ORIGINAL t=steps/steps coordinate;
    // a successful path must still visit every other original metre once.
    if (!check(steps)) return false;
    for (let i = 0; i <= steps; i += stride)
      if (i !== middle && i !== steps && !check(i)) return false;
  }
  for (let i = 0; i <= steps; i++) {
    if (stride > 1 && (i % stride === 0 || i === steps)) continue;
    if (!check(i)) return false;
  }
  return true;
}
/** Keep the original public callback and every direction/sample in its exact order. */
export function continuousWalkableOffsetSegment(
  from: Offset, to: Offset, walkable: (point: Offset) => boolean,
): boolean {
  return continuousWalkableOffsetSegmentCoordinates(from, to,
    (eastM, northM) => walkable({ eastM, northM }));
}
/** A resident may cross the visible settlement enclosure only through a
 * SEED-authored gate aperture. Final-surface walkability alone has no knowledge
 * of the displayed wall/hedge/palisade segments. This check is symmetric. */
export function legalEnclosureSegment(
  from: Offset, to: Offset, border: readonly Offset[], gates: readonly Offset[], gateRadiusM = 9,
): boolean {
  const rx = to.eastM - from.eastM, rz = to.northM - from.northM;
  const throughGate = (eastM: number, northM: number) =>
    gates.some(gate => Math.hypot(gate.eastM - eastM, gate.northM - northM) <= gateRadiusM);
  for (let index = 0; index < border.length; index++) {
    const a = border[index], b = border[(index + 1) % border.length],
      sx = b.eastM - a.eastM, sz = b.northM - a.northM,
      qx = a.eastM - from.eastM, qz = a.northM - from.northM,
      cross = rx * sz - rz * sx;
    if (Math.abs(cross) < 1e-8) {
      // A chord along an enclosure is not a legal path around its wall.
      if (Math.abs(qx * rz - qz * rx) > 1e-6 || rx * rx + rz * rz < 1e-8) continue;
      const denom = rx * rx + rz * rz,
        t0 = (qx * rx + qz * rz) / denom,
        t1 = ((b.eastM - from.eastM) * rx + (b.northM - from.northM) * rz) / denom,
        lo = Math.max(0, Math.min(t0, t1)), hi = Math.min(1, Math.max(t0, t1));
      if (hi < lo) continue;
      for (const t of [lo, (lo + hi) / 2, hi])
        if (!throughGate(from.eastM + rx * t, from.northM + rz * t)) return false;
      continue;
    }
    const t = (qx * sz - qz * sx) / cross,
      u = (qx * rz - qz * rx) / cross;
    if (t < -1e-7 || t > 1 + 1e-7 || u < -1e-7 || u > 1 + 1e-7) continue;
    if (!throughGate(from.eastM + rx * t, from.northM + rz * t)) return false;
  }
  return true;
}
/** Final-surface bridge decks, not submerged ground, authorize a crossing.
 * Dry paths retain the existing positive-ground requirement; unbridged water
 * is never traversable, even if a presentation material says otherwise. */
export function residentWalkableSurface(surface: Pick<FinalSurface, "walkable" | "water" | "groundHeight" | "deckHeight" | "surfaceHeight" | "traversal">) {
  // A height alone is not a legal crossing: the composed SEED-owned surface
  // must certify both the bridge traversal and the actual walking grade.
  return surface.walkable &&
    ((surface.water.kind === "none" && surface.groundHeight > 0.1) ||
      (surface.deckHeight !== null && surface.traversal === "bridge" &&
        surface.surfaceHeight === surface.deckHeight));
}
// SEED-owned final surface and enclosure never change during resident queries.
// Cache exact *directed* metre-sampled checks; no coordinate rounding, and no
// reversal that could change floating-point boundary samples on a wet bridge.
/** On-demand-only route work counters, used by a worker query and never by SEED,
 * Simulation routing, AI decisions, cache policy, or any latency branch. */
export type ResidentRouteProbeCounts = {
  streetPathSearches: number;
  segmentRequests: number;
  segmentScans: number;
  metreProbes: number;
  endpointSurfaceMisses: number;
  graphSearches: number;
  detourSearches: number;
};
let activeResidentRouteProbes: ResidentRouteProbeCounts | undefined;
export function beginResidentRouteProbes(): ResidentRouteProbeCounts {
  const counts: ResidentRouteProbeCounts = {
    streetPathSearches: 0, segmentRequests: 0, segmentScans: 0,
    metreProbes: 0, endpointSurfaceMisses: 0, graphSearches: 0, detourSearches: 0,
  };
  activeResidentRouteProbes = counts;
  return counts;
}
export function endResidentRouteProbes(): void { activeResidentRouteProbes = undefined; }
const streetSegmentLegality = new Map<string, boolean>();
/** Spacing used for grade sampling on a straight segment that indexed geometry has
 * already proved lies clear of every natural watercourse. See segmentMayTouchWater.
 *
 * One metre is used everywhere a watercourse can reach the segment, and the gap
 * can never exceed two metres here. That is the rule's own stated requirement: the
 * metre sampling exists so that "a sub-2 m stream/cut between formerly legal
 * samples cannot authorize an invented shortcut", and a two-metre stride keeps
 * every unsampled gap inside that bound.
 *
 * Measured with tools/scratch_compare.ts over 60 residents x 9 ticks (overnight,
 * both commutes, standing at work, night watch): a 2 m stride leaves every
 * activity, route, position and travel progress bit-identical, and a 40-resident
 * close-up drops from 11.3 s to 6.4 s. A 3 m stride is NOT equivalent - it steps
 * over real one-to-two-metre grade breaks and changes which woodland work site
 * seed selection reaches - so it is refused rather than shipped. */
const DRY_SEGMENT_STEP_M = 2;
/** Does any indexed natural watercourse come close enough to this straight segment
 * to be able to make part of it unwalkable?
 *
 * This is exact indexed geometry rather than sampling: rivers are stored as
 * segments with a width, so a segment that is far from every one of them provably
 * cannot be interrupted by water. Answering `true` is always safe, because the
 * caller then keeps the original one-metre sampling and bridge behaviour is
 * unchanged. The test is deliberately generous (a widened bounding box plus every
 * segment the index reports, including its own width), so a false negative cannot
 * hide a crossing. */
export function segmentMayTouchWater(place: Place, from: Offset, to: Offset): boolean {
  // Street offsets are canonical metres from the settlement; hydrology is indexed
  // in source space, so project the same way the per-metre probe does.
  const a = lonLatToSource(...(() => { const p = canonicalOffset(place, from.eastM, from.northM); return [p.lon, p.lat] as const; })()),
    b = lonLatToSource(...(() => { const p = canonicalOffset(place, to.eastM, to.northM); return [p.lon, p.lat] as const; })());
  const spanX = Math.abs(wrapSourceX(b.x - a.x)), spanZ = Math.abs(b.z - a.z),
    // Bank half-width is the distance at which a watercourse stops affecting the
    // surface; nothing narrower than that can be hidden between two samples.
    pad = (RIVER_BANK_HALF_WIDTH_SOURCE + 2) * 2,
    size = Math.max(spanX, spanZ) + pad * 2;
  if (!(size > 0) || !Number.isFinite(size)) return true;
  const cx = a.x + wrapSourceX(b.x - a.x) * .5, cz = (a.z + b.z) * .5,
    candidates = drainageSegmentsInBounds(cx - size * .5, cz - size * .5, Math.min(512, size));
  if (!candidates.length) return false;
  const closestToPoint = (px: number, pz: number, ax: number, az: number, bx: number, bz: number) => {
    const dx = bx - ax, dz = bz - az, lengthSq = dx * dx + dz * dz,
      t = lengthSq > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lengthSq)) : 0;
    return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
  };
  for (const segment of candidates) {
    const reach = RIVER_BANK_HALF_WIDTH_SOURCE + segment.width,
      distance = Math.min(
        closestToPoint(a.x, a.z, segment.ax, segment.az, segment.bx, segment.bz),
        closestToPoint(b.x, b.z, segment.ax, segment.az, segment.bx, segment.bz),
        closestToPoint(segment.ax, segment.az, a.x, a.z, b.x, b.z),
        closestToPoint(segment.bx, segment.bz, a.x, a.z, b.x, b.z),
      );
    if (distance <= reach) return true;
  }
  return false;
}
// The composed final surface is immutable for this SEED. Overnight risk
// preflight and street route search often check the SAME exact endpoint;
// reuse only that endpoint's already validated fact, never a whole route.
// Retain signed-zero distinction and every float digit: rounding can turn a
// one-metre bridge-edge refusal into an invented legal crossing.
const residentEndpointVerdicts = new Map<string, boolean>();
function residentEndpointWalkableAt(place: Place, eastM: number, northM: number): boolean {
  const coordinate = (value: number) => Object.is(value, -0) ? "-0" : String(value),
    key = `${place.code}|${coordinate(eastM)},${coordinate(northM)}`,
    cached = residentEndpointVerdicts.get(key);
  if (cached !== undefined) return cached;
  if (activeResidentRouteProbes) activeResidentRouteProbes.endpointSurfaceMisses++;
  const position = canonicalOffset(place, eastM, northM),
    source = lonLatToSource(position.lon, position.lat),
    legal = residentWalkableSurface(finalSurfaceAt(source.x, source.z));
  residentEndpointVerdicts.set(key, legal);
  // Cold overnight replay validates thousands of exact one-metre samples across
  // reused home/work/gate legs. Keep a bounded multi-leg working set instead
  // of evicting those immutable verdicts during the same resident query.
  // This stores verdicts only: every distinct metre still receives its original
  // complete SEED/final-surface legality check on first use.
  while (residentEndpointVerdicts.size > 16384)
    residentEndpointVerdicts.delete(residentEndpointVerdicts.keys().next().value!);
  return legal;
}
/** Object-form API for callers that already own an Offset. */
export function residentEndpointWalkable(place: Place, point: Offset): boolean {
  return residentEndpointWalkableAt(place, point.eastM, point.northM);
}
function legalStreetSegment(place: Place, from: Offset, to: Offset): boolean {
  if (activeResidentRouteProbes) activeResidentRouteProbes.segmentRequests++;
  const key = `${place.code}|${from.eastM},${from.northM}|${to.eastM},${to.northM}`,
    cached = streetSegmentLegality.get(key);
  if (cached !== undefined) return cached;
  if (activeResidentRouteProbes) activeResidentRouteProbes.segmentScans++;
  // A crossing through a solid SEED wall is already illegal regardless
  // of ground. Test the same authoritative enclosure first, before doing an
  // expensive final-surface sample for a route that cannot be accepted.
  // Legal segments still sample the original exact t=0 and every metre.
  const { border, gates } = enclosureFor(place);
  if (!legalEnclosureSegment(from, to, border, gates)) {
    streetSegmentLegality.set(key, false);
    while (streetSegmentLegality.size > 16384)
      streetSegmentLegality.delete(streetSegmentLegality.keys().next().value!);
    return false;
  }
  // This exact t=0 metre remains mandatory. Interpolate literally as
  // before (including -0); do not round bridge-edge coordinates.
  if (!residentEndpointWalkableAt(place,
    from.eastM + (to.eastM - from.eastM) * 0,
    from.northM + (to.northM - from.northM) * 0)) {
    streetSegmentLegality.set(key, false);
    while (streetSegmentLegality.size > 16384)
      streetSegmentLegality.delete(streetSegmentLegality.keys().next().value!);
    return false;
  }
  const legal =
      // Every original interpolated one-metre coordinate is still sampled
      // wherever a natural watercourse could reach the segment: that rule exists
      // because a sub-2 m stream between two legal samples must not authorize an
      // invented shortcut. Where the indexed river geometry proves no watercourse
      // can touch the segment at all, the only remaining walkability input is the
      // ground grade, which varies over tens of metres rather than one, so the
      // same ordered samples are taken four metres apart. Endpoints are always
      // included, and any doubt returns to one-metre sampling.
      // Reuse each exact immutable SEED verdict across overlapping street, gate
      // and overnight legs instead of recomposing the same final surface.
      // The cache distinguishes signed zero and never rounds bridge-edge ULPs.
      continuousWalkableOffsetSegmentCoordinates(from, to,
        (eastM, northM) => residentEndpointWalkableAt(place, eastM, northM),
        segmentMayTouchWater(place, from, to) ? 1 : DRY_SEGMENT_STEP_M);
  streetSegmentLegality.set(key, legal);
  while (streetSegmentLegality.size > 16384)
    streetSegmentLegality.delete(streetSegmentLegality.keys().next().value!);
  return legal;
}
/** A resident's nearest street vertex may lie across an impassable cut.
 * Inspect at most sixteen other local vertices (within 24 m of that nearest
 * connection). Dense street junctions can have eight nearby blocked nodes
 * before the first valid approach; every candidate must still pass the same
 * final-surface and enclosure checks. Never accept proximity alone. */
export function nearestLegalStreetNode(
  graph: Pick<StreetGraph, "nodes" | "grid" | "cell">,
  offset: Offset, legal: (from: Offset, to: Offset) => boolean,
): number {
  const nearest = nearestNode(graph, offset);
  if (nearest < 0) return -1;
  if (legal(offset, graph.nodes[nearest])) return nearest;
  const distance = (node: Offset) => Math.hypot(node.eastM - offset.eastM, node.northM - offset.northM),
    maxDistance = distance(graph.nodes[nearest]) + 24,
    cx = Math.floor(offset.eastM / graph.cell), cz = Math.floor(offset.northM / graph.cell),
    rings = Math.min(40, Math.ceil(maxDistance / graph.cell) + 1),
    candidates: { id: number; distance: number }[] = [];
  const consider = (id: number) => {
    if (id === nearest) return;
    const d = distance(graph.nodes[id]);
    if (d <= maxDistance) candidates.push({ id, distance: d });
  };
  // Remote sparse searches can cover thousands of empty grid buckets.
  // Iterate only occupied buckets when cheaper, retaining the exact old
  // square boundary and deterministic distance/id candidate ordering.
  if (graph.grid.size * 2 < (2 * rings + 1) ** 2) {
    for (const [key, ids] of graph.grid) {
      const [x, z] = key.split("/").map(Number);
      if (Math.abs(x - cx) > rings || Math.abs(z - cz) > rings) continue;
      for (const id of ids) consider(id);
    }
  } else {
    for (let dx = -rings; dx <= rings; dx++) for (let dz = -rings; dz <= rings; dz++)
      for (const id of graph.grid.get(`${cx + dx}/${cz + dz}`) ?? []) consider(id);
  }
  candidates.sort((a, b) => a.distance - b.distance || a.id - b.id);
  for (const candidate of candidates.slice(0, 16))
    if (legal(offset, graph.nodes[candidate.id])) return candidate.id;
  return -1;
}
/** Small dry-land obstacles outside a settlement should not make an
 * otherwise legal open-ground journey impossible. Try a deterministic,
 * strictly bounded set of doglegs. Each complete leg still requires the
 * identical gate/wall/final-surface verdict as ordinary resident movement;
 * no bridge or water crossing is invented here. */
export function legalOpenGroundDetour(
  from: Offset, to: Offset, legal: (a: Offset, b: Offset) => boolean,
): Offset[] | null {
  if (activeResidentRouteProbes) activeResidentRouteProbes.detourSearches++;
  const dx = to.eastM - from.eastM, dz = to.northM - from.northM,
    length = Math.hypot(dx, dz);
  if (length < 12 || length > 4000) return null;
  const sideX = -dz / length, sideZ = dx / length;
  // A pivot must itself be standable: it is an exact endpoint of BOTH approach
  // segments, so either one fails if the pivot is water, a wall or a cliff. A
  // zero-length legal() call samples exactly that one point (one cached probe),
  // so an unwalkable pivot is rejected for the price of one sample instead of two
  // full segment walks. This can only skip candidates that were guaranteed to
  // fail, so every route this function can find is unchanged.
  const standable = (point: Offset) => legal(point, point);
  for (const radius of [24, 64, 160, 320]) {
    for (const progress of [.5, .25, .75]) {
      for (const side of [-1, 1]) {
        const pivot = { eastM: from.eastM + dx * progress + sideX * side * radius,
          northM: from.northM + dz * progress + sideZ * side * radius };
        if (!standable(pivot)) continue;
        if (legal(from, pivot) && legal(pivot, to)) return [from, pivot, to];
      }
    }
  }
  // Longer lakes and ravines may need a parallel dry corridor rather than a
  // single central bend. Both approach links and the corridor itself must be
  // physically legal. This branch is finite and never invents a crossing.
  for (const radius of [64, 160, 320, 640]) {
    for (const [start, end] of [[.12, .88], [.2, .8]]) {
      for (const side of [-1, 1]) {
        const shiftX = sideX * side * radius, shiftZ = sideZ * side * radius,
          a = { eastM: from.eastM + dx * start + shiftX, northM: from.northM + dz * start + shiftZ },
          b = { eastM: from.eastM + dx * end + shiftX, northM: from.northM + dz * end + shiftZ };
        // Both corridor ends are exact endpoints of the three legs below.
        if (!standable(a) || !standable(b)) continue;
        if (legal(from, a) && legal(a, b) && legal(b, to)) return [from, a, b, to];
      }
    }
  }
  return null;
}
/** Off-street fallback belongs to exterior ground and exact SEED gates.
 * An interior door cannot bypass disconnected streets with a dry chord to a
 * field or even directly to a gate; the street graph must reach that gate first. */
export function exteriorGroundCorridor(
  from: Offset, to: Offset, border: readonly Offset[], gates: readonly Offset[] = [],
): boolean {
  if (border.length < 3) return true;
  const inside = (point: Offset) => {
    let enclosed = false;
    for (let i = 0, j = border.length - 1; i < border.length; j = i++) {
      const a = border[i], b = border[j];
      if ((a.northM > point.northM) !== (b.northM > point.northM) &&
          point.eastM < (b.eastM - a.eastM) * (point.northM - a.northM) /
            (b.northM - a.northM) + a.eastM)
        enclosed = !enclosed;
    }
    return enclosed;
  };
  const exteriorFrom = !inside(from), exteriorTo = !inside(to),
    atGate = (point: Offset) => gates.some(gate =>
      Math.hypot(gate.eastM - point.eastM, gate.northM - point.northM) <= 1e-6);
  return (exteriorFrom && exteriorTo) ||
    (atGate(from) && exteriorTo) || (atGate(to) && exteriorFrom);
}
const pathCache = new Map<string, Offset[] | null>();
/** Distinct canonical entrances must never reuse a route with different endpoints.
 * Exact finite SEED offsets are stable; rounding them could reuse an illegal connector. */
export function residentStreetPathKey(placeCode: string, from: Offset, to: Offset, allowGateDetour: boolean) {
  return `${placeCode}|${from.eastM},${from.northM}|${to.eastM},${to.northM}|${allowGateDetour ? "g" : "d"}`;
}
/** Follow an actual road with physically validated endpoint connectors.
 * The general-purpose adapter checks all edges by default; when the caller
 * supplies a definitive SEED-accepted road, trust its interior centerline.
 * This never invents a bridge, off-road connector or world-state change. */
export function validatedResidentRoadPolyline(
  from: Offset, to: Offset, road: readonly Offset[],
  legal: (a: Offset, b: Offset) => boolean,
  maxConnectorM = 450, maxPathM = 6500,
  trustAcceptedRoadCore = false,
): Offset[] | null {
  if (road.length < 2 || road.length > 32 || ![from.eastM, from.northM, to.eastM, to.northM].every(Number.isFinite) ||
      road.some(point => !Number.isFinite(point.eastM) || !Number.isFinite(point.northM))) return null;
  const foot = (point: Offset) => {
    let best: { segment: number; offset: Offset; distance: number } | undefined;
    for (let i = 0; i < road.length - 1; i++) {
      const a = road[i], b = road[i + 1],
        dx = b.eastM - a.eastM, dz = b.northM - a.northM,
        squared = dx * dx + dz * dz;
      if (squared < 1e-8) continue;
      const t = Math.max(0, Math.min(1,
        ((point.eastM - a.eastM) * dx + (point.northM - a.northM) * dz) / squared)),
        offset = { eastM: a.eastM + dx * t, northM: a.northM + dz * t },
        distance = Math.hypot(point.eastM - offset.eastM, point.northM - offset.northM);
      if (!best || distance < best.distance) best = { segment: i, offset, distance };
    }
    return best;
  };
  const a = foot(from), b = foot(to);
  if (!a || !b || a.distance > maxConnectorM || b.distance > maxConnectorM) return null;
  const interior = a.segment <= b.segment
    ? road.slice(a.segment + 1, b.segment + 1)
    : road.slice(b.segment + 1, a.segment + 1).reverse();
  const path = [from, a.offset, ...interior, b.offset, to],
    distance = path.reduce((sum, p, i) =>
      i ? sum + Math.hypot(p.eastM - path[i - 1].eastM, p.northM - path[i - 1].northM) : 0, 0);
  if (distance > maxPathM) return null;
  // The two approaches are NOT roads: still validate their exact physical
  // connection to/from the canonical road. Once on a SEED-accepted road,
  // NPCs reuse its definitive connected centreline, without any runtime
  // disabled/blocked check of the interior road edges.
  for (let i = 1; i < path.length; i++)
    if ((!trustAcceptedRoadCore || i === 1 || i === path.length - 1) &&
        !legal(path[i - 1], path[i])) return null;
  return path;
}

/** Demand-driven SEED road/bridge route between a gate and an exterior
 * livelihood. Accepted road interior links are already world-authoritative;
 * resident-specific off-road approaches still obey gates and final surface. */
// Bridge discoveries and evictions invalidate transportNetwork.bridges' array
// identity. Reuse road membership only for that exact immutable snapshot;
// a global unversioned Set would miss newly discovered SEED bridge roads.
let residentBridgeSnapshot: typeof transportNetwork.bridges | undefined;
let residentBridgeRoadCodes = new Set<string>();
function residentTransportBridgePath(place: Place, from: Offset, to: Offset): Offset[] | null {
  const distance = Math.hypot(to.eastM - from.eastM, to.northM - from.northM);
  if (distance < 300 || distance > 5200) return null;
  const midpoint = canonicalOffset(place, (from.eastM + to.eastM) * .5, (from.northM + to.northM) * .5),
    source = lonLatToSource(midpoint.lon, midpoint.lat),
    scale = sourceUnitsPerMetreAt(source.z),
    radius = Math.min(16_384, Math.max(10, Math.max(scale.x, scale.z) * (distance * .7 + 600)));
  const roads = transportRoadsNear(source.x, source.z, radius, 6),
    currentBridges = transportNetwork.bridges;
  if (currentBridges !== residentBridgeSnapshot) {
    residentBridgeSnapshot = currentBridges;
    residentBridgeRoadCodes = new Set(currentBridges.map(bridge => bridge.roadCode));
  }
  let best: Offset[] | null = null, bestDistance = Infinity;
  for (const road of roads) {
    if (!residentBridgeRoadCodes.has(road.code) || road.centerline.length > 32) continue;
    const points = road.centerline.map(point => offsetForSource(place, point.x, point.z)),
      candidate = validatedResidentRoadPolyline(from, to, points,
        (a, b) => legalStreetSegment(place, a, b), 450, 6500, true);
    if (!candidate) continue;
    const length = pathLength(candidate);
    if (length < bestDistance) { best = candidate; bestDistance = length; }
  }
  return best;
}

/**
 * Indexed min-priority frontier for canonical street routing. Identical to
 * scanning an insertion-ordered array with strict '<' score comparison:
 * equal scores retain their original OPEN insertion order, while a reopened
 * node gets a fresh order. Score decreases never change that tie order.
 * No camera, elapsed time, SEED mutation or random ordering is involved.
 */
export class StableStreetFrontier {
  private heap: { id: number; score: number; order: number }[] = [];
  private indices = new Map<number, number>();
  private nextOrder = 0;
  get size() { return this.heap.length; }
  private before(a: { score: number; order: number }, b: { score: number; order: number }) {
    return a.score < b.score || (a.score === b.score && a.order < b.order);
  }
  private swap(a: number, b: number) {
    const left = this.heap[a], right = this.heap[b];
    this.heap[a] = right; this.heap[b] = left;
    this.indices.set(left.id, b); this.indices.set(right.id, a);
  }
  private up(start: number) {
    for (let i = start; i > 0;) {
      const parent = Math.floor((i - 1) / 2);
      if (!this.before(this.heap[i], this.heap[parent])) break;
      this.swap(i, parent);
      i = parent;
    }
  }
  private down(start: number) {
    for (let i = start; ;) {
      const left = i * 2 + 1, right = left + 1;
      let best = i;
      if (left < this.size && this.before(this.heap[left], this.heap[best])) best = left;
      if (right < this.size && this.before(this.heap[right], this.heap[best])) best = right;
      if (best === i) break;
      this.swap(i, best);
      i = best;
    }
  }
  set(id: number, score: number) {
    const index = this.indices.get(id);
    if (index !== undefined) {
      const previous = this.heap[index].score;
      this.heap[index].score = score;
      if (score < previous) this.up(index);
      else if (score > previous) this.down(index);
    } else {
      const at = this.size;
      this.heap.push({ id, score, order: this.nextOrder++ });
      this.indices.set(id, at);
      this.up(at);
    }
  }
  take(): number {
    if (!this.size) throw new RangeError("empty street frontier");
    const first = this.heap[0].id, last = this.heap.pop()!;
    this.indices.delete(first);
    if (this.size) {
      this.heap[0] = last;
      this.indices.set(last.id, 0);
      this.down(0);
    }
    return first;
  }
}
/** A route is impossible if either exact endpoint is not walkable.
 * Every legal street, detour, gate, and bridge connector already validates
 * both endpoints with the same one-metre final-surface predicate. This check
 * only eliminates futile fallback searches, never authorizes movement. */
export function routeEndpointsWalkable(
  from: Offset, to: Offset, walkable: (point: Offset) => boolean,
): boolean {
  return walkable(from) && walkable(to);
}
/** A missing graph route or illegal connecting segment must never become straight-line travel. */
type StreetClosureFilter=(a:Offset,b:Offset)=>boolean;
function streetPath(place: Place, from: Offset, to: Offset, allowGateDetour = true, closure?:StreetClosureFilter): Offset[] | null {
  // Surface, enclosure and street links are bidirectional. Resolve the same
  // canonical orientation regardless of query order, then reverse that exact
  // lawful path for return travel. This avoids a second graph search for every
  // homecoming without making path choice depend on cache visitation order.
  const fromId = `${from.eastM},${from.northM}`, toId = `${to.eastM},${to.northM}`;
  if (compareText(fromId, toId) > 0) {
    const reverse = streetPath(place, to, from, allowGateDetour,closure);
    return reverse ? [...reverse].reverse() : null;
  }
  const key = residentStreetPathKey(place.code, from, to, allowGateDetour),
    cached = closure?undefined:pathCache.get(key);
  if (cached !== undefined) return cached;
  if (activeResidentRouteProbes) activeResidentRouteProbes.streetPathSearches++;
  // A home-work pair at the same lawful doorway is already at its destination.
  // Do not invent a trip out to a street vertex and back before allowing work.
  if (Math.hypot(to.eastM - from.eastM, to.northM - from.northM) <= 1e-6) {
    const stationary = (!closure||closure(from,to))&&legalStreetSegment(place, from, to) ? [from, to] : null;
    if(!closure){pathCache.set(key, stationary);
    while (pathCache.size > 4000) pathCache.delete(pathCache.keys().next().value!);}
    return stationary;
  }
  // Every candidate street connector, exterior detour and gate approach
  // checks its canonical origin as the exact t=0 one-metre sample. Reject
  // unwalkable origins before constructing the cold street graph. Do NOT
  // preflight the destination: t=1 interpolation can differ by one ULP from
  // its exact coordinate, so a valid route still needs its original checks.
  if (!residentEndpointWalkable(place, from)) {
    if(!closure){pathCache.set(key, null);
    while (pathCache.size > 4000) pathCache.delete(pathCache.keys().next().value!);}
    return null;
  }
  const graph = streetGraphFor(place),
    legalConnector = (a: Offset, b: Offset) => (!closure||closure(a,b))&&legalStreetSegment(place, a, b),
    // The settlement graph, source offsets and legal final surface are
    // immutable within this SEED. Reuse exact directed connector verdicts
    // for home/public/work endpoints across distinct legal route searches.
    nearest = (point: Offset) => {
      const pointKey = `${point.eastM},${point.northM}`,
        cached = closure?undefined:graph.nearestLegal.get(pointKey);
      if (cached !== undefined) return cached; // -1 is also a lawful blocked result.
      const chosen = nearestLegalStreetNode(graph, point, legalConnector);
      if(!closure){graph.nearestLegal.set(pointKey, chosen);
      while (graph.nearestLegal.size > 2048)
        graph.nearestLegal.delete(graph.nearestLegal.keys().next().value!);}
      return chosen;
    },
    start = nearest(from),
    goal = nearest(to);
  let path: Offset[] | null = null;
  // A disconnected optimistic SEED graph cannot contain a lawful street
  // route. Skip its entire A* search; retain the identical open-ground, real
  // gate and bridge fallbacks below for a physically legal alternative.
  if (start >= 0 && goal >= 0 && graph.components[start] === graph.components[goal]) {
    if (start === goal) {
      path = [from, graph.nodes[start], to];
    } else {
      // Different owned doors can join the same legally validated street-node
      // pair. The immutable SEED graph, fixed goal and stable A* tie rule make
      // its interior route identical; endpoint connectors remain checked for
      // each individual resident by nearest().
      // A failed inner graph search is also a stable SEED fact. Its
      // exact node pair can recur for other residents or the next day;
      // remember rejection without caching an endpoint-specific connector.
      const nodeKey = `${start}/${goal}`, shared = closure?undefined:graph.nodePaths.get(nodeKey);
      if (shared !== undefined) {
        if (shared) path = [from, ...shared, to];
      } else {
      if (activeResidentRouteProbes) activeResidentRouteProbes.graphSearches++;
      const cost = new Map<number, number>([[start, 0]]), cameFrom = new Map<number, number>(),
        frontier = new StableStreetFrontier(),
        // Heuristic depends only on immutable graph nodes and the fixed goal.
        // The indexed frontier preserves the prior insertion-order tie rule.
        heuristic = new Map<number, number>(),
        h = (id: number) => {
          const cached = heuristic.get(id);
          if (cached !== undefined) return cached;
          const distance = Math.hypot(graph.nodes[id].eastM - graph.nodes[goal].eastM,
            graph.nodes[id].northM - graph.nodes[goal].northM);
          heuristic.set(id, distance);
          return distance;
        };
      frontier.set(start, h(start));
      while (frontier.size) {
        const current = frontier.take();
        if (current === goal) break;
        // Preserve exact ordered A* relaxations and stable SEED graph tie
        // rules; road edges are already authorized by world construction.
        const neighbours = graph.edges[current];
        for (let i = 0; i < neighbours.length; i++) {
          const next = neighbours[i];
          if(closure&&!closure(graph.nodes[current],graph.nodes[next]))continue;
          // Accepted SEED streets already own legal connectivity and grades.
          // Search the fixed graph without rechecking whether each road is
          // blocked/disabled; character-specific access remains validated.
          const tentative = cost.get(current)! + graph.weights[current][i];
          if (!(tentative < (cost.get(next) ?? Infinity))) continue;
          cost.set(next, tentative); cameFrom.set(next, current);
          frontier.set(next, tentative + h(next));
        }
      }
      if (cost.has(goal)) {
        const route: Offset[] = [];
        for (let node: number | undefined = goal; node !== undefined; node = cameFrom.get(node))
          route.push(graph.nodes[node]);
        // Backtracking is destination-first. Reverse once instead of shifting
        // every preceding point on each hop; retain identical canonical nodes.
        route.reverse();
        path = [from, ...route, to];
        if(!closure)graph.nodePaths.set(nodeKey, route);
      } else {
        // Only the exhaustive A* failure is reused. Physical fallback paths,
        // gate legality and this resident's exact connectors still run below.
        if(!closure)graph.nodePaths.set(nodeKey, null);
      }
      while (!closure&&graph.nodePaths.size > 512)
        graph.nodePaths.delete(graph.nodePaths.keys().next().value!);
      }
    }
  }
  // Preserve the original post-street-failure destination rejection.
  // The canonical origin was already checked above; a blocked destination
  // still cannot be made walkable by the physically validated fallbacks.
  if (!path && !residentEndpointWalkable(place, to)) {
    if(!closure){pathCache.set(key, null);
    while (pathCache.size > 4000) pathCache.delete(pathCache.keys().next().value!);}
    return null;
  }
  // Some outdoor work sites are reached over open walkable ground rather than a
  // settlement street. Allow that physical corridor only after checking EVERY
  // segment sample; a disconnected graph is never permission to cross obstacles.
  if (!path && exteriorGroundCorridor(from, to, graph.border, graph.gates) && legalConnector(from, to)) path = [from, to];
  // Exterior gate-to-habitat corridors can wind around small dry-land
  // obstacles. Only nonrecursive detour legs use this extra bounded search;
  // the main route must still connect through a legal SEED gate.
  if (!path && !allowGateDetour && exteriorGroundCorridor(from, to, graph.border, graph.gates))
    path = legalOpenGroundDetour(from, to, legalConnector);
  // A disconnected local footpath may reach an existing bridge by following
  // its actual SEED macro road, never by cutting across the river.
  if (!path && !allowGateDetour && exteriorGroundCorridor(from, to, graph.border, graph.gates))
    path = residentTransportBridgePath(place, from, to);
  if(closure&&path&&!path.slice(1).every((p,i)=>closure(path![i],p)))path=null;
  // Outside farm/woodland/shore sites may lie beyond the enclosure. A direct
  // dry chord through the wall is forbidden, but an actual SEED gate can join
  // an internal street approach to a separately verified exterior corridor.
  // Evaluate at most the settlement's two gates; never recurse into gate
  // discovery or treat a missing/impassable side as successful arrival.
  if (!path && allowGateDetour) {
    for (const gate of graph.gates) {
      const approach = streetPath(place, from, gate, false,closure);
      if (!approach) continue;
      const exterior = streetPath(place, gate, to, false,closure);
      if (!exterior) continue;
      const candidate = [...approach, ...exterior.slice(1)];
      if (!path || pathLength(candidate) < pathLength(path)) path = candidate;
    }
  }
  if(closure&&path&&!path.slice(1).every((p,i)=>closure(path![i],p)))return null;
  if(!closure){pathCache.set(key, path);
  while (pathCache.size > 4000) pathCache.delete(pathCache.keys().next().value!);}
  return path;
}
/** Replan only after the actual accepted selected native street closure.
 * Existing immutable routes stay byte-identical if unaffected. A filtered
 * path never enters the shared static path/node/connector caches. */
export function residentLocalRouteAvoidingNativeClosure(place:Place,from:Offset,to:Offset,selection:StreetSelection){
 const plan={owner:place.code,streets:settlementExteriorFor(place).streets};
 const edge=nativeStreetEdge(WORLD_SEED,plan,selection);
 if(!edge)return {status:"invalid" as const,path:null};
 const baseline=streetPath(place,from,to);
 if(!baseline)return {status:"unreachable" as const,path:null};
 const allow=nativeStreetClosureAllows(edge,p=>offsetForSource(place,p.x,p.z));
 if(baseline.slice(1).every((p,i)=>allow(baseline[i],p)))return {status:"unchanged" as const,path:baseline};
 const path=streetPath(place,from,to,true,allow);
 return {status:path?"rerouted" as const:"blocked" as const,path};
}
/**
 * The real resident's existing street/enclosure planner owns the local
 * approach to a macro-road origin. Transport cannot synthesize an actor at
 * a village node: they first follow these actual legal street points.
 * This does not decide to travel or mutate the resident's daily routine.
 */
export function residentLocalTransportApproach(
  place: Place,
  resident: Resident,
  node: Readonly<{ x: number; z: number }>,
): readonly Readonly<{ x: number; z: number }>[] | null {
  if (resident.settlement !== place.id ||
      resident.code !== `${place.code}/RESIDENT/${resident.index}` ||
      !resident.grounded || resident.indoors ||
      resident.route.startsWith("BLOCKED:") ||
      ![resident.x, resident.z, node.x, node.z].every(Number.isFinite))
    return null;
  const from = offsetForSource(place, resident.x, resident.z),
    to = offsetForSource(place, node.x, node.z),
    path = streetPath(place, from, to);
  if (!path || path.length < 2 || path.length > 256) return null;
  const source = path.map(point => {
    const ll = canonicalOffset(place, point.eastM, point.northM);
    return lonLatToSource(ll.lon, ll.lat);
  });
  if (sourceDistance(source[0].x, source[0].z, resident.x, resident.z) > 1e-4 ||
      sourceDistance(source[source.length - 1].x, source[source.length - 1].z, node.x, node.z) > 1e-4)
    return null;
  return Object.freeze(source.map(point => Object.freeze(point)));
}

/** Existing Simulation enclosure + metre-sampled street legality; required at
 * every segment of a resident's local-to-macro travel connector. */
export function residentLocalTransportSegmentLegal(
  place: Place,
  a: Readonly<{ x: number; z: number }>,
  b: Readonly<{ x: number; z: number }>,
) {
  return legalStreetSegment(place, offsetForSource(place, a.x, a.z),
    offsetForSource(place, b.x, b.z));
}

/** Field crews share the fixed SEED field centre as an approach, then walk
 * to their own standing slot. Every added connector uses the same authoritative
 * ground and enclosure checks; failed approaches fall back to the exact search. */
const fieldRouteCache = new Map<string, Offset[] | null>();
function fieldEntry(place: Place, foundation: ResidentFoundation, anchor: RoutineAnchor) {
  const ground = settlementAnchors(place).areas.get(coordKey(anchorOffset(place, foundation, anchor)));
  return ground?.field ? ground : undefined;
}
/** A field approach cannot be used when either original one-metre
 * connector is illegal. Check those exact directed segments BEFORE the
 * potentially expensive street search; this is only a negative proof.
 * Failed approaches still use the original fully validated direct fallback. */
export function fieldConnectorsAllowCore<T>(
  from: T, to: T, fromEntry: T | undefined, toEntry: T | undefined,
  legalSegment: (start: T, end: T) => boolean,
): boolean {
  return (!fromEntry || legalSegment(from, fromEntry)) &&
    (!toEntry || legalSegment(toEntry, to));
}
function routinePath(place: Place, from: Offset, to: Offset, fromEntry?: Offset, toEntry?: Offset, closure?:StreetClosureFilter): Offset[] | null {
  // No event: preserve the exact original static route and cache. A real
  // owner closure filters the native route only when it intersects.
  if(closure){
    const baseline=routinePath(place,from,to,fromEntry,toEntry);
    if(!baseline||baseline.slice(1).every((p,i)=>closure(baseline[i],p)))return baseline;
    const connectorsLegal=fieldConnectorsAllowCore(from,to,fromEntry,toEntry,
      (a,b)=>closure(a,b)&&legalStreetSegment(place,a,b));
    const core=connectorsLegal?streetPath(place,fromEntry??from,toEntry??to,true,closure):null;
    const path=core?[...(fromEntry?[from]:[]),...core,...(toEntry?[to]:[])]:streetPath(place,from,to,true,closure);
    return path&&path.slice(1).every((p,i)=>closure(path[i],p))?path:null;
  }
  if (!fromEntry && !toEntry) return streetPath(place, from, to);
  const key = residentStreetPathKey(place.code, from, to, true) +
    `|${fromEntry?.eastM},${fromEntry?.northM}|${toEntry?.eastM},${toEntry?.northM}`,
    cached = fieldRouteCache.get(key);
  if (cached !== undefined) return cached;
  const connectorsLegal = fieldConnectorsAllowCore(from, to, fromEntry, toEntry,
    (start, end) => legalStreetSegment(place, start, end));
  const core = connectorsLegal ? streetPath(place, fromEntry ?? from, toEntry ?? to) : null;
  const route = core
    ? [...(fromEntry ? [from] : []), ...core, ...(toEntry ? [to] : [])]
    : streetPath(place, from, to);
  fieldRouteCache.set(key, route);
  while (fieldRouteCache.size > 4000) fieldRouteCache.delete(fieldRouteCache.keys().next().value!);
  return route;
}
/** Replay earlier routine destinations from the last place actually reached. A failed
 * leg cannot become the origin of a later move just because Fantasy Time advances. */
export function lastReachableRoutineStop<T>(
  stops: readonly T[], canTravel: (from: T, to: T) => boolean,
): T {
  let reached = stops[0];
  for (let i = 1; i < stops.length; i++)
    if (canTravel(reached, stops[i])) reached = stops[i];
  return reached;
}
function pathLength(path: readonly Offset[]) {
  let total = 0;
  for (let i = 1; i < path.length; i++) total += Math.hypot(path[i].eastM - path[i - 1].eastM, path[i].northM - path[i - 1].northM);
  return total;
}
function pointAlong(path: readonly Offset[], distanceM: number): Offset {
  let remaining = Math.max(0, distanceM);
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], length = Math.hypot(b.eastM - a.eastM, b.northM - a.northM);
    if (remaining <= length) {
      const t = length ? remaining / length : 0;
      return { eastM: a.eastM + (b.eastM - a.eastM) * t, northM: a.northM + (b.northM - a.northM) * t };
    }
    remaining -= length;
  }
  return path[path.length - 1];
}

/** Advance a legal path only by the Fantasy Time actually available. */
export function timedWalkOnPath(
  path: readonly Offset[], elapsedSeconds: number,
): { offset: Offset; progress: number; durationSeconds: number; lengthM: number } {
  const lengthM = pathLength(path);
  if (lengthM <= 1e-6)
    return { offset: path[path.length - 1], progress: 1, durationSeconds: 0, lengthM };
  const durationSeconds = Math.max(60, lengthM / GOOD_ROAD_WALK_SPEED_MPS),
    progress = Math.max(0, Math.min(1, elapsedSeconds / durationSeconds));
  return { offset: pointAlong(path, progress * lengthM), progress, durationSeconds, lengthM };
}
/** The legal path between the current walk position and the position one `aheadSeconds` later, keeping every corner in between. */
export function walkWindowOnPath(path: readonly Offset[], elapsedSeconds: number, aheadSeconds: number): Offset[] {
  const lengthM = pathLength(path);
  if (lengthM <= 1e-6) return [path[path.length - 1], path[path.length - 1]];
  const durationSeconds = Math.max(60, lengthM / GOOD_ROAD_WALK_SPEED_MPS),
    progressAt = (seconds: number) => Math.max(0, Math.min(1, seconds / durationSeconds)) * lengthM,
    d0 = progressAt(elapsedSeconds), d1 = progressAt(elapsedSeconds + aheadSeconds),
    points = [pointAlong(path, d0)];
  let along = 0;
  for (let i = 1; i < path.length - 1; i++) {
    along += Math.hypot(path[i].eastM - path[i - 1].eastM, path[i].northM - path[i - 1].northM);
    if (along > d0 && along < d1) points.push(path[i]);
  }
  points.push(pointAlong(path, d1));
  return points;
}

/**
 * The resident's state at an absolute tick: today's seeded plan (role, age,
 * weekday, traits, mood) gives the activity and how far through it they are;
 * moving between two places follows the settlement's streets at the canonical
 * good-road walking pace, so position and progress change smoothly over time.
 */
function workTask(foundation: ResidentFoundation) {
  const site = foundation.workOffset as ActivitySite;
  if (site.id?.includes("/WOODLAND/")) return foundation.character.startsWith("hunter") ? "Hunting in the woodland" : foundation.character.startsWith("herbalist") ? "Gathering woodland herbs" : "Cutting timber in the woodland";
  return site.label ?? "Working";
}
/** Internal read-only handoff from the existing routine validator. Callers
 * must not substitute this baseline cursor for already committed progress. */
export type ResidentRoutineLeg = Readonly<{
  residentCode: string;
  startTick: number;
  destination: RoutineAnchor;
  path: readonly Readonly<Offset>[];
  lengthM: number;
  distanceM: number;
  durationFantasySeconds: number;
  indoorsOnArrival: boolean;
}>;
type ResidentFocusIntent = {
  nextBoundaryTick: number;
  destination: RoutineAnchor;
  target: Offset;
  task: string;
  activity: ActivityKind;
  indoors: boolean;
  mood: Mood;
  activityStart: number;
  activityEnd: number;
  activityProgress: number;
};
type ResidentFocusAdmission = { tick: number; routeStamp: number;
  currentSchedule?:true;initialClosureEdges?:readonly string[] };
type ResidentFocusReplan = ResidentFocusAdmission & { from: ResidentFocusCursorReceipt };
type ResidentRoadReplayBase = { tick:number; cursor:ResidentFocusCursorReceipt; replans:ResidentFocusReplan[] };
type ResidentFocusReceipt = ResidentFocusAdmission & {
  code: string;
  cursor: ResidentFocusCursorReceipt;
  replans: ResidentFocusReplan[];
  roadHistory?: readonly ResidentRoadHistoryEvent[];
  roadBase?: ResidentRoadReplayBase;
  pendingRoadEdges?: readonly string[];
};
const MAX_RESIDENT_FOCUS_REPLANS = 128;
const MAX_CHECKPOINT_FOCUS_REPLANS = 1024;
function residentFocusCursorReceipt({ segment, segmentDistanceM }: ResidentFocusCursorReceipt): ResidentFocusCursorReceipt {
  return { segment, segmentDistanceM };
}
type ResidentFocusCheckpoint = {
  version: "resident-focus-checkpoint-v2"|"resident-focus-checkpoint-v3";
  campaignId: string;
  seed: string;
  foundation: string;
  tick: number;
  walks: ResidentFocusReceipt[];
};
/** A change detector, not a route certificate. Restore never imports path geometry. */
function residentFocusRouteStamp(leg: ResidentRoutineLeg): number {
  return digest(JSON.stringify([leg.residentCode, leg.startTick, leg.destination, leg.lengthM,
    leg.durationFantasySeconds, leg.indoorsOnArrival, leg.path.map(p => [p.eastM, p.northM])]));
}
function focusCheckpointCampaign(campaign: CampaignRecord): boolean {
  return validateCampaign(campaign) && campaign.seed === WORLD_SEED &&
    campaign.id === campaignIdFor(campaign.seed, campaign.createdAtMs);
}
type FocusedRoutineWalk = {
  admission: ResidentFocusAdmission;
  replans: ResidentFocusReplan[];
  unsupportedHistory?: boolean;
  place: Place;
  foundation: ResidentFoundation;
  walk: ReturnType<typeof trackResidentRoutineWalk>;
  blockedGoal?: string;
  /** Optional mutable-road host only. Normal SEED routes retain their
   * original checkpoint path until this pilot's affected history is proven. */
  road?:{pending:boolean;held:boolean;goal?:string;filter?:StreetClosureFilter;ownerState?:OwnerClosures;knownCrossing?:boolean;retryAfterTick?:number;history:ResidentRoadHistoryEvent[];historyBytes:number;affected:boolean;historyOverflow?:boolean;base?:ResidentRoadReplayBase};
  nextBoundaryTick: number;
  projected: Resident;
};

function residentRoutineContext(place: Place, foundation: ResidentFoundation, tick: number,replyAdvice?:{destination:"inn"|"market"|"home"}) {
  const lon = place.canonicalPosition.lon, day = localDayIndex(tick, lon),
    weekday = localWeekday(tick, lon), second = daySecond(tick, place),
    subject = { code: foundation.code, role: foundation.role, ageGroup: foundation.ageGroup, guardShift: foundation.guardShift },
    // Advice changes only the planned evening destination, not the schedule clock.
    plan = cachedDailyPlan(subject, foundation.traits, day, weekday, replyAdvice??eveningAdviceFor(foundation.code));
  const indoorsAtDestination = (step: number) => {
    const entry = plan[step], next = plan[step + 1];
    return entry.indoors || (entry.kind === "commute" && entry.anchor === "home" &&
      next?.anchor === "home" && next.indoors);
  };
  const { activity, index } = activityAt(plan, second), end = scheduledActivitySpanEnd(plan, index);
  const nextBoundaryTick = tick + (plan[index + 1]?.start ?? FANTASY_DAY_SECONDS) - second;
  return { second, plan, activity, index, indoorsAtDestination, nextBoundaryTick,
    timing: { activityStart: activity.start, activityEnd: end,
      activityProgress: Math.max(0, Math.min(1, (second - activity.start) / Math.max(1, end - activity.start))) },
    mood: moodAt(foundation.code, foundation.traits, day, weekday, second),
  };
}

function currentResidentFocusIntent(place: Place, foundation: ResidentFoundation, tick: number): ResidentFocusIntent {
  const { activity, index, indoorsAtDestination, nextBoundaryTick, timing, mood } = residentRoutineContext(place, foundation, tick),
    indoors = indoorsAtDestination(index),
    target = standingSpot(place, foundation, activity.anchor, anchorOffset(place, foundation, activity.anchor), !activity.indoors);
  return {
    destination: activity.anchor, target, indoors, nextBoundaryTick,
    task: activity.kind === "commute"
      ? (indoors ? "At home" : `Waiting at ${activity.anchor === "home" || activity.anchor === "work" ? activity.anchor : `the ${activity.anchor}`}`)
      : activity.anchor === "work" && activity.kind === "work" && (foundation.workOffset as ActivitySite).label
        ? workTask(foundation) : activity.task,
    activity: activity.kind === "commute" ? "rest" : activity.kind,
    mood, ...timing,
  };
}
type ScheduledResidentState = {
  homeIndoorTiming?: HomeIndoorTiming;
  task: string; route: string; offset: Offset; activity: ActivityKind; indoors: boolean;
  mood: ReturnType<typeof moodAt>;
  activityStart: number; activityEnd: number; activityProgress: number;
  travelProgress?: number; travelDistanceM?: number; walkAhead?: Offset[]; routineLeg?: ResidentRoutineLeg;
};
/** The final homecoming needs history if its real route is absent or cannot finish
 * by midnight; never infer arrival from the scheduled destination alone. */
export function unfinishedOrBlockedOvernightReturn(path: readonly Offset[] | null, remainingSeconds: number): boolean {
  if (!path) return true;
  // This only tests the arrival deadline after the route has passed its
  // original legal street/surface checks. Do not compute/discard an interpolated
  // walking position on every prior-day risk query.
  const lengthM = pathLength(path);
  if (lengthM <= 1e-6) return false;
  const durationSeconds = Math.max(60, lengthM / GOOD_ROAD_WALK_SPEED_MPS),
    progress = Math.max(0, Math.min(1, remainingSeconds / durationSeconds));
  return progress < 1;
}
/** Street routing normalizes endpoint strings. Its lower endpoint is always
 * sampled at exact t=0, whereas the higher endpoint's interpolated t=1 can
 * differ by one ULP. A blocked lower endpoint is therefore impossible for
 * an ordinary route in either caller direction. A field entry may avoid that
 * exact endpoint, so only its forward caller origin remains a safe proof. */
export function routineHasBlockedOrigin<T extends Offset>(
  legs: readonly { from: T; to: T; fromEntry?: Offset; toEntry?: Offset }[],
  walkable: (point: T) => boolean,
): boolean {
  for (const leg of legs) {
    const fromId = `${leg.from.eastM},${leg.from.northM}`,
      toId = `${leg.to.eastM},${leg.to.northM}`;
    if (compareText(fromId, toId) <= 0) {
      // A destination-only field connector may reverse the *core* street
      // route even when its fallback is forward. Its caller origin is then
      // sampled at t=1, not necessarily at the exact original coordinate.
      // A source field connector instead samples the exact origin at t=0.
      const coreChecksOrigin = !!leg.fromEntry || !leg.toEntry ||
        compareText(fromId, `${leg.toEntry.eastM},${leg.toEntry.northM}`) <= 0;
      if (coreChecksOrigin && !walkable(leg.from)) return true;
    } else if (!leg.fromEntry && !leg.toEntry && !walkable(leg.to)) {
      return true;
    }
  }
  return false;
}
/** An optimistic straight line is a strict lower bound on every legal street
 * route. If even that line cannot finish in time, do not run a costly street
 * search. All possibly timely routes still get full Simulation validation. */
export function provablyLateWithoutStreetSearch(from: Offset, to: Offset, remainingSeconds: number): boolean {
  const directMetres = Math.hypot(to.eastM - from.eastM, to.northM - from.northM);
  return directMetres > 1e-6 && (remainingSeconds < 60 ||
    directMetres > remainingSeconds * GOOD_ROAD_WALK_SPEED_MPS);
}
/** An unchanged anchor cannot create a prior-day trip or unresolved return.
 * This exact negative check precedes any standing-slot/physical route work. */
export function routineHasAnchorChange(plan: readonly { anchor: string }[]): boolean {
  for (let i = 1; i < plan.length; i++)
    if (plan[i].anchor !== plan[i - 1].anchor) return true;
  return false;
}
/** Exact proof independent of any other scheduled leg: one physically
 * impossible deadline makes the whole overnight chain uncertain. This may
 * preempt expensive route searches, never certify a route as traversable. */
export function routineHasProvablyLateLeg(legs: readonly {
  from: Offset; to: Offset; remainingSeconds: number;
}[]): boolean {
  for (const leg of legs)
    if (provablyLateWithoutStreetSearch(leg.from, leg.to, leg.remainingSeconds)) return true;
  return false;
}

/** Lower-bound distance after all possible legal standing-slot displacement.
 * A slot never extends beyond 4× its SEED ground radius. Returning false
 * means UNCERTAIN: the original exact slot and lawful street search must run. */
export function provablyLateWithStandingBounds(
  from: Offset, to: Offset, fromShiftM: number, toShiftM: number, remainingSeconds: number,
): boolean {
  if (fromShiftM < 0 || toShiftM < 0 || !Number.isFinite(fromShiftM) || !Number.isFinite(toShiftM)) return false;
  // Preserve a one-micrometre guard against floating-point rounding at a
  // strict deadline. Close calls continue through exact standing-slot routing.
  const minimumMetres = Math.max(0,
    Math.hypot(to.eastM - from.eastM, to.northM - from.northM) - fromShiftM - toShiftM - 1e-6);
  return minimumMetres > 1e-6 &&
    (remainingSeconds < 60 || minimumMetres > remainingSeconds * GOOD_ROAD_WALK_SPEED_MPS);
}

// Only a physically settled outcome may be reused in the exact current
// immutable plan and step. A nominal stroll can still be an actual commute.
const settledScheduleMemo = new Map<string, {
  plan: ReturnType<typeof residentRoutineContext>["plan"]; index: number; since: number;
  result: ScheduledResidentState;
}>();
function localScheduleWithoutArrival(result: ScheduledResidentState): ScheduledResidentState {
  const h=result.homeIndoorTiming;
  return h ? {...result,homeIndoorTiming:{dayStartTick:h.dayStartTick,...(h.departureTick!==undefined?{departureTick:h.departureTick}:{})}} : result;
}
// Only the scoped evaluator below can construct this internal policy token.
const VERIFIED_UNTOUCHED=Symbol("verified-untouched");
type VerifiedUntouchedPolicy={token:typeof VERIFIED_UNTOUCHED;closure?:StreetClosureFilter};
function scheduleAt(place: Place, foundation: ResidentFoundation, tick: number, phases?: ResidentEvaluationPhases, inspectLeg = false, scheduledStationary = false, preparedContext?:ReturnType<typeof residentRoutineContext>,policy?:VerifiedUntouchedPolicy): ScheduledResidentState {
  const verifiedUntouched=policy?.token===VERIFIED_UNTOUCHED;
  // Current intent is independent of physical arrival. The final activity of
  // one day can continue into the next at the same anchor (e.g., night watch).
  const { second, plan, activity, index, indoorsAtDestination, timing, mood } = preparedContext ?? residentRoutineContext(place, foundation, tick);
  // The owner's SEED schedule is direct location authority for an untouched
  // stationary resident. Replaying today's historic routes for this query is
  // neither required nor evidence of a witnessed journey. Explicit native
  // arrival/leg inspection and carried/journal state use the separate path.
  const memoKey=foundation.code, prior=!verifiedUntouched&&scheduledStationary&&!inspectLeg?settledScheduleMemo.get(memoKey):undefined;
  if(prior&&prior.plan===plan&&prior.index===index&&tick>=prior.since)
    return localScheduleWithoutArrival({...prior.result,mood,...timing});
  // Verified policy may place current non-walking intent directly even after
  // earlier anchor changes. Never reuse a legacy hypothetical-overdue memo.
  const sameAnchorCommute=verifiedUntouched&&activity.kind==="commute"&&(index===0||plan[index-1].anchor===activity.anchor);
  if ((!inspectLeg||verifiedUntouched) && (sameAnchorCommute || activity.kind!=="commute"&&
      (verifiedUntouched||scheduledStationary&&!routineHasAnchorChange(plan.slice(0,index+1))))) {
    const indoors=indoorsAtDestination(index),
      offset=standingSpot(place,foundation,activity.anchor,anchorOffset(place,foundation,activity.anchor),!activity.indoors);
    const nextAway=indoors&&activity.anchor==="home"?plan.slice(index+1).find(step=>step.anchor!=="home"):undefined;
    const homeIndoorTiming=indoors&&activity.anchor==="home"?{dayStartTick:tick-second,
      ...(nextAway?{departureTick:tick-second+nextAway.start}:{})}:undefined;
    return {task:sameAnchorCommute?(indoors?"At home":`Waiting at ${activity.anchor}`):activity.anchor==="work"&&activity.kind==="work"&&(foundation.workOffset as ActivitySite).label?workTask(foundation):activity.task,
      route:anchorRoute(place,foundation,activity.anchor),offset,activity:sameAnchorCommute?"rest":activity.kind,indoors,mood,...timing,
      ...(homeIndoorTiming?{homeIndoorTiming}:{})};
  }

  // A proven untouched current commute begins at the previous authoritative
  // scheduled anchor, not the start of today's hypothetical travel history.
  // Caller must have already applied the physical current-leg relevance gate.
  if(verifiedUntouched&&activity.kind==="commute"&&index>0){
    const previous=plan[index-1],origin=standingSpot(place,foundation,previous.anchor,anchorOffset(place,foundation,previous.anchor),!previous.indoors),
      destination=standingSpot(place,foundation,activity.anchor,anchorOffset(place,foundation,activity.anchor),!activity.indoors),
      path=routinePath(place,origin,destination,fieldEntry(place,foundation,previous.anchor),fieldEntry(place,foundation,activity.anchor),policy?.closure);
    if(phases)phases.currentRouteChecks=(phases.currentRouteChecks??0)+1;
    if(!path)return {task:`Blocked: no legal walking route to ${activity.anchor}`,route:`BLOCKED: ${anchorRoute(place,foundation,previous.anchor)} → ${anchorRoute(place,foundation,activity.anchor)}`,
      offset:origin,activity:"rest",indoors:previous.indoors,mood,...timing};
    const elapsed=second-activity.start,moved=timedWalkOnPath(path,elapsed);
    if(moved.progress<1)return {task:activity.task,route:`${anchorRoute(place,foundation,previous.anchor)} → ${anchorRoute(place,foundation,activity.anchor)}`,
      offset:moved.offset,activity:"commute",indoors:false,mood,...timing,travelProgress:moved.progress,travelDistanceM:moved.lengthM,
      walkAhead:walkWindowOnPath(path,elapsed,TIME_SCALE),...(inspectLeg?{routineLeg:{
        residentCode:foundation.code,startTick:tick-elapsed,destination:activity.anchor,path:path.map(p=>({...p})),lengthM:moved.lengthM,
        distanceM:moved.progress*moved.lengthM,durationFantasySeconds:moved.durationSeconds,indoorsOnArrival:indoorsAtDestination(index)
      }}:{})};
    const indoors=indoorsAtDestination(index);
    return {task:indoors?"At home":`Waiting at ${activity.anchor}`,route:anchorRoute(place,foundation,activity.anchor),
      offset:moved.offset,activity:"rest",indoors,mood,...timing};
  }

  // Begin at today's deterministic first anchor without replaying yesterday's
  // routes on camera/inspection; only actual requested walks validate geometry.
  const initialAnchor: RoutineAnchor = plan[0].anchor,
    morning = standingSpot(place, foundation, initialAnchor,
      anchorOffset(place, foundation, initialAnchor), !plan[0].indoors);
  let offset = morning,
    actualAnchor: RoutineAnchor | "en route" = initialAnchor,
    actuallyIndoors = plan[0].indoors;
  let homeArrivalSecond:number|undefined;
  type Leg = { path: Offset[]; start: number; origin: RoutineAnchor | "en route"; destination: RoutineAnchor; indoorsOnArrival: boolean };
  let leg: Leg | undefined;
  let blocked: { origin: RoutineAnchor | "en route"; destination: RoutineAnchor } | undefined;
  const advance = (atSecond: number) => {
    if (!leg) return;
    const moved = timedWalkOnPath(leg.path, atSecond - leg.start);
    offset = moved.offset;
    if (moved.progress >= 1) {
      actualAnchor = leg.destination;
      actuallyIndoors = leg.indoorsOnArrival;
      if(leg.destination==="home"&&leg.indoorsOnArrival)homeArrivalSecond=leg.start+moved.durationSeconds;
      else homeArrivalSecond=undefined;
      leg = undefined;
    } else {
      actualAnchor = "en route";
      actuallyIndoors = false;
    }
  };
  for (let step = 1; step <= index; step++) {
    if (plan[step].anchor === plan[step - 1].anchor) continue;
    advance(plan[step].start);
    if (!leg && !blocked && actualAnchor === plan[step - 1].anchor)
      actuallyIndoors = indoorsAtDestination(step - 1);
    if(phases)phases.historicalRouteChecks=(phases.historicalRouteChecks??0)+1;
    const next = plan[step],
      destination = standingSpot(place, foundation, next.anchor, anchorOffset(place, foundation, next.anchor), !next.indoors),
      // advance() mutates actualAnchor in its closure. TypeScript cannot see
      // that assignment here, but the runtime value can be "en route".
      origin = actualAnchor as RoutineAnchor | "en route",
      path = routinePath(place, offset, destination,
        origin === "en route" ? undefined : fieldEntry(place, foundation, origin),
        fieldEntry(place, foundation, next.anchor));
    if (!path) {
      leg = undefined;
      blocked = { origin, destination: next.anchor };
    } else {
      leg = { path, start: next.start, origin, destination: next.anchor, indoorsOnArrival: indoorsAtDestination(step) };
      blocked = undefined;
    }
  }
  if (leg) {
    const moved = timedWalkOnPath(leg.path, second - leg.start);
    if (moved.progress < 1)
      return {
        task: `Walking to ${leg.destination === "work" ? "work" : leg.destination === "home" ? "home" : `the ${leg.destination}`}`,
        route: `${leg.origin === "en route" ? "En route" : anchorRoute(place, foundation, leg.origin)} → ${anchorRoute(place, foundation, leg.destination)}`,
        offset: moved.offset, activity: "commute" as ActivityKind, indoors: false, mood,
        ...timing, travelProgress: moved.progress, travelDistanceM: moved.lengthM,
        walkAhead: walkWindowOnPath(leg.path, second - leg.start, TIME_SCALE),
        ...(inspectLeg ? { routineLeg: {
          residentCode: foundation.code, startTick: tick - (second - leg.start),
          destination: leg.destination, path: leg.path.map(p => ({ ...p })),
          lengthM: moved.lengthM, distanceM: moved.progress * moved.lengthM,
          durationFantasySeconds: moved.durationSeconds, indoorsOnArrival: leg.indoorsOnArrival,
        } } : {}),
      };
    offset = moved.offset;
    if(leg.destination==="home"&&leg.indoorsOnArrival)homeArrivalSecond=leg.start+moved.durationSeconds;
    else homeArrivalSecond=undefined;
  }
  if (blocked)
    return {
      task: `Blocked: no legal walking route to ${blocked.destination}`,
      route: `BLOCKED: ${blocked.origin === "en route" ? "en route" : anchorRoute(place, foundation, blocked.origin)} → ${anchorRoute(place, foundation, blocked.destination)}`,
      offset, activity: "rest" as ActivityKind, indoors: actuallyIndoors, mood,
      ...timing, travelProgress: undefined as number | undefined, travelDistanceM: undefined as number | undefined,
      walkAhead: undefined as Offset[] | undefined,
    };
  // A walk that arrived before the next step begins becomes waiting at the destination.
  const arrived = activity.kind === "commute", indoors = indoorsAtDestination(index);
  let homeIndoorTiming:HomeIndoorTiming|undefined;
  if(indoors&&activity.anchor==="home"){
    const dayStartTick=tick-second,nextAway=plan.slice(index+1).find(step=>step.anchor!=="home");
    let arrivedStep:typeof plan[number]|undefined;
    if(homeArrivalSecond!==undefined)for(let i=plan.length-1;i>=0;i--)if(plan[i].start<=homeArrivalSecond){arrivedStep=plan[i];break;}
    homeIndoorTiming={dayStartTick,...(homeArrivalSecond!==undefined&&arrivedStep?{arrivedTick:dayStartTick+homeArrivalSecond,
      entryActivity:arrivedStep.kind==="commute"?"rest":arrivedStep.kind}:{}),
      ...(nextAway?{departureTick:dayStartTick+nextAway.start}:{})};
  }
  const result:ScheduledResidentState = {
    ...(homeIndoorTiming?{homeIndoorTiming}:{}),
    task: arrived && indoors ? "At home" : arrived ? `Waiting at ${activity.anchor === "work" ? "work" : activity.anchor === "home" ? "home" : `the ${activity.anchor}`}` :
      activity.anchor === "work" && activity.kind === "work" && (foundation.workOffset as ActivitySite).label ? workTask(foundation) : activity.task,
    route: anchorRoute(place, foundation, activity.anchor), offset,
    activity: (arrived ? "rest" : activity.kind) as ActivityKind,
    indoors, mood, ...timing,
    travelProgress: undefined as number | undefined, travelDistanceM: undefined as number | undefined,
    walkAhead: undefined as Offset[] | undefined,
  };
  if(scheduledStationary&&!inspectLeg&&activity.kind!=="commute"){
    settledScheduleMemo.delete(memoKey);
    settledScheduleMemo.set(memoKey,{plan,index,since:tick,result});
    while(settledScheduleMemo.size>2048)settledScheduleMemo.delete(settledScheduleMemo.keys().next().value!);
    return localScheduleWithoutArrival(result);
  }
  return result;
}
/** Preserve the exact scheduled point. Invalid ground is reported, not
 * "corrected" by moving a resident radially toward the settlement centre. */
export function legalPosition(
  place: Place,
  eastM: number,
  northM: number,
): { position: CanonicalPosition; x: number; z: number; grounded: boolean } {
  const candidate = canonicalOffset(place, eastM, northM),
    presentation = lonLatToSource(candidate.lon, candidate.lat),
    surface = finalSurfaceAt(presentation.x, presentation.z);
  return {
    position: { lon: candidate.lon, lat: candidate.lat, elevation: surface.surfaceHeight },
    x: presentation.x,
    z: presentation.z,
    grounded: residentWalkableSurface(surface),
  };
}

/** A resident's indoor state belongs to an authoritative site, not any nearby
 * footprint. Feature IDs contain the canonical plot ID after their world prefix. */
export function residentOccupiesBuilding(
  resident: Pick<Resident, "indoors" | "route" | "homeBuilding" | "homeEntrance" | "workplace">,
  building: { code: string; kind: string; service?: string },
): boolean {
  if (!resident.indoors || resident.route.startsWith("BLOCKED:")) return false;
  if (building.kind === "residence")
    return building.code.endsWith(`/${resident.homeBuilding}`) &&
      (resident.route === resident.homeEntrance || resident.route.startsWith(`${resident.homeBuilding}/`));
  if (building.kind !== "service" || !building.service) return false;
  const settlementCode = resident.homeBuilding.split("/RESIDENCE/")[0];
  if (!building.code.includes(`/${settlementCode}/PLOT/`)) return false;
  const site = building.service.replaceAll("-", "_").toUpperCase();
  return resident.route === `${settlementCode}/${site}` ||
    (resident.route === resident.workplace && resident.workplace === `${settlementCode}/SERVICE/${site}`);
}

/** An indoor service worker must occupy THIS rendered plot, not merely share
 * the service name or fall within the spatial query's larger search radius.
 * Use the canonical metric and the same yaw convention as world footprints. */
export function residentInsideRenderedService(
  resident: Pick<Resident, "x" | "z">,
  building: { x: number; z: number; widthM?: number; depthM?: number; yawRad?: number },
): boolean {
  if (!building.widthM || !building.depthM || building.widthM <= 0 || building.depthM <= 0)
    return false;
  const metric = sourceUnitsPerMetreAt(building.z),
    dx = wrapSourceX(resident.x - building.x) / metric.x,
    dz = (resident.z - building.z) / metric.z,
    yaw = building.yawRad ?? 0, c = Math.cos(yaw), s = Math.sin(yaw);
  return Math.abs(dx * c - dz * s) <= building.widthM / 2 &&
    Math.abs(dx * s + dz * c) <= building.depthM / 2;
}

/**
 * Physical precondition for handing an item over. Simulation owns whether two
 * people are actually close enough; the inventory module owns ownership. The
 * two never swap roles, and a refused proposal moves nothing.
 */
export function itemExchangeLegalBetween(
  giver: Pick<Resident, "code" | "settlement" | "grounded" | "position" | "indoors">,
  receiver: Pick<Resident, "code" | "settlement" | "grounded" | "position" | "indoors">,
): TransferVerdict {
  if (giver.indoors || receiver.indoors)
    return { ok: false, reason: "Step outside to hand something over." };
  const distanceM = greatCircleDistance(giver.position, receiver.position);
  return itemExchangeLegal(
    { code: giver.code, settlement: giver.settlement, grounded: giver.grounded },
    { code: receiver.code, settlement: receiver.settlement, grounded: receiver.grounded },
    distanceM,
  );
}

/** Readable site caption for the inspector only. Full SEED identities remain accessible. */
export function readableResidentSite(code: string): string {
  const parts = code.split("/");
  const residence = parts.lastIndexOf("RESIDENCE");
  if (residence >= 0) {
    const number = parts[residence + 1] ?? "";
    return `Residence ${number}${parts.includes("ENTRANCE") ? " entrance" : ""}`;
  }
  const gate = parts.lastIndexOf("GATE");
  if (gate >= 0 && /^[0-9]+$/.test(parts[gate + 1] ?? "")) {
    const number = Number(parts[gate + 1]) + 1;
    const post = parts[gate + 2] === "POST" && /^[0-9]+$/.test(parts[gate + 3] ?? "")
      ? ` post ${Number(parts[gate + 3]) + 1}` : "";
    return `Gate ${number}${post}`;
  }
  const site = parts.slice(-2);
  return site.join(" ").replaceAll("_", " ").toLowerCase();
}

/** A failed walk is a concrete origin/destination fact, not a generic warning.
 * Retain the precise authoritative code in the expandable diagnostics. */
export function readableResidentRoute(route: string): string {
  const blocked = route.startsWith("BLOCKED:");
  const detail = blocked ? route.slice("BLOCKED:".length).trim() : route;
  const readable = detail.split(" → ").map(part => part.includes("/") ? readableResidentSite(part) : part).join(" → ");
  return blocked ? `Blocked — ${readable}` : readable;
}

/** Player-facing resident facts and close-up actors are not optional scenery.
 * Once coherent terrain is available, allow bounded resident sprites before
 * roads, buildings and decorative meshes finish streaming. */
export function residentViewQuery(
  halfHeight: number, panelOpen: boolean, terrainReady: boolean,
) {
  const actors = terrainReady && isHeroScale(halfHeight);
  return { actors, inspect: actors || (panelOpen && halfHeight < 80) };
}

/** Keep the explicitly selected SEED identity across camera/LOD query changes.
 * Only one off-screen resident is resolved; never scan or rebuild the population. */
export function residentInspectorSelection<T extends { code: string; index: number }>(
  visible: readonly T[], selectedCode: string, resolve: (code: string) => T | undefined,
  limit = 16,
) {
  const nearby = [...visible].sort((a, b) => a.index - b.index).slice(0, limit),
    selectedNearby = nearby.find(resident => resident.code === selectedCode),
    selectedVisible = visible.find(resident => resident.code === selectedCode),
    extra = selectedCode && !selectedNearby ? selectedVisible ?? resolve(selectedCode) : undefined,
    records = extra ? [extra, ...nearby] : nearby,
    retained = selectedCode || nearby[0]?.code || "";
  return {
    records,
    selectedCode: retained,
    outsideView: !!extra && !selectedVisible,
    unavailable: !!selectedCode && !selectedNearby && !extra,
  };
}

/** Stable first-answer caption; camera visibility is presentation-only. */
export function residentShortLabel(resident: Pick<Resident, "index" | "role">, outsideView = false) {
  return `Resident ${resident.index + 1} · ${resident.role.replaceAll("-", " ")}${outsideView ? " · off-screen" : ""}`;
}

/** Observational per-query worker totals; never used to schedule or validate an actor. */
export type ResidentEvaluationPhases = {
  candidateLookupMs: number;
  foundationMs: number;
  doorMs: number;
  scheduleMs: number;
  overnightRiskMs: number;
  overnightStopsMs?: number;
  overnightRoutesMs?: number;
  historicalRouteChecks?: number;
  currentRouteChecks?: number;
  unavailableNativeDoor?:number;unavailableNativeClosure?:number;
  unavailableCurrentSamples?:{code:string;reason:CurrentNativeUnavailableReason}[];
  directStationary?:number;deferredWalks?:number;protectedEvaluations?:number;legacyEvaluations?:number;
  protectedMainMovement?:number;protectedMainMovementSamples?:string[];
  groundingMs: number;
  evaluated: number;
};

/** State is reconstructed only from immutable SEED foundation + absolute Fantasy Game Time. */
export function residentAt(place: Place, index: number, tick: number, phases?: ResidentEvaluationPhases,
  inspectRoutineLeg?: (leg: ResidentRoutineLeg) => void, scheduledStationary = false, preparedContext?:ReturnType<typeof residentRoutineContext>,policy?:VerifiedUntouchedPolicy): Resident {
  const started = phases ? performance.now() : 0;
  const seeded = residentFoundationAt(place, index),
    foundationDone = phases ? performance.now() : 0,
    door = resolvedSettlementHomeDoorFor(place, index),
    doorDone = phases ? performance.now() : 0,
    // The character stands at the same resolved front-wall door as the house
    // renderer/inspector. Keep this lazy: registry and spatial-index builds must
    // never resolve every home's geometry just to query population identity.
    homeOffset = door ? offsetForSource(place, door.x, door.z) : seeded.homeOffset,
    foundation = door ? { ...seeded, homeOffset,
      workOffset: seeded.workOffset === seeded.homeOffset ? homeOffset : seeded.workOffset } : seeded,
    schedule = scheduleAt(place, foundation, tick, phases, Boolean(inspectRoutineLeg), scheduledStationary, preparedContext,policy),
    scheduleDone = phases ? performance.now() : 0,
    location = legalPosition(place, schedule.offset.eastM, schedule.offset.northM),
    groundingDone = phases ? performance.now() : 0,
    grounded = !!door && location.grounded,
    blockedReason = !door ? "assigned house has no legally resolved doorway"
      : !location.grounded ? "scheduled position has no legal ground" : undefined;
  if (phases) {
    phases.foundationMs += foundationDone - started;
    phases.doorMs += doorDone - foundationDone;
    phases.scheduleMs += scheduleDone - doorDone;
    phases.groundingMs += groundingDone - scheduleDone;
    phases.evaluated++;
  }
  if (!blockedReason && schedule.routineLeg) inspectRoutineLeg?.(schedule.routineLeg);
  return {
    ...foundation,
    ...location,
    grounded,
    task: blockedReason ? `Blocked: ${blockedReason}` : schedule.task,
    route: blockedReason ? `BLOCKED: ${blockedReason}` : schedule.route,
    activity: blockedReason ? "rest" : schedule.activity,
    indoors: !blockedReason && schedule.indoors,
    ...(!blockedReason&&schedule.homeIndoorTiming?{homeIndoorTiming:schedule.homeIndoorTiming}:{}),
    mood: schedule.mood,
    activityStart: schedule.activityStart,
    activityEnd: schedule.activityEnd,
    activityProgress: schedule.activityProgress,
    ...(blockedReason || schedule.travelProgress === undefined ? {} : {
      travelProgress: schedule.travelProgress, travelDistanceM: schedule.travelDistanceM,
      walkAhead: schedule.walkAhead?.map((o) => {
        const c = canonicalOffset(place, o.eastM, o.northM), p = lonLatToSource(c.lon, c.lat);
        return { x: p.x, z: p.z };
      }),
    }),
  };
}
/** Unmodified scheduled projection; a stationary anchor is not a receipt of
 * observed historical arrival. Active commute handling remains physical here. */
export function scheduledResidentAt(place:Place,index:number,tick:number,phases?:ResidentEvaluationPhases):Resident{
 return residentAt(place,index,tick,phases,undefined,true);
}
export type CurrentNativeUnavailableReason="missing-native-door"|"missing-native-closure";
function unavailableCurrentResident(code:string,reason:CurrentNativeUnavailableReason,phases?:ResidentEvaluationPhases){
  if(phases){
    if(reason==="missing-native-door")phases.unavailableNativeDoor=(phases.unavailableNativeDoor??0)+1;
    else phases.unavailableNativeClosure=(phases.unavailableNativeClosure??0)+1;
    // Diagnostic only, bounded by query; no new resident history or pose.
    const samples=phases.unavailableCurrentSamples??=[];
    if(samples.length<16&&!samples.some(row=>row.code===code&&row.reason===reason))samples.push({code,reason});
  }
  return {kind:"unavailable",reason} as const;
}
/** Bounded actual source implementation for an independently verified
 * untouched actor. Explicitly unknown/recorded results are NOT regenerated
 * here: caller retains original protected projection/legacy authority.
 * No actor is fabricated when current walk is provably out of reach. */
export function evaluateVerifiedUntouchedResident(place:Place,index:number,tick:number,provenance:ResidentProvenance,
 player:Readonly<{x:number;z:number}>,phases?:ResidentEvaluationPhases,
 currentClosure?:()=>Readonly<{owner:string;state:OwnerClosures}>|undefined,
 inspectRoutineLeg?:(leg:ResidentRoutineLeg)=>void):
 {kind:"resolved";resident:Resident}|{kind:"deferred"}|{kind:"protected-main"}|{kind:"legacy-authority"}|{kind:"unavailable";reason:CurrentNativeUnavailableReason}{
  if(provenance.kind==="protected")return {kind:"protected-main"};
  if(provenance.kind!=="known-untouched")return {kind:"legacy-authority"};
  const seeded=residentFoundationAt(place,index),context=residentRoutineContext(place,seeded,tick),
    decision=untouchedRoutineDecision(provenance,context.plan,context.index);
  if(decision==="legacy-authority"||decision==="protected-main")return {kind:decision};
  let closure:StreetClosureFilter|undefined;
  if(decision==="current-walk"){
    const door=resolvedSettlementHomeDoorFor(place,index);
    // A valid ordinary sparse record cannot invent an origin when its real
    // house has no resolved native door. Legacy residentAt would mark it
    // ungrounded anyway, after replaying unrelated earlier trips. No pose.
    if(!door)return unavailableCurrentResident(seeded.code,"missing-native-door",phases);
    const homeOffset=offsetForSource(place,door.x,door.z),foundation={...seeded,homeOffset,workOffset:seeded.workOffset===seeded.homeOffset?homeOffset:seeded.workOffset},
      previous=context.plan[context.index-1],origin=anchorOffset(place,foundation,previous.anchor),
      ground=!previous.indoors&&previous.anchor!=="home"&&!(foundation.role==="guard"&&previous.anchor==="work")
        ?settlementAnchors(place).areas.get(coordKey(origin)):undefined,
      reach=currentUntouchedWalkReach(context.plan,context.index,FANTASY_DAY_SECONDS,GOOD_ROAD_WALK_SPEED_MPS,TIME_SCALE);
    // Same proven standing-slot displacement bound as current focus admission.
    // A remote walk must not build the standing ranks merely to reject it.
    const local=offsetForSource(place,player.x,player.z);
    if(untouchedRoutineDecision(provenance,context.plan,context.index,{player:local,from:origin,travelReachM:reach===undefined?undefined:reach+(ground?4*ground.radiusM:0)+.01})==="deferred-walk")return {kind:"deferred"};
    // Actual open/blocked owner authority must come from the main native
    // closure host; a missing/corrupt snapshot is not an open-road fact.
    const current=currentClosure?.();
    if(!current||current.owner!==place.code||current.state.state==="invalid"||
      current.state.edges.some(edge=>edge.owner!==place.code)||
      (current.state.state==="open")!==(current.state.edges.length===0))return unavailableCurrentResident(seeded.code,"missing-native-closure",phases);
    const filters=current.state.edges.map(edge=>nativeStreetClosureAllows(edge,p=>offsetForSource(place,p.x,p.z)));
    if(filters.length)closure=(a,b)=>filters.every(allow=>allow(a,b));
  }
  // Existing door and native grounding remain mandatory; the new explicit
  // policy is never fed into old settled schedule memo or arrival inspection.
  if(phases){phases.historicalRouteChecks??=0;phases.currentRouteChecks??=0;}
  const resident=residentAt(place,index,tick,phases,inspectRoutineLeg,false,context,{token:VERIFIED_UNTOUCHED,closure});
  return {kind:"resolved",resident};
}
export function summaryAt(code: string, tick: number): CountryState {
  const baseline = digest(code) % 5000;
  return {
    code,
    population: countryLogicalPopulation(code),
    grain: baseline + Math.floor(tick / 60) * 12,
    lastTick: tick,
    tier: "coarse",
  };
}

const countryPlaces = new Map<string, Place[]>();
for (const country of countries)
  countryPlaces.set(
    country.code,
    places.filter(
      (place) =>
        place.continent === country.continent && place.country === country.id,
    ),
  );
function bucketX(x: number) {
  const wrapped = wrapSourceX(x),
    shifted = wrapped + SOURCE_PRESENTATION_WIDTH / 2,
    count = Math.ceil(SOURCE_PRESENTATION_WIDTH / PLACE_BUCKET_SOURCE);
  return ((Math.floor(shifted / PLACE_BUCKET_SOURCE) % count) + count) % count;
}
function bucketZ(z: number) {
  return Math.floor(z / PLACE_BUCKET_SOURCE);
}
const placeBuckets = new Map<string, Place[]>();
for (const place of places) {
  const key = `${bucketX(place.x)}/${bucketZ(place.z)}`,
    bucket = placeBuckets.get(key);
  if (bucket) bucket.push(place);
  else placeBuckets.set(key, [place]);
}
/** Shared stable population sampling order for serial and parallel view queries. */
export function residentOrderFor(place: Place) {
  const population = populationOf(place), start = digest(`${place.code}/VISIBLE_START`) % population;
  return (index: number) => (index - start + population) % population;
}
function nearbyPlaces(x: number, z: number, radius: number) {
  const countX = Math.ceil(SOURCE_PRESENTATION_WIDTH / PLACE_BUCKET_SOURCE),
    reach = radius + MAX_RESIDENT_ROAM_SOURCE / Math.max(.05, Math.cos(sourceToLonLat(x,z).lat)),
    cellReach = Math.ceil(reach / PLACE_BUCKET_SOURCE),
    centerX = bucketX(x),
    centerZ = bucketZ(z),
    found = new Map<string, Place>();
  for (let dz = -cellReach; dz <= cellReach; dz++)
    for (let dx = -cellReach; dx <= cellReach; dx++) {
      const bx = ((centerX + dx) % countX + countX) % countX,
        bucket = placeBuckets.get(`${bx}/${centerZ + dz}`);
      if (bucket) for (const place of bucket) found.set(place.code, place);
    }
  // A village-view request must not cold-index a large, lexically earlier city
  // before the village at the actual camera focus. Distance is canonical and
  // wrap-aware; stable SEED codes break ties without randomness.
  return [...found.values()].sort((a, b) =>
    sourceDistance(a.x, a.z, x, z) - sourceDistance(b.x, b.z, x, z) || compareText(a.code, b.code));
}
function sourceDistance(ax: number, az: number, bx: number, bz: number) {
  return Math.hypot(wrapSourceX(ax - bx), az - bz);
}
function countryLogicalPopulation(code: string) {
  return (countryPlaces.get(code) ?? []).reduce(
    (total, place) => total + populationOf(place),
    0,
  );
}
function relativeSourceForOffset(
  place: Place,
  offset: { eastM: number; northM: number },
) {
  const canonical = canonicalOffset(place, offset.eastM, offset.northM),
    source = lonLatToSource(canonical.lon, canonical.lat);
  return {
    x: wrapSourceX(source.x - place.x),
    z: source.z - place.z,
  };
}
function residentIndexFor(place: Place, shard?: { index: number; count: number },
  onCandidate?: (index: number, bounds: ResidentBucketBounds) => boolean,
  stopAfterIndexed?: (index: number, bounds: ResidentBucketBounds) => boolean): ResidentSpatialIndex {
  const bounds: (ResidentBucketBounds | undefined)[] = [],
    population = populationOf(place),
    anchors = settlementAnchors(place),
    // One final SEED border/lot reconciliation per cold spatial index.
    // Previously each residentFoundationAt() called settlementExteriorFor()
    // and repeated the same village border reconciliation thousands of times.
    exteriorPlan = settlementExteriorFor(place),
    // Only immutable, reusable place/work offsets share conversions within
    // this one cold index build. Distinct resident homes and guard overrides
    // retain their exact authoritative projection, without rounding.
    sharedProjection = new Map<string, ReturnType<typeof relativeSourceForOffset>>(),
    projectShared = (offset: Offset) => {
      const key = `${offset.eastM}/${offset.northM}`,
        cached = sharedProjection.get(key);
      if (cached) return cached;
      const projected = relativeSourceForOffset(place, offset);
      // Bound disposable index-build scratch; no cross-country cache or SEED state.
      if (sharedProjection.size >= 4096)
        sharedProjection.delete(sharedProjection.keys().next().value!);
      sharedProjection.set(key, projected);
      return projected;
    },
    sharedPoints = [anchors.inn, anchors.market, anchors.plaza, anchors.keep].map(projectShared),
    // Public anchors are shared by every resident in this settlement. Their
    // exact enclosing rectangle needs constructing only once per cold index.
    sharedMinX = Math.min(...sharedPoints.map(point => point.x)),
    sharedMaxX = Math.max(...sharedPoints.map(point => point.x)),
    sharedMinZ = Math.min(...sharedPoints.map(point => point.z)),
    sharedMaxZ = Math.max(...sharedPoints.map(point => point.z));
  // Cold first-fact queries visit identities in their final rotated SEED
  // order. A fully resolved first resident can be reported before unrelated
  // residents finish indexing, while the final index remains complete.
  const rotatedStart = onCandidate || stopAfterIndexed ? digest(`${place.code}/VISIBLE_START`) % population : 0;
  let previewResolved = false;
  for (let order = 0; order < population; order++) {
    const index = (rotatedStart + order) % population;
    // Shard assignments are exact resident-index congruences. In a cold worker,
    // do not construct thousands of unrelated immutable homes, work sites or
    // canonical projections only to discard them after index construction.
    if (shard && index % shard.count !== shard.index) continue;
    // A resident can be anywhere on the corridors between its own places and the public ones it visits.
    const foundation = residentSpatialFactsAt(place, index, exteriorPlan),
      // A guard whose assigned frontage was physically blocked may own a
      // different legal SEED spare lot. Only the small fixed watch roster is
      // resolved here; never materialize all household doors for indexing.
      guardDoor = foundation.role === "guard" ? resolvedSettlementHomeDoorFor(place, index) : undefined,
      resolvedGuardHome = guardDoor ? offsetForSource(place, guardDoor.x, guardDoor.z) : undefined,
      home = relativeSourceForOffset(place, foundation.homeOffset),
      guardHome = resolvedGuardHome ? relativeSourceForOffset(place, resolvedGuardHome) : undefined,
      work = projectShared(foundation.workOffset),
      garden = projectShared(gardenSite(place, foundation)),
      market = projectShared(neighbourhoodSite(place, foundation, "market")),
      // Identical exact extrema to the original all-points reduction, without
      // creating eight-point arrays and four map arrays for every SEED resident.
      pad = (place.kind === "city" ? 90 : 45) / CANONICAL_METRES_PER_SOURCE_UNIT,
      minX = Math.min(home.x, guardHome?.x ?? Infinity, work.x, sharedMinX, garden.x, market.x) - pad,
      maxX = Math.max(home.x, guardHome?.x ?? -Infinity, work.x, sharedMaxX, garden.x, market.x) + pad,
      minZ = Math.min(home.z, guardHome?.z ?? Infinity, work.z, sharedMinZ, garden.z, market.z) - pad,
      maxZ = Math.max(home.z, guardHome?.z ?? -Infinity, work.z, sharedMaxZ, garden.z, market.z) + pad,
      bx0 = Math.floor(minX / RESIDENT_BUCKET_SOURCE),
      bx1 = Math.floor(maxX / RESIDENT_BUCKET_SOURCE),
      bz0 = Math.floor(minZ / RESIDENT_BUCKET_SOURCE),
      bz1 = Math.floor(maxZ / RESIDENT_BUCKET_SOURCE);
    const bound = bounds[index] = { bx0, bx1, bz0, bz1 };
    if (onCandidate && !previewResolved)
      previewResolved = onCandidate(index, bound);
    // Cold actor presentation needs no more than the canonical first bounded
    // batch. Stop construction only for a transient scan, never cache a partial
    // spatial index or omit any legal check on a returned resident.
    if (stopAfterIndexed?.(index, bound)) break;
  }
  return { bounds, population };
}

type ResidentLocalPolicy=Readonly<{key:string;tick:number;player:{x:number;z:number};
  classify:(owner:string,code:string)=>ResidentProvenance;closureIds:(owner:string)=>readonly string[]|undefined}>;
export class LazySimulation {
  tick = 0;
  activeCountry = "";
  interested = new Set<string>();
  summaries = new Map<string, CountryState>();
  private lastQuery: QueryStats = {
    settlements: 0,
    candidateResidents: 0,
    evaluatedResidents: 0,
    returnedResidents: 0,
  };
  private residentEvaluationsSinceAdvance = 0;
  private reconstructionCount = 0;
  private residentIndexBuilds = 0;
  private residentIndexes = new Map<string, ResidentSpatialIndex>();
  private lastResidentIndexBuildMs = 0;
  /** Read-only profiling of the most recent focused query; never affects SEED or routines. */
  get residentIndexBuildMs() { return this.lastResidentIndexBuildMs; }
  // Intentionally dormant until the live view, save restore and accepted-trip
  // handoff are wired and verified. Workers never own a committed focus cursor.
  private focusedRoutineWalks = new Map<string, FocusedRoutineWalk>();
  private residentFocusView?: ResidentFocusView;
  private roadClosureHost?:{events:ReturnType<typeof createRouteObstacleEvents>;routes:ActiveOwnerRoadRoutes;owners:Map<string,Place>;filters:WeakMap<OwnerClosures,StreetClosureFilter|undefined>};
  private roadChecks=0;private roadReplans=0;private roadHolds=0;private roadChanges=0;
  /** The campaign host explicitly enables the mutable road authority. Until
   * physical producer and closure-history restore are wired, it remains a
   * source-only pilot; ordinary game startup does not instantiate it. */
  configureResidentRoadClosures(campaign:CampaignRecord,storage:MutableDeltaStorage):boolean{
    if(!focusCheckpointCampaign(campaign)||this.roadClosureHost||this.focusedRoutineWalks.size)return false;
    const owners=new Map<string,Place>(),resolve=(code:string)=>{
      const p=owners.get(code)??places.find(x=>x.code===code);if(!p)return;owners.set(code,p);return {owner:code,streets:settlementExteriorFor(p).streets};
    };
    this.roadClosureHost={events:createRouteObstacleEvents(campaign.id,campaign.seed,storage,resolve,new LivingActiveRouteDependencies()),routes:new ActiveOwnerRoadRoutes(),owners,filters:new WeakMap()};
    return true;
  }
  /** Only a deliberate, current map selection uses this read. No frame-wide
   * enumeration or route evaluation is performed by the inspection action. */
  readResidentRoadClosure(selection:StreetSelection){
    return this.roadClosureHost?.events.read(selection)??{state:"invalid" as const};
  }
  get residentRoadClosureEvidence(){return {checks:this.roadChecks,replans:this.roadReplans,holds:this.roadHolds,changes:this.roadChanges};}
  /** Accept an already-authorized native road mutation only. No scan of all
   * NPCs or static schedules. Reopening a potential alternate for a held
   * local walker is a legitimate reason to replan its current goal once. */
  setResidentRoadClosure(selection:StreetSelection,blocked:boolean,accepted:boolean){
    const host=this.roadClosureHost;if(!host)return {status:"refused" as const,routes:[],examined:0};
    const event=host.events.set(selection,blocked,accepted);if(event.status!=="saved"||!event.edge)return event;
    const place=host.owners.get(selection.owner);if(!place)return event;
    this.roadChanges++;
    this.clearLocalResidentAuthority();
    const affected=host.routes.assess(event.edge,p=>offsetForSource(place,p.x,p.z)),hits=new Set(affected.routes);
    // Remote currently carried routes are deferred until relevant, not
    // reconstructed. Checked unaffected routes need no geometry recheck.
    for(const code of affected.deferred){const s=this.focusedRoutineWalks.get(code);if(s?.road){s.road.pending=true;s.road.retryAfterTick=undefined;}}
    const ownerState=host.events.ownerState(place.code);
    for(const code of affected.checked){const s=this.focusedRoutineWalks.get(code);if(!s?.road)continue;
      if(hits.has(code)||s.road.held){s.road.pending=true;s.road.retryAfterTick=undefined;s.road.knownCrossing=blocked&&hits.has(code);}
      else {
        const prior=s.road.ownerState;this.updateRoadFilter(s,ownerState);s.road.pending=false;
        if(prior!==ownerState&&(prior?.edges.length||ownerState.edges.length))
          this.recordRoadHistory(s,s.walk.read(),"filter","unchanged");
      }
    }
    const changed=affected.checked.filter(code=>this.focusedRoutineWalks.get(code)?.road?.pending);
    for(const code of changed){const s=this.focusedRoutineWalks.get(code)!;const area=this.residentFocusView&&residentFocusFootprint(s.place,this.residentFocusView);this.checkRoadWalk(s,area);}
    return {...event,routes:changed,examined:1,activeExamined:affected.active,segmentsExamined:affected.segments};
  }
  private roadRelevant(state:FocusedRoutineWalk,area?:FocusFootprint){
    if(!area)return false;const at=state.walk.read();
    if(at.position.arrived&&!state.road?.held||state.projected.activity!=="commute"&&!state.road?.held)return false;
    return needsLivingRouteObstacleCheck({active:true,player:area.origin,from:at.position,travelReachM:Math.max(0,at.lengthM-at.position.distanceM)});
  }
  private registerRoadWalk(state:FocusedRoutineWalk,area?:FocusFootprint){
    const host=this.roadClosureHost;if(!host)return;
    state.road??={pending:true,held:false,history:[],historyBytes:0,affected:false};
    host.routes.register(state.place.code,state.foundation.code,()=>{
      const footprint=this.residentFocusView&&residentFocusFootprint(state.place,this.residentFocusView);
      return this.roadRelevant(state,footprint)?state.walk.remainingPath():undefined;
    });
    this.checkRoadWalk(state,area);
  }
  private removeRoadWalk(code:string){this.roadClosureHost?.routes.remove(code);this.focusedRoutineWalks.delete(code);}
  private updateRoadFilter(state:FocusedRoutineWalk,ownerState:OwnerClosures){
    const road=state.road!,host=this.roadClosureHost!;if(road.ownerState===ownerState)return;road.ownerState=ownerState;
    if(host.filters.has(ownerState)){road.filter=host.filters.get(ownerState);return;}
    if(ownerState.state==="invalid")road.filter=()=>false;
    else {const filters=ownerState.edges.map(edge=>nativeStreetClosureAllows(edge,p=>offsetForSource(state.place,p.x,p.z)));
      road.filter=filters.length?(a,b)=>filters.every(allow=>allow(a,b)):undefined;}
    host.filters.set(ownerState,road.filter);
  }
  private recordRoadHistory(state:FocusedRoutineWalk,current:ReturnType<FocusedRoutineWalk["walk"]["read"]>,
    operation:ResidentRoadHistoryEvent["operation"],outcome:ResidentRoadHistoryEvent["outcome"],routeStamp?:number){
    const road=state.road!;if(road.ownerState?.state==="invalid"){state.unsupportedHistory=true;return;}
    road.affected ||= operation==="check"&&outcome!=="unchanged"||
      operation==="routine"&&Boolean(road.ownerState?.edges.length)&&outcome!=="unchanged";
    if(road.historyOverflow){if(road.affected)state.unsupportedHistory=true;return;}
    const event:ResidentRoadHistoryEvent={tick:current.tick,from:residentFocusCursorReceipt(current.cursor),
      edges:road.ownerState?.edges.map(e=>e.entity).sort()??[],operation,outcome,pending:road.pending,
      ...(outcome==="replan"?{routeStamp}: {})};
    // An ordinary empty check never needs a record. Changed routes, including
    // open transitions, keep exact event order; no per-frame log.
    if(operation==="check"&&outcome==="unchanged"&&!road.history.length&&!event.edges.length)return;
    const bytes=JSON.stringify(event).length;
    if(road.history.length>=MAX_ROAD_HISTORY_EVENTS||road.historyBytes+bytes>MAX_ROAD_HISTORY_BYTES){road.historyOverflow=true;if(road.affected)state.unsupportedHistory=true;return;}
    road.history.push(event);road.historyBytes+=bytes;
  }
  /** A pending closure is inspected only while a real current route may
   * meet the player's physical 1000 m area. Never infer past travel. */
  private checkRoadWalk(state:FocusedRoutineWalk,area?:FocusFootprint){
    const road=state.road,host=this.roadClosureHost;
    if(!road?.pending||!host||road.retryAfterTick!==undefined&&state.walk.read().tick<=road.retryAfterTick||
      !this.roadRelevant(state,area))return;
    this.roadChecks++;
    this.applyRoadWalkCheck(state,host.events.ownerState(state.place.code),road.knownCrossing===true);
  }
  /** Same native decision used by the live admission and actor-local replay. */
  private applyRoadWalkCheck(state:FocusedRoutineWalk,ownerState:OwnerClosures,knownCrossing=false,replay=false){
    const road=state.road!,current=state.walk.read(),intent=currentResidentFocusIntent(state.place,state.foundation,current.tick),
      goal=`${intent.destination}/${intent.target.eastM}/${intent.target.northM}`;
    this.updateRoadFilter(state,ownerState);
    const path=state.walk.remainingPath(),blocked=knownCrossing||Boolean(road.filter&&!path.slice(1).every((p,i)=>road.filter!(path[i],p)));
    const changingGoal=road.held&&road.goal!==goal;road.knownCrossing=false;road.pending=false;road.retryAfterTick=undefined;
    if(!blocked&&!changingGoal){
      if(road.held){road.held=false;road.goal=undefined;state.blockedGoal=undefined;this.recordRoadHistory(state,current,"check","release");
        state.projected={...state.projected,activity:"commute"};state.projected=this.projectFocusedRoutine(state,current);}
      else if(ownerState.edges.length||road.history.length)this.recordRoadHistory(state,current,"check","unchanged");
      return;
    }
    const alternate=routinePath(state.place,current.position,intent.target,undefined,fieldEntry(state.place,state.foundation,intent.destination),road.filter),
      lengthM=alternate?pathLength(alternate):0;
    const nextLeg=alternate&&lengthM>1e-6?{residentCode:state.foundation.code,startTick:current.tick,destination:intent.destination,path:alternate,lengthM,distanceM:0,durationFantasySeconds:Math.max(60,lengthM/GOOD_ROAD_WALK_SPEED_MPS),indoorsOnArrival:intent.indoors}:undefined;
    if(nextLeg&&state.walk.replaceLeg(nextLeg)){road.held=false;road.goal=undefined;state.blockedGoal=undefined;if(!replay)this.roadReplans++;
      this.recordRoadHistory(state,current,"check","replan",residentFocusRouteStamp(nextLeg));
      state.projected={...state.projected,activity:"commute"};state.projected=this.projectFocusedRoutine(state,state.walk.read());return;}
    if(!road.held&&!replay)this.roadHolds++;road.held=true;road.goal=goal;
    // Same-tick admission cannot legally replace a leg; hold one tick and
    // retry without moving, but do not continuously retry impossible routes.
    road.pending=Boolean(nextLeg&&current.tick===current.legStartTick);
    if(road.pending)road.retryAfterTick=current.tick;
    this.recordRoadHistory(state,current,"check","hold");
    state.projected=this.projectFocusedRoutine(state,current);
  }
  private readonly residentFocusAdmissionLeadM = 2 * TIME_SCALE * GOOD_ROAD_WALK_SPEED_MPS;
  private focusNoDepartureSkips=0;
  private focusOutOfReachSkips=0;
  private focusPhysicalInspections=0;
  private focusSettledReuseSkips=0;
  // Exact negative result of a legal route inspection. The immutable SEED
  // surface and scheduleAt introduce trips only on anchor changes. Keep the
  // proof only to the next routine boundary and under unchanged advice; never
  // cache a blocked or ungrounded candidate as settled.
  private readonly focusSettled = new Map<string,{since:number;until:number;advice:string}>();
  /** Diagnostic counters only: admission evidence does not affect the routine. */
  get residentFocusAdmissionEvidence(){return {noDepartureSkips:this.focusNoDepartureSkips,outOfReachSkips:this.focusOutOfReachSkips,physicalInspections:this.focusPhysicalInspections,settledReuseSkips:this.focusSettledReuseSkips};}
  get residentFocusWalkCount() { return this.focusedRoutineWalks.size; }
  carriesResidentFocusWalk(code: string) { return this.focusedRoutineWalks.has(code); }
  /** Read only existing local positive state. No schedule, route or terrain
   * recomputation, no checkpoint synthesis, no global population traversal.
   * Existing valid sparse absence is the ordinary SEED state. Only actual
   * tracked/recorded exceptions are exported; no invented observation history. */
  residentSparseMovementEvidence(owners:ReadonlySet<string>,limit:number){
    if(!Number.isSafeInteger(limit)||limit<0||this.focusedRoutineWalks.size>limit||this.restoringSiteVisits)return null;
    const movement:import("./resident-main-provenance.ts").MainMovementEvidence[]=[];
    for(const [code,state] of this.focusedRoutineWalks){
      if(!owners.has(state.place.code))continue;
      const road=state.road,projected=state.projected;
      if(state.unsupportedHistory||road?.historyOverflow)return null;
      movement.push({code,movement:road?.held?"held":state.blockedGoal?"blocked":"carried",
        closure:road?.held?"held":road?.pending?"pending":road?.affected?"affected":"none",
        stamp:JSON.stringify([state.admission.tick,state.admission.routeStamp,state.replans.length,
          state.nextBoundaryTick,projected.x,projected.z,projected.activity,projected.route,
          state.blockedGoal??null,road?.history.length??0,road?.pending??false,road?.held??false])});
    }
    // focusSettled is merely a discarded analytic negative cache, NOT an
    // observed/carried actor event. Its eviction neither creates nor erases
    // a sparse actual exception.
    // Journal is bounded to 16 accepted trips by its existing authority.
    const journeys=(this.siteVisitJournal?.savedVisits()??[]).filter(row=>owners.has(row.residentCode.slice(0,row.residentCode.lastIndexOf("/RESIDENT/"))))
      .map(({residentCode,decidedTick,homeReturnTick})=>({code:residentCode,decidedTick,...(homeReturnTick===undefined?{}:{homeReturnTick})}));
    return {movement,journeys,roadRevision:this.roadChanges};
  }
  /** Same existing local bucket and country predicate as focusedResidents.
   * Refuse very broad/invalid diagnostic requests instead of scanning a world.
   * expectedCountry comes from the actual job's selected Place. */
  residentProvenanceOwners(x:number,z:number,radius:number,expectedCountry:string){
    if(![x,z,radius].every(Number.isFinite)||radius<0||this.activeCountry!==expectedCountry||
      Math.ceil((radius+MAX_RESIDENT_ROAM_SOURCE/Math.max(.05,Math.cos(sourceToLonLat(x,z).lat)))/PLACE_BUCKET_SOURCE)>16)return null;
    const owners=nearbyPlaces(x,z,radius).filter(place=>countries.find(entry=>entry.continent===place.continent&&entry.id===place.country)?.code===expectedCountry).map(place=>place.code);
    return owners.length<=64?owners:null;
  }

  // One accepted local worker scope, not a global authority cache. Explicit
  // historical inspection/restore still uses residentAt unchanged.
  private localResidentAuthority?:ResidentLocalPolicy;
  // Only the single bounded opened-home candidate, never a per-NPC world cache.
  // Exact tick and accepted scope object; actual carry/advice rechecked first.
  private lastHomeSleepFact?:{code:string;tick:number;policy:ResidentLocalPolicy;receipt:HomeIndoorCurrentOccupancyReceipt|undefined};
  private localResidentClosureOwners=new Map<string,OwnerClosures|undefined>();
  setLocalResidentAuthority(value:ResidentLocalPolicy){
    if(this.localResidentAuthority?.key!==value.key||this.localResidentAuthority.tick!==value.tick)this.localResidentClosureOwners.clear();
    this.localResidentAuthority=value;
  }
  clearLocalResidentAuthority(key?:string){
    if(key!==undefined&&this.localResidentAuthority?.key!==key)return;
    this.localResidentAuthority=undefined;this.localResidentClosureOwners.clear();
  }
  retargetLocalResidentAuthority(key:string,player:{x:number;z:number}){
    const local=this.localResidentAuthority;
    if(!local)return;
    if(local.key!==key){this.clearLocalResidentAuthority();return;}
    this.localResidentAuthority={...local,player};
  }
  private localResidentPolicy(place:Place,code:string,tick:number){
    const local=this.localResidentAuthority;
    if(!local||Math.abs(local.tick-tick)>RESIDENT_SNAPSHOT_MAX_LAG_TICKS||eveningAdviceFor(code))return undefined;
    return local.classify(place.code,code).kind==="known-untouched"?local:undefined;
  }
  private localResidentClosure(place:Place){
    if(this.roadClosureHost)return {owner:place.code,state:this.roadClosureHost.events.ownerState(place.code)};
    if(!this.localResidentClosureOwners.has(place.code)){
      const ids=this.localResidentAuthority?.closureIds(place.code);
      this.localResidentClosureOwners.set(place.code,ids===undefined?undefined:historicalOwnerClosures(WORLD_SEED,place.code,ids,
        owner=>owner===place.code?{owner,streets:settlementExteriorFor(place).streets}:undefined));
    }
    const state=this.localResidentClosureOwners.get(place.code);
    return state?{owner:place.code,state}:undefined;
  }
  private selectedResidentCode = "";
  private siteVisitJournal?: ResidentSiteVisitJournal;
  /** Validating a saved ledger must never publish partially restored actors. */
  private replaySiteVisitJournal?: ResidentSiteVisitJournal;
  private restoringSiteVisits = false;
  private inspector?: HTMLElement;

  constructor() {
    if (typeof document !== "undefined") this.installInspector();
  }

  private installInspector() {
    if (document.getElementById("resident-inspector")) {
      this.inspector = document.getElementById("resident-inspector") ?? undefined;
      return;
    }
    const panel = document.getElementById("travel-panel");
    if (!panel) return;
    const section = document.createElement("section");
    section.id = "resident-inspector";
    section.className = "route-block resident-inspector";
    section.setAttribute("aria-label", "Nearby resident inspector");
    section.innerHTML = `
      <div class="eyebrow">NEARBY RESIDENTS</div>
      <label for="resident-select">Inhabitant</label>
      <select id="resident-select" aria-label="Nearby inhabitant"></select>
      <div class="resident-identity">
        <div id="resident-avatar" aria-hidden="true"><i></i></div>
        <div><h3 id="resident-name">Zoom closer to inspect inhabitants</h3><span id="resident-short-id" class="resident-short-id"></span></div>
      </div>
      <dl id="resident-details">
        <dt>Role</dt><dd id="resident-role">—</dd>
        <dt>Current task</dt><dd id="resident-task">—</dd>
        <dt>Mood</dt><dd id="resident-mood">—</dd>
        <dt>Traits</dt><dd id="resident-traits">—</dd>
        <dt>House</dt><dd id="resident-home">—</dd>
        <dt>Workplace / post</dt><dd id="resident-workplace">—</dd>
        <dt>Current route</dt><dd id="resident-route">—</dd>
        <dt>Guard assignment</dt><dd id="resident-guard">—</dd>
        <dt>Actual gate staffing</dt><dd id="resident-gate-staffing" aria-live="polite">—</dd>
        <dt>Character</dt><dd id="resident-appearance">—</dd>
      </dl>
      <button id="resident-home-inspect" type="button" disabled>Inspect assigned house</button>
      <p class="hint" id="resident-house-details" aria-live="polite"></p>
      <details class="resident-technical">
        <summary>Exact resident, site and route identifiers</summary>
        <dl>
          <dt>Resident</dt><dd><code id="resident-code"></code></dd>
          <dt>Home and entrance</dt><dd><code id="resident-home-code"></code></dd>
          <dt>Workplace</dt><dd><code id="resident-work-code"></code></dd>
          <dt>Route</dt><dd><code id="resident-route-code"></code></dd>
          <dt>Guard</dt><dd><code id="resident-guard-code"></code></dd>
          <dt>House ownership</dt><dd><code id="resident-house-code"></code></dd>
        </dl>
        <p class="hint" id="resident-performance" aria-live="polite"></p>
      </details>`;
    // The travel panel is now segmented; the resident inspector belongs to the
    // Living World segment, above its "nearest resident" action.
    const worldPane = document.getElementById("travel-pane-world");
    const nearestAction = document.getElementById("inspect-nearest");
    if (worldPane && nearestAction && nearestAction.parentElement === worldPane)
      worldPane.insertBefore(section, nearestAction);
    else if (worldPane) worldPane.append(section);
    else panel.append(section);
    this.inspector = section;
    const select = document.getElementById("resident-select") as HTMLSelectElement | null;
    select?.addEventListener("change", () => {
      this.selectedResidentCode = select.value;
      const resident = this.residentByCode(select.value);
      if (resident) this.renderInspectorResident(resident);
    });
    document.getElementById("resident-home-inspect")?.addEventListener("click", () => {
      const resident = this.residentByCode(this.selectedResidentCode),
        output = document.getElementById("resident-house-details");
      if (!resident || !output) return;
      document.getElementById("travel-panel")?.classList.add("house-focused");
      const place = places.find((entry) => entry.id === resident.settlement),
        home = place ? resolvedSettlementHomeDoorFor(place, resident.index) : undefined,
        door = home ? sourceToLonLat(home.x, home.z) : undefined;

      const houseCode = document.getElementById("resident-house-code");
      if (houseCode) houseCode.textContent = `Home: ${resident.homeBuilding} · entrance: ${resident.homeEntrance} · owner: ${resident.homeOwner} · settlement: ${resident.settlement}`;
      if (door) {
        const world = (
          window as typeof window & {
            advisorWorld?: {
              navigation?: { setFocus?: (lon: number, lat: number) => void };
            };
          }
        ).advisorWorld;
        if (world?.navigation?.setFocus) {
          world.navigation.setFocus(door.lon, door.lat);
          output.textContent = `Assigned home · capacity ${RESIDENTIAL_CAPACITY}. Map focused on legally resolved house doorway. Full identity below.`;
        } else output.textContent = `Assigned home · capacity ${RESIDENTIAL_CAPACITY}. Map focus unavailable. Full identity below.`;
      } else output.textContent = "Assigned home has no legally resolved visible doorway; map focus unchanged. Full identity below.";
    });
  }

  private renderInspectorResident(resident: Resident, outsideView = false) {
    const text = (id: string, value: string) => {
      const node = document.getElementById(id);
      if (node && node.textContent !== value) node.textContent = value;
    };
    text("resident-name", resident.name);
    text("resident-short-id", residentShortLabel(resident, outsideView));
    text("resident-code", resident.code);
    text("resident-home-code", `${resident.homeBuilding} · ${resident.homeEntrance}`);
    text("resident-work-code", resident.workplace);
    text("resident-route-code", resident.route);
    text("resident-guard-code", resident.gatePost ?? "No guard assignment");
    text("resident-role", resident.role.replaceAll("-", " "));
    text("resident-task", resident.task);
    text("resident-mood", `${resident.mood.label} (${resident.mood.value >= 0 ? "+" : ""}${resident.mood.value.toFixed(2)})`);
    const a = resident.traits.abilities;
    text("resident-traits", `${resident.traits.temperament} · STR ${a.strength} DEX ${a.dexterity} CON ${a.constitution} KNO ${a.knowledge} WIS ${a.wisdom} CHA ${a.charisma}`);
    text("resident-home", `${familyName(resident.code, places.find((place) => place.id === resident.settlement)?.continent ?? 0)} home · assigned entrance`);
    text("resident-workplace", readableResidentSite(resident.workplace));
    text("resident-route", readableResidentRoute(resident.route));
    text("resident-guard", resident.gatePost
      ? `${readableResidentSite(resident.gatePost)} · ${resident.guardShift === 0 ? "day" : "night"} watch`
      : "Not assigned to the watch");
    const guardPlace = resident.gatePost ? places.find(place => place.id === resident.settlement) : undefined,
      assignedGate = resident.gatePost ? /\/GATE\/(\d+)\/POST\//.exec(resident.gatePost) : null,
      assignedIndex = assignedGate ? Number(assignedGate[1]) : -1,
      currentCoverage = guardPlace && assignedIndex >= 0 ? guardCoverageAt(guardPlace, this.tick)[assignedIndex] : undefined;
    const watchPresence = guardPlace && currentCoverage
      ? residentGuardPresence(resident, this.tick, guardPlace, currentCoverage.residentCodes) : undefined;
    text("resident-gate-staffing", currentCoverage
      ? `Gate ${assignedIndex + 1}: ${currentCoverage.onDuty}/${currentCoverage.required} physically present${currentCoverage.missing
        ? ` · ${currentCoverage.missing} uncovered post${currentCoverage.missing === 1 ? "" : "s"} (legal housing/route unresolved)`
        : " · fully staffed"} · Selected resident: ${watchPresence === "at-post" ? "at assigned post" :
          watchPresence === "off-duty" ? "off duty" : "scheduled, not physically at post"}`
      : "No gate post assigned");
    text(
      "resident-appearance",
      `${resident.character.replaceAll("_", " ")} · ${resident.ageGroup}, ${Math.floor(resident.birthDay / 365)} years`, 
    );
    const avatar = document.getElementById("resident-avatar");
    if (avatar) {
      if (avatar.dataset.silhouette !== String(resident.appearance.silhouette)) avatar.dataset.silhouette = String(resident.appearance.silhouette);
      if (avatar.dataset.hair !== String(resident.appearance.hair)) avatar.dataset.hair = String(resident.appearance.hair);
      if (avatar.dataset.clothing !== String(resident.appearance.clothing)) avatar.dataset.clothing = String(resident.appearance.clothing);
      if (avatar.dataset.character !== resident.character) {
        avatar.dataset.character = resident.character;
        void import("./npc-portrait.ts").then(({ mountNpcPortrait }) => {
            if (avatar.dataset.character === resident.character) mountNpcPortrait(avatar, resident.character, resident.name, "resident");
          });
      }
    }
    const button = document.getElementById("resident-home-inspect") as HTMLButtonElement | null;
    if (button) button.disabled = false;
  }

  private indexFor(place: Place, shard?: { index: number; count: number },
    onCandidate?: (index: number, bounds: ResidentBucketBounds) => boolean) {
    const key = shard ? `${place.code}|SHARD/${shard.index}/${shard.count}` : place.code;
    let index = this.residentIndexes.get(key);
    if (!index) {
      const started = performance.now();
      index = residentIndexFor(place, shard, onCandidate);
      this.lastResidentIndexBuildMs += performance.now() - started;
      this.residentIndexes.set(key, index);
      // At most eight active shards per device, plus one unsharded inspector.
      // Eviction changes only disposable derived indexes, never SEED identity.
      while (this.residentIndexes.size > 16)
        this.residentIndexes.delete(this.residentIndexes.keys().next().value!);
      this.residentIndexBuilds++;
    }
    return index;
  }

  private residentCandidates(place: Place, x: number, z: number, radius: number, shard?: { index: number; count: number },
    onCandidate?: (index: number) => boolean) {
    const relativeX = wrapSourceX(x - place.x),
      relativeZ = z - place.z,
      bx0 = Math.floor((relativeX - radius) / RESIDENT_BUCKET_SOURCE),
      bx1 = Math.floor((relativeX + radius) / RESIDENT_BUCKET_SOURCE),
      bz0 = Math.floor((relativeZ - radius) / RESIDENT_BUCKET_SOURCE),
      bz1 = Math.floor((relativeZ + radius) / RESIDENT_BUCKET_SOURCE),
      search: ResidentBucketBounds = { bx0, bx1, bz0, bz1 },
      index = this.indexFor(place, shard, onCandidate
        ? (resident, bounds) => residentBucketBoundsOverlap(bounds, search) && onCandidate(resident)
        : undefined),
      found: number[] = [];
    for (let resident = 0; resident < index.bounds.length; resident++) {
      const bounds = index.bounds[resident];
      if (bounds && residentBucketBoundsOverlap(bounds, search)) found.push(resident);
    }
    const rank = residentOrderFor(place);
    return found.sort((a, b) => rank(a) - rank(b));
  }

  private updateInspector(visible: Resident[], query: QueryStats) {
    if (typeof document === "undefined") return;
    if (!this.inspector) this.installInspector();
    const select = document.getElementById("resident-select") as HTMLSelectElement | null;
    if (!select) return;
    const selection = residentInspectorSelection(visible, this.selectedResidentCode,
      code => this.residentByCode(code)), retained = selection.selectedCode;
    // Stable-frame proximity queries must not recreate the focused select's
    // options or repeatedly announce unchanged resident labels to assistive tech.
    const desiredOptions = [
      ...(selection.unavailable ? [{ value: retained, label: `Selected resident unavailable · ${retained}` }] : []),
      ...selection.records.map((resident) => ({
        value: resident.code,
        label: `${resident.name} · ${resident.role.replaceAll("-", " ")}${selection.outsideView && resident.code === retained ? " · off-screen" : ""}`,
      })),
    ];
    if (select.options.length !== desiredOptions.length || desiredOptions.some((option, i) =>
      select.options[i].value !== option.value || select.options[i].textContent !== option.label))
      select.replaceChildren(...desiredOptions.map(({ value, label }) => {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = label;
        return option;
      }));
    this.selectedResidentCode = retained;
    if (select.value !== retained) select.value = retained;
    const resident = selection.records.find(entry => entry.code === retained);
    if (resident) {
      this.renderInspectorResident(resident, selection.outsideView);
    } else {
      const name = document.getElementById("resident-name");
      if (name) name.textContent = retained
        ? "Selected resident unavailable — SEED identity retained"
        : "Zoom closer to inspect inhabitants";
      const button = document.getElementById("resident-home-inspect") as HTMLButtonElement | null;
      if (button) button.disabled = true;
    }
    const performance = document.getElementById("resident-performance");
    if (performance)
      setText(performance, `${query.candidateResidents.toLocaleString()} spatial candidates · ${query.evaluatedResidents.toLocaleString()} evaluated · ${query.returnedResidents.toLocaleString()} visible from ${countryLogicalPopulation(this.activeCountry).toLocaleString()} logical residents · ${this.residentIndexes.size} active spatial indexes`);
  }

  setFocus(place: Place | undefined) {
    if (!place) return;
    const next = countries.find(
      (country) =>
        country.continent === place.continent && country.id === place.country,
    )!.code;
    if (this.activeCountry && this.activeCountry !== next) {
      this.reconstructionCount++;
      this.residentIndexes.clear();this.clearLocalResidentAuthority();
    }
    this.activeCountry = next;
  }
  setInterest(code: string) {
    this.interested.clear();
    this.interested.add(code);
  }
  advance(tick: number) {
    if (tick < this.tick) throw new RangeError("Simulation time must move forward");
    this.tick = tick;
    this.residentEvaluationsSinceAdvance = 0;
    for (const country of countries) {
      const live = country.code === this.activeCountry,
        interested = this.interested.has(country.code),
        interval = live ? 1 : interested ? 30 : 300,
        previous = this.summaries.get(country.code),
        tier = live ? "live" : interested ? "interested" : "coarse";
      if (!previous || live || previous.tier !== tier || tick - previous.lastTick >= interval) {
        const state = summaryAt(country.code, tick);
        state.tier = tier;
        this.summaries.set(country.code, state);
      }
    }
  }

  focusedResidents(
    x: number,
    z: number,
    radius: number,
    limit = DEFAULT_VISIBLE_LIMIT,
    shard?: { index: number; count: number },
    prioritizeActors = false,
    phases?: ResidentEvaluationPhases,
    onFirstValidated?: (resident: Resident) => void,
    onOutdoorBatch?: (residents: readonly Resident[]) => void,
    /** Evaluations this actor scan may spend. Defaults to the shared budget; a
     * caller that already has a settled answer for the view may grant the full
     * budget, while a first look passes a smaller one so the player sees people
     * sooner and the view fills in afterwards. */
    actorScan: ResidentActorBudget = RESIDENT_ACTOR_SCAN_BUDGET,
    authority?:Readonly<{classify:(owner:string,code:string)=>ResidentProvenance;closureIds:(owner:string)=>readonly string[]|undefined}>,
  ) {
    const actorBudget = typeof actorScan === "number" ? actorScan : actorScan.evaluations,
      viewport = typeof actorScan === "number" ? undefined : actorScan.viewport;
    this.lastResidentIndexBuildMs = 0;
    if (!(radius >= 0) || !(limit >= 0)) return [] as Resident[];
    // A zero actor budget must be a zero-work, zero-actor query (never one
    // accidental resident from the first candidate bucket).
    if (limit === 0) {
      const empty: QueryStats = { settlements: 0, candidateResidents: 0, evaluatedResidents: 0, returnedResidents: 0 };
      this.lastQuery = empty;
      this.updateInspector([], empty);
      return [] as Resident[];
    }
    const settlements = nearbyPlaces(x, z, radius).filter((place) => {
      const country = countries.find(
        (entry) =>
          entry.continent === place.continent && entry.id === place.country,
      );
      return country?.code === this.activeCountry;
    });
    const query: QueryStats = {
      settlements: settlements.length,
      candidateResidents: 0,
      evaluatedResidents: 0,
      returnedResidents: 0,
    };
    // Actual source-local policy; one decoded owner closure per job only
    // when a CURRENT eligible walk requires it. No new worker or roster.
    const closureOwners=new Map<string,OwnerClosures|undefined>();
    const resolveClosure=(place:Place)=>{
      if(!closureOwners.has(place.code)){
        const ids=authority?.closureIds(place.code);
        const state=ids===undefined?undefined:historicalOwnerClosures(WORLD_SEED,place.code,ids,owner=>
          owner===place.code?{owner,streets:settlementExteriorFor(place).streets}:undefined);
        closureOwners.set(place.code,state);
      }
      const state=closureOwners.get(place.code);return state?{owner:place.code,state}:undefined;
    };
    const evaluate=(place:Place,index:number)=>{
      if(authority){
        const code=`${place.code}/RESIDENT/${index}`,provenance=authority.classify(place.code,code),priorCurrent=phases?.currentRouteChecks??0;
        // The packet carries positive verified movement authority from main;
        // the worker must not recreate even a fallback pose for this actor.
        // Main's actual local carried overlay is independent of batch membership.
        if(workerDefersToCarriedResident(provenance)){
          if(phases){
            phases.protectedEvaluations=(phases.protectedEvaluations??0)+1;
            phases.protectedMainMovement=(phases.protectedMainMovement??0)+1;
            const samples=phases.protectedMainMovementSamples??=[];
            if(samples.length<16&&!samples.includes(code))samples.push(code);
          }
          return undefined;
        }
        const evaluated=evaluateVerifiedUntouchedResident(place,index,this.tick,provenance,viewport?{x:viewport.x,z:viewport.z}:{x,z},phases,()=>resolveClosure(place));
        if(evaluated.kind==="resolved"){
          if(phases&&(phases.currentRouteChecks??0)===priorCurrent)phases.directStationary=(phases.directStationary??0)+1;
          return evaluated.resident;
        }
        if(evaluated.kind==="deferred"){if(phases)phases.deferredWalks=(phases.deferredWalks??0)+1;return undefined;}
        if(evaluated.kind==="unavailable")return undefined;
        if(phases){if(provenance.kind==="protected")phases.protectedEvaluations=(phases.protectedEvaluations??0)+1;
          else phases.legacyEvaluations=(phases.legacyEvaluations??0)+1;}
        // Actual carried/accepted state remains projected by main. Preserve
        // recorded advice during worker baseline, not the worker's absent store.
        if(provenance.kind==="protected"&&provenance.record.advice){
          const foundation=residentFoundationAt(place,index),prepared=residentRoutineContext(place,foundation,this.tick,{destination:provenance.record.advice});
          return residentAt(place,index,this.tick,phases,undefined,false,prepared);
        }
      }
      return this.residentViewAt(place,index,this.tick,phases);
    };
    const visible: Resident[] = [], indoorOrUnresolved: Resident[] = [];
    const fullOutdoorView = prioritizeActors && !!onOutdoorBatch;
    const seenOutdoor = new Set<string>();
    const earlyGuards = new Map<string, Resident|undefined>();
    const pendingOutdoor: Resident[] = [];
    const publishOutdoor = (resident: Resident) => {
      if (!onOutdoorBatch) return;
      pendingOutdoor.push(resident);
      // First street actor appears immediately; all remaining real outdoor
      // residents arrive in existing query-sized batches as the worker scans.
      if (visible.length === 1 || pendingOutdoor.length >= limit)
        onOutdoorBatch(pendingOutdoor.splice(0));
    };
    let exhausted = false, firstValidated = false, bounded = false;
    // Before the expensive first complete spatial index, evaluate only the real
    // duty guards whose fixed SEED posts lie in this camera's query. A night
    // watch need not wait for unrelated indoor homes and work commutes. The
    // result still uses residentAt: no invented standing, legal route or ground.
    if (fullOutdoorView) for (const place of settlements) {
      const hour = daySecond(this.tick, place) / HOUR;
      const onDutyShift = hour >= 6 && hour < 18 ? 0 : 1;
      let index = SERVICE_ROLES.length;
      for (let gateIndex = 0; gateIndex < gateCountFor(place); gateIndex++)
        for (let slot = 0; slot < guardsPerGateFor(place, gateIndex); slot++, index += 2) {
          const residentIndex = index + onDutyShift;
          const foundation = residentFoundationAt(place, residentIndex);
          const post = canonicalOffset(place, foundation.workOffset.eastM, foundation.workOffset.northM);
          const source = lonLatToSource(post.lon, post.lat);
          if (sourceDistance(source.x, source.z, x, z) > radius + 3 / CANONICAL_METRES_PER_SOURCE_UNIT) continue;
          const resident = evaluate(place,residentIndex);
          earlyGuards.set(`${place.code}/${residentIndex}`, resident);
          query.evaluatedResidents++;
          if (!resident || sourceDistance(resident.x, resident.z, x, z) > radius ||
              !resident.grounded || resident.indoors || resident.activity !== "guard" ||
              seenOutdoor.has(resident.code)) continue;
          seenOutdoor.add(resident.code);
          visible.push(resident);
          publishOutdoor(resident);
        }
    }
    // Do not eagerly build every nearby settlement's entire resident index.
    // The first bounded view can fill its canonical quota in one settlement;
    // later settlements then contribute no residents and need no cold index.
    // Preserve the exact original place/candidate ordering and legal checks.
    for (const place of settlements) {
      const candidateStarted = phases ? performance.now() : 0;
      const key = shard ? `${place.code}|SHARD/${shard.index}/${shard.count}` : place.code;
      const priorityEvaluated = new Set<number>();
      if (fullOutdoorView && viewport && residentActorScanContinues(query.evaluatedResidents, actorBudget)) {
        // Spend the SAME actor budget on near scheduled slots first. The
        // existing SEED spatial scan fills remaining slots for commuters,
        // offscreen prefetch or people whose actual route differs from intent.
        for (const index of viewportStandingCandidates(place, this.tick, viewport)) {
          if (!residentActorScanContinues(query.evaluatedResidents, actorBudget)) break;
          if (shard && index % shard.count !== shard.index) continue;
          if (earlyGuards.has(`${place.code}/${index}`)) continue;
          priorityEvaluated.add(index);
          query.candidateResidents++;
          const resident = evaluate(place,index);
          query.evaluatedResidents++;
          this.residentEvaluationsSinceAdvance++;
          if (!resident || sourceDistance(resident.x, resident.z, x, z) > radius) continue;
          if (!firstValidated && onFirstValidated && residentFirstPreviewVisible(resident, true)) {
            firstValidated = true;
            onFirstValidated(resident);
          }
          if (!resident.grounded || resident.indoors) {
            if (indoorOrUnresolved.length < limit) indoorOrUnresolved.push(resident);
          } else if (!seenOutdoor.has(resident.code)) {
            seenOutdoor.add(resident.code);
            visible.push(resident);
            publishOutdoor(resident);
          }
        }
        if (!residentActorScanContinues(query.evaluatedResidents, actorBudget)) {
          bounded = true;
          exhausted = true;
          break;
        }
      }
      if (prioritizeActors && !this.residentIndexes.has(key)) {
        // The first visible street actors must not wait for an entire 2,400-
        // resident cold index. Visit the SAME rotated SEED ranking in-place,
        // with exact spatial bounds and residentAt route/ground validation.
        // A cold partial scan is disposable: normal indexes stay complete.
        const relativeX = wrapSourceX(x - place.x),
          relativeZ = z - place.z,
          search: ResidentBucketBounds = {
            bx0: Math.floor((relativeX - radius) / RESIDENT_BUCKET_SOURCE),
            bx1: Math.floor((relativeX + radius) / RESIDENT_BUCKET_SOURCE),
            bz0: Math.floor((relativeZ - radius) / RESIDENT_BUCKET_SOURCE),
            bz1: Math.floor((relativeZ + radius) / RESIDENT_BUCKET_SOURCE),
          };
        const started = performance.now();
        const scanned = residentIndexFor(place, shard, undefined, (index, bounds) => {
          if (!residentBucketBoundsOverlap(bounds, search) || priorityEvaluated.has(index)) return false;
          query.candidateResidents++;
          // A progressive scan fills a crowd, so it may exceed the single-actor
          // quota, but never the evaluation budget: an unbounded scan meant
          // evaluating the whole settlement for one view.
          if (!fullOutdoorView && !residentActorSearchContinues(query.evaluatedResidents, visible.length, limit)) {
            exhausted = true;
            return true;
          }
          if (fullOutdoorView && !residentActorScanContinues(query.evaluatedResidents, actorBudget)) {
            bounded = true;
            exhausted = true;
            return true;
          }
          const guardKey=`${place.code}/${index}`,resident=earlyGuards.has(guardKey)?earlyGuards.get(guardKey):evaluate(place,index);
          query.evaluatedResidents++;
          this.residentEvaluationsSinceAdvance++;
          if (resident && sourceDistance(resident.x, resident.z, x, z) <= radius) {
            if (!firstValidated && onFirstValidated && residentFirstPreviewVisible(resident, prioritizeActors)) {
              firstValidated = true;
              onFirstValidated(resident);
            }
            if (!resident.grounded || resident.indoors) {
              if (indoorOrUnresolved.length < limit) indoorOrUnresolved.push(resident);
            } else if (!seenOutdoor.has(resident.code)) {
              seenOutdoor.add(resident.code);
              visible.push(resident);
              publishOutdoor(resident);
            }
          }
          if (!fullOutdoorView && (visible.length >= limit ||
              !residentActorSearchContinues(query.evaluatedResidents, visible.length, limit))) {
            exhausted = true;
            return true;
          }
          if (fullOutdoorView && !residentActorScanContinues(query.evaluatedResidents, actorBudget)) {
            bounded = true;
            exhausted = true;
            return true;
          }
          return false;
        });
        this.lastResidentIndexBuildMs += performance.now() - started;
        if (!exhausted) {
          // A sparse camera can inspect every resident without hitting the
          // actor quota. That scan *is* a complete canonical spatial index:
          // retain it instead of cold-rebuilding the entire roster next tick.
          this.residentIndexes.set(key, scanned);
          while (this.residentIndexes.size > 16)
            this.residentIndexes.delete(this.residentIndexes.keys().next().value!);
          this.residentIndexBuilds++;
        }
        if (phases) phases.candidateLookupMs += performance.now() - candidateStarted;
        if (exhausted) break;
        continue;
      }
      // Cold query: publish the first canonical, fully validated fact in final
      // rank order before completing unrelated immutable spatial bounds.
      // Reuse each early evaluation once the normal full batch resumes.
      const early = new Map<number, Resident|undefined>();
      const candidates = this.residentCandidates(place, x, z, radius, shard,
        onFirstValidated && !firstValidated ? index => {
          const resident = evaluate(place,index);
          early.set(index, resident);
          if (!resident || sourceDistance(resident.x, resident.z, x, z) > radius ||
              !residentFirstPreviewVisible(resident, prioritizeActors)) return false;
          firstValidated = true;
          onFirstValidated(resident);
          return true;
        } : undefined).filter(index => !shard || index % shard.count === shard.index);
      if (phases) phases.candidateLookupMs += performance.now() - candidateStarted;
      query.candidateResidents += priorityEvaluated.size
        ? candidates.filter(index => !priorityEvaluated.has(index)).length : candidates.length;
      for (const index of candidates) {
        if (priorityEvaluated.has(index)) continue;
        // The progressive actor budget applies in both modes and is the tightest
        // bound that can stop a crowded view from evaluating a whole settlement.
        if (prioritizeActors && !residentActorScanContinues(query.evaluatedResidents, actorBudget)) {
          bounded = fullOutdoorView;
          exhausted = true;
          break;
        }
        if (prioritizeActors && !fullOutdoorView &&
            !residentActorSearchContinues(query.evaluatedResidents, visible.length, limit)) {
          exhausted = true;
          break;
        }
        const guardKey=`${place.code}/${index}`,resident=early.has(index)?early.get(index):earlyGuards.has(guardKey)?earlyGuards.get(guardKey):evaluate(place,index);
        query.evaluatedResidents++;
        this.residentEvaluationsSinceAdvance++;
        if (!resident || sourceDistance(resident.x, resident.z, x, z) > radius) continue;
        // This is a complete SEED/Simulation/ground/route fact, not a guessed
        // candidate. The final deterministic actor/inspector batch is untouched.
        if (!firstValidated && onFirstValidated && residentFirstPreviewVisible(resident, prioritizeActors)) {
          firstValidated = true;
          onFirstValidated(resident);
        }
        if (prioritizeActors && (!resident.grounded || resident.indoors)) {
          if (indoorOrUnresolved.length < limit) indoorOrUnresolved.push(resident);
        } else if (!seenOutdoor.has(resident.code)) {
          seenOutdoor.add(resident.code);
          visible.push(resident);
          if (prioritizeActors) publishOutdoor(resident);
        }
        if (!fullOutdoorView && visible.length >= limit) break;
      }
      if (exhausted || (!fullOutdoorView && visible.length >= limit) ||
          (prioritizeActors && !fullOutdoorView &&
            !residentActorSearchContinues(query.evaluatedResidents, visible.length, limit))) break;
    }
    // Keep indoor residents inspectable, but never let eight indoor-only facts
    // hide a real legal street actor from the first close-up canvas selection.
    if (pendingOutdoor.length) onOutdoorBatch?.(pendingOutdoor.splice(0));
    if (prioritizeActors && visible.length < limit)
      visible.push(...indoorOrUnresolved.slice(0, Math.max(0, limit - visible.length)));
    query.returnedResidents = visible.length;
    if (bounded) query.bounded = true;
    this.lastQuery = query;
    this.updateInspector(visible, query);
    return visible;
  }

  /** Worker results feed the same inspector without reconstructing a population on the UI thread. */
  acceptResidentQuery(residents: Resident[], query: QueryStats) {
    this.lastQuery = query;
    this.updateInspector(residents, query);
  }

  /**
   * Seeded identity only (name, role, home, traits): no schedule, route or legality work, so it is
   * cheap enough for UI clicks. Use residentByCode for where the resident is now.
   */
  residentIdentityByCode(code: string) {
    const match = /^(.*)\/RESIDENT\/(\d+)$/.exec(code);
    if (!match) return undefined;
    const place = places.find((entry) => entry.code === match[1]), index = Number(match[2]);
    if (!place || !Number.isInteger(index) || index < 0 || index >= populationOf(place)) return undefined;
    return residentFoundationAt(place, index);
  }

  /** The selected resident's canonical home may be inspected as a camera view.
   * This does not open a persistent door, place anyone indoors, move a
   * character, or grant a guest permission. Missing ownership fails closed. */
  residenceCameraAccess(actor:string|undefined, target:Readonly<{
    interiorId:string;ownerId?:string;entranceX:number;entranceZ:number;
    farmsteadInteriorPilot?:true;watchhouseInteriorPilot?:true;forgeInteriorPilot?:true;butcherInteriorPilot?:true;centreX?:number;centreZ?:number;sinYaw?:number;cosYaw?:number;halfWidthM?:number;halfDepthM?:number;entranceAcrossM?:number;
  }>) {
    if(!actor||actor!==target.ownerId)return {ok:false,reason:"not-owner"} as const;
    if(target.butcherInteriorPilot){
      const identity=this.residentIdentityByCode(actor),place=identity&&places.find(p=>p.id===identity.settlement);
      if(!identity||identity.role!=="butcher"||!place||identity.workplace!==place.code+"/SERVICE/BUTCHER")
        return {ok:false,reason:"unknown-owner"} as const;
      if(target.interiorId!==WORLD_SEED+"/"+GENERATOR_VERSION+"/F/"+place.id+"/"+place.code+"/PLOT/BUTCHER"||
        ![target.centreX,target.centreZ,target.entranceX,target.entranceZ].every(Number.isFinite))return {ok:false,reason:"wrong-home"} as const;
      const f=featuresFor(tileForPosition(target.centreX!,target.centreZ!,15)).find(f=>f.code===target.interiorId),native=f&&residenceInteriorSource(f,8);
      if(!native?.butcherInteriorPilot||native.ownerId!==actor||native.entranceX!==target.entranceX||native.entranceZ!==target.entranceZ||
        native.centreX!==target.centreX||native.centreZ!==target.centreZ||native.sinYaw!==target.sinYaw||native.cosYaw!==target.cosYaw||
        native.halfWidthM!==target.halfWidthM||native.halfDepthM!==target.halfDepthM||native.entranceAcrossM!==target.entranceAcrossM)return {ok:false,reason:"wrong-portal"} as const;
      return {ok:true,scope:"camera-only",actor,home:place.code+"/PLOT/BUTCHER",portal:place.code+"/PLOT/BUTCHER/ENTRANCE",service:"butcher"} as const;
    }
    if(target.forgeInteriorPilot){
      const identity=this.residentIdentityByCode(actor),place=identity&&places.find(p=>p.id===identity.settlement);
      if(!identity||identity.role!=="blacksmith"||!place||identity.workplace!==place.code+"/SERVICE/BLACKSMITH")
        return {ok:false,reason:"unknown-owner"} as const;
      if(target.interiorId!==WORLD_SEED+"/"+GENERATOR_VERSION+"/F/"+place.id+"/"+place.code+"/PLOT/BLACKSMITH"||
        ![target.centreX,target.centreZ,target.entranceX,target.entranceZ].every(Number.isFinite))return {ok:false,reason:"wrong-home"} as const;
      const f=featuresFor(tileForPosition(target.centreX!,target.centreZ!,15)).find(f=>f.code===target.interiorId),native=f&&residenceInteriorSource(f,8);
      if(!native?.forgeInteriorPilot||native.ownerId!==actor||native.entranceX!==target.entranceX||native.entranceZ!==target.entranceZ||
        native.centreX!==target.centreX||native.centreZ!==target.centreZ||native.sinYaw!==target.sinYaw||native.cosYaw!==target.cosYaw||
        native.halfWidthM!==target.halfWidthM||native.halfDepthM!==target.halfDepthM||native.entranceAcrossM!==target.entranceAcrossM)return {ok:false,reason:"wrong-portal"} as const;
      return {ok:true,scope:"camera-only",actor,home:place.code+"/PLOT/BLACKSMITH",portal:place.code+"/PLOT/BLACKSMITH/ENTRANCE",service:"blacksmith"} as const;
    }
    if(target.watchhouseInteriorPilot){
      const identity=this.residentIdentityByCode(actor),place=identity&&places.find(p=>p.id===identity.settlement);
      if(!identity||identity.role!=="guard-officer"||!place||identity.workplace!==place.code+"/SERVICE/GUARD_OFFICE")
        return {ok:false,reason:"unknown-owner"} as const;
      if(target.interiorId!==WORLD_SEED+"/"+GENERATOR_VERSION+"/F/"+place.id+"/"+place.code+"/PLOT/GUARD-OFFICE"||
        ![target.centreX,target.centreZ,target.entranceX,target.entranceZ].every(Number.isFinite))return {ok:false,reason:"wrong-home"} as const;
      const f=featuresFor(tileForPosition(target.centreX!,target.centreZ!,15)).find(f=>f.code===target.interiorId),native=f&&residenceInteriorSource(f,8);
      if(!native?.watchhouseInteriorPilot||native.ownerId!==actor||native.entranceX!==target.entranceX||native.entranceZ!==target.entranceZ||
        native.centreX!==target.centreX||native.centreZ!==target.centreZ)return {ok:false,reason:"wrong-portal"} as const;
      return {ok:true,scope:"camera-only",actor,home:place.code+"/PLOT/GUARD-OFFICE",portal:place.code+"/PLOT/GUARD-OFFICE/ENTRANCE",service:"guard-office"} as const;
    }
    if(target.farmsteadInteriorPilot){
      const identity=this.residentIdentityByCode(actor),place=identity&&places.find(p=>p.id===identity.settlement);
      if(!identity||identity.role!=="farmer"||!place||identity.workplace!==place.code+"/SERVICE/FARMSTEAD")
        return {ok:false,reason:"unknown-owner"} as const;
      if(target.interiorId!==WORLD_SEED+"/"+GENERATOR_VERSION+"/F/"+place.id+"/"+place.code+"/PLOT/FARMSTEAD"||
        ![target.centreX,target.centreZ,target.entranceX,target.entranceZ].every(Number.isFinite))
        return {ok:false,reason:"wrong-home"} as const;
      const f=featuresFor(tileForPosition(target.centreX!,target.centreZ!,15)).find(f=>f.code===target.interiorId),
        native=f&&residenceInteriorSource(f,8);
      if(!native?.farmsteadInteriorPilot||native.ownerId!==actor||native.entranceX!==target.entranceX||native.entranceZ!==target.entranceZ||
        native.centreX!==target.centreX||native.centreZ!==target.centreZ||native.sinYaw!==target.sinYaw||native.cosYaw!==target.cosYaw||native.halfWidthM!==target.halfWidthM||native.halfDepthM!==target.halfDepthM||native.entranceAcrossM!==target.entranceAcrossM)return {ok:false,reason:"wrong-portal"} as const;
      return {ok:true,scope:"camera-only",actor,home:place.code+"/PLOT/FARMSTEAD",portal:place.code+"/PLOT/FARMSTEAD/ENTRANCE",service:"farmstead"} as const;
    }
    const identity=this.residentIdentityByCode(actor);
    if(!identity||identity.code!==actor||identity.homeOwner!==actor||
      identity.homeEntrance!==identity.homeBuilding+"/ENTRANCE")return {ok:false,reason:"unknown-owner"} as const;
    const place=places.find(p=>p.id===identity.settlement);
    if(!place||target.interiorId!==WORLD_SEED+"/"+GENERATOR_VERSION+"/F/"+place.id+"/"+identity.homeBuilding)
      return {ok:false,reason:"wrong-home"} as const;
    const door=resolvedSettlementHomeDoorFor(place,identity.index);
    if(!door||![target.entranceX,target.entranceZ].every(Number.isFinite)||
       Math.abs(wrapSourceX(door.x-target.entranceX))>1e-6||Math.abs(door.z-target.entranceZ)>1e-6)
      return {ok:false,reason:"wrong-portal"} as const;
    return {ok:true,scope:"camera-only",actor,home:identity.homeBuilding,portal:identity.homeEntrance} as const;
  }

  private routineResidentIdentity(code: string) {
    const match = /^(.*)\/RESIDENT\/(\d+)$/.exec(code);
    if (!match) return undefined;
    const place = places.find((entry) => entry.code === match[1]), index = Number(match[2]);
    if (!place || !Number.isInteger(index) || index < 0 || index >= populationOf(place)) return undefined;
    return { place, index };
  }

  private residentViewAt(place:Place,index:number,tick:number,phases?:ResidentEvaluationPhases):Resident{
    const code=`${place.code}/RESIDENT/${index}`;
    return this.focusedRoutineWalks.has(code)||this.siteVisitJournal?.eventFor(code)?
      residentAt(place,index,tick,phases):scheduledResidentAt(place,index,tick,phases);
  }
  residentByCode(code: string, tick = this.tick) {
    const actor = this.routineResidentIdentity(code);
    return actor ? this.residentViewAt(actor.place, actor.index, tick) : undefined;
  }

  /** Consume a monotonic Simulation tick under the previously sampled camera
   * before installing a new view. Candidate codes come from the bounded spatial
   * query, never selection/visibility, and convey identity only: their old
   * worker positions/activities cannot reset a route. No camera uses far rate.
   * This opt-in session interface does not yet implement save/load. */
  stepResidentFocus(tick: number, nextView: ResidentFocusView | undefined, candidateCodes: readonly string[] = []) {
    if (!Number.isSafeInteger(tick) || tick < this.tick) throw new RangeError("Focus walking requires monotonic Fantasy Time");
    const previousView = this.residentFocusView;
    const footprints = new Map<string, FocusFootprint>();
    const area = (place: Place, view: ResidentFocusView) => {
      let result = footprints.get(place.code);
      if (!result) {
        result = residentFocusFootprint(place, view);
        footprints.set(place.code, result);
      }
      return result;
    };
    if (tick !== this.tick) this.tick = tick;
    for (const [code, state] of this.focusedRoutineWalks) {
      if (this.siteVisitJournal?.eventFor(code)) {
        // Accepted journeys retain their independent journal authority. The
        // draft host must resolve transitions before enabling focus in play.
        this.removeRoadWalk(code);
        continue;
      }
      const priorFootprint = previousView && area(state.place, previousView);
      if (this.advanceFocusedRoutine(state, tick, priorFootprint))
        this.removeRoadWalk(code);
    }
    this.residentFocusView = nextView;
    if (!nextView) return;
    footprints.clear();
    // Elapsed time belonged to the previous view. Once the new view is
    // installed, inspect only pending carried routes that can now enter it,
    // before exposing an unverified current leg for even one frame.
    if(this.roadClosureHost)for(const state of this.focusedRoutineWalks.values())
      if(state.road?.pending)this.checkRoadWalk(state,area(state.place,nextView));
    // Cap newly admitted inspections per bounded actor query; carried routes
    // are never evicted merely because the worker stopped reporting them.
    for (const code of [...new Set(candidateCodes)].slice(0, RESIDENT_ACTOR_SCAN_BUDGET)) {
      if (this.focusedRoutineWalks.has(code) || this.siteVisitJournal?.eventFor(code)) continue;
      const actor = this.routineResidentIdentity(code);
      if (!actor) continue;
      const advice=eveningAdviceFor(code)?.destination??"", settled=this.focusSettled.get(code);
      if(settled&&settled.advice===advice&&tick>=settled.since&&tick<settled.until){
        this.focusSettledReuseSkips++;
        continue;
      }
      this.focusSettled.delete(code);
      const seeded=residentFoundationAt(actor.place,actor.index), context=residentRoutineContext(actor.place,seeded,tick);
      const local=this.localResidentPolicy(actor.place,code,tick);
      let leg:ResidentRoutineLeg|undefined,resident:Resident|undefined,currentSchedule=false,initialClosureEdges:readonly string[]|undefined;
      if(local){
        const intent=untouchedRoutineDecision(local.classify(actor.place.code,code),context.plan,context.index);
        if(intent==="stationary"||intent==="stationary-commute-same-anchor"){this.focusNoDepartureSkips++;continue;}
        const current=evaluateVerifiedUntouchedResident(actor.place,actor.index,tick,local.classify(actor.place.code,code),{x:nextView.x,z:nextView.z},undefined,
          ()=>{const owner=this.localResidentClosure(actor.place);if(owner)initialClosureEdges=owner.state.edges.map(edge=>edge.entity).sort();return owner;},
          value=>{leg=value;});
        if(current.kind==="deferred"){this.focusOutOfReachSkips++;continue;}
        if(current.kind==="unavailable")continue;
        if(current.kind==="resolved"){resident=current.resident;currentSchedule=true;this.focusPhysicalInspections++;}
      }
      if(!resident){
      const envelope=scheduleTravelEnvelope(context.plan,context.index,FANTASY_DAY_SECONDS,GOOD_ROAD_WALK_SPEED_MPS);
      // No anchor transition so far: this replay cannot produce an active leg.
      // A changed anchor may still be overdue in an errand/rest, so the nominal
      // activity name cannot be used as a negative proof.
      if(envelope?.possible===false){this.focusNoDepartureSkips++;continue;}
      if(envelope?.possible){
        const door=resolvedSettlementHomeDoorFor(actor.place,actor.index);
        if(door){
          const homeOffset=offsetForSource(actor.place,door.x,door.z),
            foundation={...seeded,homeOffset,workOffset:seeded.workOffset===seeded.homeOffset?homeOffset:seeded.workOffset},
            first=context.plan[0],origin=anchorOffset(actor.place,foundation,first.anchor),
            ground=!first.indoors&&first.anchor!=="home"&&!(foundation.role==="guard"&&first.anchor==="work")
              ?settlementAnchors(actor.place).areas.get(coordKey(origin)):undefined;
          // slotOffset's exact admitted radius is at most four times the
          // canonical standing ground. All street paths start at their exact
          // origin, and timedWalkOnPath is bounded by GOOD_ROAD_WALK_SPEED_MPS.
          // Use a small numeric guard at the physical boundary, never an assumed detour.
          if(!needsLivingRouteObstacleCheck({active:true,player:area(actor.place,nextView).origin,from:origin,
            travelReachM:envelope.reachM+(ground?4*ground.radiusM:0)+.01})){this.focusOutOfReachSkips++;continue;}
        }
      }
      this.focusPhysicalInspections++;
      resident = residentAt(actor.place, actor.index, tick, undefined, value => { leg = value; },false,context);
      }
      if (!leg) {
        if(resident.grounded&&resident.travelProgress===undefined&&!resident.route.startsWith("BLOCKED:")&&context.nextBoundaryTick>tick){
          this.focusSettled.set(code,{since:tick,until:context.nextBoundaryTick,advice});
          while(this.focusSettled.size>2*RESIDENT_ACTOR_SCAN_BUDGET)this.focusSettled.delete(this.focusSettled.keys().next().value!);
        }
        continue;
      }
      const footprint = area(actor.place, nextView), position = offsetForSource(actor.place, resident.x, resident.z);
      if (!inFocusAdmissionArea(position, footprint, this.residentFocusAdmissionLeadM)) continue;
      const state:FocusedRoutineWalk={ place: actor.place, foundation: resident,
        walk: trackResidentRoutineWalk(actor.place, leg, tick), projected: resident,
        admission: { tick, routeStamp: residentFocusRouteStamp(leg),...(currentSchedule?{currentSchedule:true,initialClosureEdges:initialClosureEdges??[]} as const:{}) }, replans: [],
        nextBoundaryTick: residentRoutineContext(actor.place, resident, tick).nextBoundaryTick };
      // A mutable-road pilot carries the authoritative route projection from
      // the admission tick itself, exactly as its restored cursor does.
      if(this.roadClosureHost)state.projected=this.projectFocusedRoutine(state,state.walk.read());
      this.focusedRoutineWalks.set(code,state);this.registerRoadWalk(state,footprint);
    }
  }

  /** Draft-only persistence boundary. Return null for the entire snapshot
   * if an actor has unsupported history; do not silently omit an actor.
   * This adapter is not connected to browser storage yet. */
  residentFocusCheckpoint(campaign: CampaignRecord): ResidentFocusCheckpoint | null {
    if (!focusCheckpointCampaign(campaign) || !Number.isSafeInteger(this.tick) || this.tick < 0 ||
        this.restoringSiteVisits || this.focusedRoutineWalks.size > RESIDENT_ACTOR_SCAN_BUDGET) return null;
    const walks: ResidentFocusReceipt[] = [];
    let replanCount = 0,roadCount=0,hasRoadHistory=false;
    for (const [code, state] of this.focusedRoutineWalks) {
      const current = state.walk.read();
      replanCount += state.replans.length;
      if (state.unsupportedHistory || current.blocked || state.blockedGoal&&!state.road?.held || current.tick !== this.tick ||
          replanCount > MAX_CHECKPOINT_FOCUS_REPLANS || this.siteVisitJournal?.eventFor(code)) return null;
      let roadHistory:readonly ResidentRoadHistoryEvent[]|undefined,pendingRoadEdges:readonly string[]|undefined;
      if(state.road&&(state.road.affected||state.road.history.some(e=>e.edges.length>0))){
        // Only actors with a real mutable-edge observation need a timeline.
        // A checked unchanged route may still have an applied native filter.
        // The unified per-actor timeline includes ordinary route changes
        // and actual routine boundaries, so v3 needs no duplicate v2 replans.
        if(!this.roadClosureHost||state.road.historyOverflow)return null;
        const currentOwner=this.roadClosureHost.events.ownerState(state.place.code);
        if(currentOwner.state==="invalid")return null;
        const currentEdges=currentOwner.edges.map(e=>e.entity).sort(),
          appliedEdges=state.road.ownerState?.edges.map(e=>e.entity).sort()??[];
        // A real owner event may be deferred because this carried actor is
        // currently outside the player's potential. Do not route-search or
        // rewrite past motion to force the old snapshot to match the new one.
        if(JSON.stringify(currentEdges)!==JSON.stringify(appliedEdges)){
          if(!state.road.pending)return null;
          pendingRoadEdges=currentEdges;
        }
        roadHistory=decodeResidentRoadHistory(state.road.history,state.place.code,state.road.base?.tick??state.admission.tick,this.tick);
        if(!roadHistory||(roadCount+=roadHistory.length)>MAX_CHECKPOINT_FOCUS_REPLANS)return null;
        hasRoadHistory=true;
      }else if(state.road?.pending&&this.roadClosureHost){
        // A carried, previously ordinary route can receive an owner change
        // while remote. Save only the sparse current snapshot, not a guessed
        // intervention in its old cursor or a route/obstacle history.
        const owner=this.roadClosureHost.events.ownerState(state.place.code);
        if(owner.state==="invalid")return null;
        if(owner.edges.length){
          pendingRoadEdges=owner.edges.map(e=>e.entity).sort();
          hasRoadHistory=true;
        }
      }
      walks.push({ code, ...state.admission, cursor: residentFocusCursorReceipt(current.cursor),
        replans: roadHistory?[]:state.replans.map(replan => ({ ...replan, from: { ...replan.from } })),
        ...(roadHistory?{roadHistory,...(state.road?.base?{roadBase:state.road.base}:{})}:{}) ,...(pendingRoadEdges?{pendingRoadEdges}:{}) });
    }
    return { version: hasRoadHistory?"resident-focus-checkpoint-v3":"resident-focus-checkpoint-v2", campaignId: campaign.id,
      seed: campaign.seed, foundation: WORLD_FOUNDATION_VERSION, tick: this.tick, walks };
  }

  /** Rebuild route authority from the accepted campaign and resident schedule.
   * Neither world coordinates, camera state, nor journal events are loaded
   * from this receipt. Resume is all-or-nothing and only into an idle host.
   * Restore the independent journey journal before calling this adapter. */
  restoreResidentFocusCheckpoint(campaign: CampaignRecord, value: unknown, resumeTick: number): boolean {
    if (!focusCheckpointCampaign(campaign) || !value || typeof value !== "object" ||
        !Number.isSafeInteger(resumeTick) || resumeTick < this.tick || this.residentFocusView ||
        this.focusedRoutineWalks.size || this.restoringSiteVisits) return false;
    const receipt = value as Partial<ResidentFocusCheckpoint>;
    const savedTick = receipt.tick;
    if ((receipt.version!=="resident-focus-checkpoint-v2"&&receipt.version!=="resident-focus-checkpoint-v3") ||
        receipt.version==="resident-focus-checkpoint-v3"&&!this.roadClosureHost || receipt.campaignId !== campaign.id ||
        receipt.seed !== campaign.seed || receipt.foundation !== WORLD_FOUNDATION_VERSION || typeof savedTick !== "number" || !Number.isSafeInteger(savedTick) ||
        savedTick < 0 || savedTick > resumeTick || !Array.isArray(receipt.walks) ||
        receipt.walks.length > RESIDENT_ACTOR_SCAN_BUDGET) return false;
    const restored = new Map<string, FocusedRoutineWalk>();
    const seen = new Set<string>();
    let replanCount = 0,roadCount=0,hasRoadHistory=false;
    for (const row of receipt.walks) {
      if (!row || typeof row !== "object" || typeof row.code !== "string" || row.code.length > 256 ||
          !Number.isSafeInteger(row.tick) || row.tick < 0 || row.tick > savedTick ||
          !Number.isSafeInteger(row.routeStamp) || !Array.isArray(row.replans) ||
          row.replans.length > MAX_RESIDENT_FOCUS_REPLANS ||
          seen.has(row.code)) return false;
      seen.add(row.code);
      replanCount += row.replans.length;
      if (replanCount > MAX_CHECKPOINT_FOCUS_REPLANS) return false;
      const accepted = this.siteVisitJournal?.eventFor(row.code);
      // The separately verified journey can have been committed before the
      // browser had time to save the removal of the old routine cursor.
      // Do not revive that old walk or discard other residents' saved feet.
      if (accepted) {
        if (accepted.decidedTick < savedTick) return false;
        continue;
      }
      const actor = this.routineResidentIdentity(row.code);
      if (!actor) return false;
      // v2 lacks mutable-route history. The opt-in pilot must fail closed
      // instead of replaying a historical cursor through a present closure.
      // Affected-only v3 replay remains a release blocker, not silently bypassed.
      if(row.pendingRoadEdges!==undefined){
        if(receipt.version!=="resident-focus-checkpoint-v3"||!this.roadClosureHost||!Array.isArray(row.pendingRoadEdges))return false;
        hasRoadHistory=true;
      }
      if(row.roadHistory!==undefined){
        if(receipt.version!=="resident-focus-checkpoint-v3"||!Array.isArray(row.roadHistory)||!row.roadHistory.length||
           (roadCount+=row.roadHistory.length)>MAX_CHECKPOINT_FOCUS_REPLANS)return false;
        hasRoadHistory=true;
      }
      if(row.roadBase!==undefined){
        const b=row.roadBase;
        if(!row.roadHistory||!b||typeof b!=="object"||Object.keys(b).length!==3||
           !Number.isSafeInteger(b.tick)||b.tick<=row.tick||b.tick>savedTick||
           !Array.isArray(b.replans)||b.replans.length>MAX_RESIDENT_FOCUS_REPLANS||
           (replanCount+=b.replans.length)>MAX_CHECKPOINT_FOCUS_REPLANS)return false;
      }
      if(!row.roadHistory&&this.roadClosureHost){
        const actual=this.roadClosureHost.events.ownerState(actor.place.code);
        if(row.pendingRoadEdges!==undefined){
          const pending=historicalOwnerClosures(WORLD_SEED,actor.place.code,row.pendingRoadEdges,
            owner=>owner===actor.place.code?{owner,streets:settlementExteriorFor(actor.place).streets}:undefined);
          if(actual.state!=="blocked"||!pending||pending.state!=="blocked"||
             JSON.stringify(pending.edges.map(e=>e.entity).sort())!==JSON.stringify(actual.edges.map(e=>e.entity).sort()))return false;
        }else if(actual.state!=="open")return false;
      }
      let leg: ResidentRoutineLeg | undefined;
      if(row.currentSchedule!==undefined&&row.currentSchedule!==true||row.currentSchedule!==true&&row.initialClosureEdges!==undefined)return false;
      let initialFilter:StreetClosureFilter|undefined;
      if(row.currentSchedule){
        const initial=historicalOwnerClosures(WORLD_SEED,actor.place.code,row.initialClosureEdges,
          owner=>owner===actor.place.code?{owner,streets:settlementExteriorFor(actor.place).streets}:undefined);
        if(!initial)return false;
        const filters=initial.edges.map(edge=>nativeStreetClosureAllows(edge,p=>offsetForSource(actor.place,p.x,p.z)));
        if(filters.length)initialFilter=(a,b)=>filters.every(allow=>allow(a,b));
      }
      const foundation = residentAt(actor.place, actor.index, row.tick, undefined, value => { leg = value; },
        false,undefined,row.currentSchedule?{token:VERIFIED_UNTOUCHED,closure:initialFilter}:undefined);
      if (!leg || foundation.code !== row.code || !foundation.grounded || residentFocusRouteStamp(leg) !== row.routeStamp)
        return false;
      try {
        const state: FocusedRoutineWalk = { place: actor.place, foundation,
          admission: { tick: row.tick, routeStamp: row.routeStamp,...(row.currentSchedule?{currentSchedule:true,initialClosureEdges:row.initialClosureEdges}: {}) }, replans: [], projected: foundation,
          nextBoundaryTick: row.roadHistory?residentRoutineContext(actor.place,foundation,row.tick).nextBoundaryTick:savedTick,
          walk: trackResidentRoutineWalk(actor.place, leg, row.tick) };
        if(row.roadHistory){
          if(row.replans.length)return false;
          // A pre-closure v2 restore may have ordinary nonchanging boundaries
          // absent from its history. Prove that exact saved cursor first,
          // then replay only real later closure/boundary observations.
          if(row.roadBase){
            state.nextBoundaryTick=row.roadBase.tick;
            if(!this.replayOrdinaryFocusPrefix(state,row.roadBase.replans,row.roadBase.tick,row.roadBase.cursor))return false;
          }
          if(!this.replayResidentRoadHistory(state,row.roadHistory,savedTick,row.cursor,row.pendingRoadEdges,row.roadBase))return false;
          restored.set(row.code,state);continue;
        }
        if(!this.replayOrdinaryFocusPrefix(state,row.replans,savedTick,row.cursor))return false;
        if(this.roadClosureHost){
          const base=savedTick>row.tick?{tick:savedTick,cursor:residentFocusCursorReceipt(state.walk.read().cursor),
            replans:state.replans.map(r=>({...r,from:{...r.from}}))}:undefined;
          state.road={pending:true,held:false,history:[],historyBytes:0,affected:false,...(base?{base}:{})};
        }
        restored.set(row.code, state);
      } catch (error) {
        if (error instanceof RangeError) return false;
        throw error;
      }
    }
    if(receipt.version==="resident-focus-checkpoint-v3"&&!hasRoadHistory)return false;
    for (const [code, state] of restored) {
      if (this.advanceFocusedRoutine(state, resumeTick)) restored.delete(code);
    }
    this.focusedRoutineWalks = restored;
    if(this.roadClosureHost)for(const state of restored.values())this.registerRoadWalk(state);
    this.tick = resumeTick;
    return true;
  }

  /** Existing v2 proof, also usable as an exact prefix to v3. It does not
   * admit road effects, replay guessed boundary cursors, or trust positions. */
  private replayOrdinaryFocusPrefix(state:FocusedRoutineWalk,replans:readonly ResidentFocusReplan[],tick:number,cursor:ResidentFocusCursorReceipt){
    for(const [index,replan] of replans.entries()){
      if(!replan||!Number.isSafeInteger(replan.tick)||replan.tick<=state.walk.read().tick||
         replan.tick>tick||!Number.isSafeInteger(replan.routeStamp)||!state.walk.replayTo(replan.tick,replan.from))return false;
      state.projected=this.projectFocusedRoutine(state,state.walk.read());
      const recorded=state.replans[index];
      if(!recorded||recorded.routeStamp!==replan.routeStamp||state.unsupportedHistory||state.blockedGoal||!state.projected.grounded)return false;
    }
    if(!state.walk.replayTo(tick,cursor))return false;
    state.projected=this.projectFocusedRoutine(state,state.walk.read());
    return state.replans.length===replans.length&&!state.unsupportedHistory&&!state.blockedGoal&&!state.walk.read().blocked&&state.projected.grounded;
  }

  private replayResidentRoadHistory(state:FocusedRoutineWalk,raw:unknown,savedTick:number,cursor:ResidentFocusCursorReceipt,pendingEdges?:unknown,base?:ResidentRoadReplayBase){
    const host=this.roadClosureHost;if(!host)return false;
    const history=decodeResidentRoadHistory(raw,state.place.code,base?.tick??state.admission.tick,savedTick);if(!history)return false;
    // Actual boundary cursors and closure decisions are replayed in order.
    // A missing boundary or divergent route is rejected, never guessed.
    state.road={pending:true,held:false,history:[],historyBytes:0,affected:false,...(base?{base}:{})};
    const road=state.road,resolve=(owner:string)=>owner===state.place.code?{owner,streets:settlementExteriorFor(state.place).streets}:undefined;
    const advance=(tick:number,from:ResidentFocusCursorReceipt,boundary=false)=>
      (tick<state.nextBoundaryTick||boundary&&tick===state.nextBoundaryTick)&&
      (road.held?state.walk.replayHeldTo(tick,from):state.walk.replayTo(tick,from));
    for(let i=0;i<history.length;){
      const event=history[i],boundary=event.tick===state.nextBoundaryTick;
      if(!advance(event.tick,event.from,event.operation==="routine"))return false;
      const snapshot=historicalOwnerClosures(WORLD_SEED,state.place.code,event.edges,resolve);if(!snapshot)return false;
      const n=road.history.length;
      if(event.operation==="filter"){
        if(road.held)return false;
        this.updateRoadFilter(state,snapshot);road.pending=false;
        const path=state.walk.remainingPath();
        if(road.filter&&!path.slice(1).every((p,i)=>road.filter!(path[i],p)))return false;
        this.recordRoadHistory(state,state.walk.read(),"filter","unchanged");
      }else if(event.operation==="check"){
        this.applyRoadWalkCheck(state,snapshot,false,true);
      }else{
        if(JSON.stringify(snapshot.edges.map(e=>e.entity).sort())!==
          JSON.stringify(road.ownerState?.edges.map(e=>e.entity).sort()??[]))return false;
        const current=state.walk.read();
        state.projected=this.projectFocusedRoutine(state,current);
        if(road.history.length===n&&boundary)this.recordRoadHistory(state,current,"routine","unchanged");
      }
      // A native decision can also trigger a routine at this exact tick.
      // Independently regenerated events must match the entire saved order.
      const emitted=road.history.slice(n);
      if(state.unsupportedHistory||!emitted.length||i+emitted.length>history.length||
        emitted.some((e,j)=>JSON.stringify(e)!==JSON.stringify(history[i+j])))return false;
      i+=emitted.length;
    }
    const actual=host.events.ownerState(state.place.code),
      actualEdges=actual.edges.map(e=>e.entity).sort(),appliedEdges=road.ownerState?.edges.map(e=>e.entity).sort()??[];
    if(actual.state==="invalid")return false;
    if(pendingEdges!==undefined){
      const pending=historicalOwnerClosures(WORLD_SEED,state.place.code,pendingEdges,resolve);
      if(!pending||JSON.stringify(pending.edges.map(e=>e.entity).sort())!==JSON.stringify(actualEdges)||
         JSON.stringify(actualEdges)===JSON.stringify(appliedEdges))return false;
    }else if(JSON.stringify(actualEdges)!==JSON.stringify(appliedEdges))return false;
    if(!advance(savedTick,cursor))return false;
    state.projected=this.projectFocusedRoutine(state,state.walk.read());
    // The owner snapshot has been verified, not retrospectively applied to
    // a remote route. Only a real relevant view may authorize its new check.
    if(pendingEdges!==undefined){road.pending=true;road.retryAfterTick=undefined;road.knownCrossing=false;}
    return !state.unsupportedHistory&&state.projected.grounded&&(road.affected||history.some(e=>e.edges.length>0))&&road.history.length===history.length;
  }

  /** Split a suspended tab/long step at routine boundaries. Otherwise an
   * observed actor can spend the whole coarse interval walking to an obsolete
   * destination and only turn around at the next rendered frame. */
  private advanceFocusedRoutine(state: FocusedRoutineWalk, tick: number, previous?: FocusFootprint): boolean {
    for (;;) {
      const at = Math.min(tick, state.nextBoundaryTick);
      this.checkRoadWalk(state,previous);
      const boundary=at===state.nextBoundaryTick,historyCount=state.road?.history.length;
      const current = state.walk.advanceTo(at, previous, state.projected.activity !== "commute"||state.road?.held);
      state.projected = this.projectFocusedRoutine(state, current);
      if(boundary&&state.road&&state.road.history.length===historyCount)
        this.recordRoadHistory(state,current,"routine","unchanged");
      // A same-tick road replacement becomes legal after a held positive tick.
      if(state.road?.held&&state.road.pending&&current.tick>current.legStartTick)this.checkRoadWalk(state,previous);
      const p = state.projected;
      if (p.activity !== "commute" && !state.blockedGoal && !state.road?.held) {
        // Merge back only when the analytic schedule and actual feet agree.
        // From that exact boundary the normal off-focus representation can
        // advance freely, but a still-observed walk must preserve its pace.
        const currentSchedule=state.admission.currentSchedule===true;
        const context=currentSchedule?residentRoutineContext(state.place,state.foundation,at):undefined;
        // A proven current-schedule carry never reconstructs prior-day or
        // earlier hypothetical legs solely to decide whether it can retire.
        // For an active nominal commute keep its actual verified cursor.
        const baseline = currentSchedule
          ? context&&mayMergeCarriedCurrentSchedule(true,context.activity.kind)
            ? residentAt(state.place,state.foundation.index,at,undefined,undefined,false,context,{token:VERIFIED_UNTOUCHED})
            : undefined
          : residentAt(state.place, state.foundation.index, at); // explicit old admission compatibility
        if (baseline?.grounded && baseline.indoors === p.indoors && baseline.activity === p.activity &&
            baseline.route === p.route && sourceDistance(p.x, p.z, baseline.x, baseline.z) * CANONICAL_METRES_PER_SOURCE_UNIT < 1e-5 &&
            (at === tick || !previous)) return true;
      }
      if (at === tick) return false;
    }
  }

  private projectFocusedRoutine(state: FocusedRoutineWalk, current: ReturnType<FocusedRoutineWalk["walk"]["read"]>): Resident {
    const { place, foundation } = state;
    const intent = currentResidentFocusIntent(place, foundation, current.tick);
    const { destination, target, task, indoors, activity, nextBoundaryTick, ...timing } = intent;
    state.nextBoundaryTick = nextBoundaryTick;
    const goal = `${destination}/${target.eastM}/${target.northM}`;
    const targetReached = Math.hypot(current.position.eastM - target.eastM, current.position.northM - target.northM) <= 1e-6;
    // Finish the physical leg if the latest routine still wants the same
    // anchor. For new intentions, start only from verified current feet.
    if (!targetReached && !(state.road?.held&&state.road.goal===goal) && (destination !== current.destination || current.position.arrived ||
        state.projected.activity !== "commute") && state.blockedGoal !== goal) {
      const origin = current.position.arrived ? fieldEntry(place, foundation, current.destination) : undefined;
      const path = routinePath(place, current.position, target, origin, fieldEntry(place, foundation, destination),state.road?.filter);
      const lengthM = path ? pathLength(path) : 0;
      const nextLeg = path && lengthM > 1e-6 ? {
        residentCode: foundation.code, startTick: current.tick, destination, path, lengthM,
        distanceM: 0, durationFantasySeconds: Math.max(60, lengthM / GOOD_ROAD_WALK_SPEED_MPS), indoorsOnArrival: indoors,
      } : undefined;
      const adopted = nextLeg && state.walk.replaceLeg(nextLeg);
      // An offered plan at the exact admission tick can be tried again after a
      // positive advance. A failed legal search remains blocked for this goal.
      if (state.blockedGoal&&!state.road?.held || current.blocked) state.unsupportedHistory = true;
      state.blockedGoal = adopted || current.tick === current.legStartTick ? undefined : goal;
      if(state.road){
        if(adopted){state.road.held=false;state.road.goal=undefined;state.road.pending=true;state.road.retryAfterTick=undefined;
          this.recordRoadHistory(state,current,"routine","replan",residentFocusRouteStamp(nextLeg!));}
        else if(state.road.filter){state.road.held=true;state.road.goal=goal;state.road.pending=false;state.road.retryAfterTick=undefined;
          this.recordRoadHistory(state,current,"routine","hold");}
      }
      if (adopted) {
        if (state.replans.length >= MAX_RESIDENT_FOCUS_REPLANS) state.unsupportedHistory = true;
        if (!state.unsupportedHistory) state.replans.push({
          tick: current.tick,
          routeStamp: residentFocusRouteStamp(nextLeg),
          from: residentFocusCursorReceipt(current.cursor),
        });
        current = state.walk.read();
      }
    } else if (state.blockedGoal !== goal) state.blockedGoal = undefined;
    const { x, z, grounded, position, distanceM } = current.position,
      reached = grounded && targetReached,
      blocked = !reached && (current.blocked || !!state.blockedGoal || !!state.road?.held),
      walking = !reached && !blocked && !current.position.arrived;
    if (!targetReached && !walking && !blocked && current.tick === current.legStartTick)
      return { ...state.projected, ...timing };
    return {
      ...foundation, ...timing, x, z, position, grounded,
      task: reached ? task : blocked ? `Blocked: no legal walking route to ${destination}`
        : `Walking to ${destination === "home" || destination === "work" ? destination : `the ${destination}`}`,
      route: `${reached ? "" : blocked ? "BLOCKED: " : "En route → "}${anchorRoute(place, foundation, destination)}`,
      activity: reached ? activity : walking ? "commute" : "rest",
      indoors: reached && indoors,
      walkAhead: undefined,
      travelProgress: walking ? distanceM / current.lengthM : undefined,
      travelDistanceM: walking ? current.lengthM : undefined,
    };
  }

  /** Journal-authorized journeys and then the actual carried routine position
   * outrank an analytic schedule or an outdated worker. Other residents are
   * reconstructed as before. Historical queries never pretend to be current. */
  projectedResidentByCode(code: string, tick = this.tick) {
    const actual = tick === this.tick && this.focusedRoutineWalks.get(code);
    if (actual && !this.siteVisitJournal?.eventFor(code)) return actual.projected;
    if(tick===this.tick&&!this.siteVisitJournal?.eventFor(code)&&this.localResidentAuthority){
      const identity=this.routineResidentIdentity(code),policy=identity&&this.localResidentPolicy(identity.place,code,tick);
      if(identity&&policy){
        const result=evaluateVerifiedUntouchedResident(identity.place,identity.index,tick,policy.classify(identity.place.code,code),
          policy.player,undefined,()=>this.localResidentClosure(identity.place));
        if(result.kind==="resolved")return result.resident;
        if(result.kind==="deferred"||result.kind==="unavailable")return undefined;
      }
    }
    const resident = this.residentByCode(code, tick);
    return resident && this.siteVisitJournal ? this.siteVisitJournal.project(resident, tick) : resident;
  }

  /** Staged sleeping-only native current occupancy source. Scope must prove
   * untouched; a scheduled sleep at the exact owned grounded home is not
   * evidence of a prior door crossing. No observed/profile/unknown replay. */
  homeIndoorCurrentOccupancyByCode(code:string,tick=this.tick):HomeIndoorCurrentOccupancyReceipt|undefined{
    if(tick!==this.tick||!Number.isSafeInteger(tick)||tick<0||this.restoringSiteVisits||
      this.focusedRoutineWalks.has(code)||this.siteVisitJournal?.eventFor(code))return;
    const identity=this.routineResidentIdentity(code);if(!identity)return;
    const policy=this.localResidentPolicy(identity.place,code,tick);if(!policy)return;
    const provenance=policy.classify(identity.place.code,code),foundation=residentFoundationAt(identity.place,identity.index),
      context=residentRoutineContext(identity.place,foundation,tick);
    if(!mayCertifyCurrentHomeSleep(provenance,context.activity))return;
    const cached=this.lastHomeSleepFact;
    if(cached?.code===code&&cached.tick===tick&&cached.policy===policy)return cached.receipt;
    const result=evaluateVerifiedUntouchedResident(identity.place,identity.index,tick,provenance,policy.player);
    const receipt=result.kind==="resolved"?certifyHomeIndoorCurrentOccupancy(result.resident,tick):undefined;
    this.lastHomeSleepFact={code,tick,policy,receipt};return receipt;
  }

  /** Runtime selection is based on the current authored activity before any
   * analytic arrival lookup. A sleep with missing native/current authority
   * is explicitly unavailable, never a reason to reconstruct past journeys.
   * Awake compatibility keeps its existing route until observed-entry records
   * have their own migration; actual carried/journal state always wins. */
  homeIndoorPresentationByCode(code:string,tick=this.tick):
    {kind:"current-sleep";receipt:HomeIndoorCurrentOccupancyReceipt}|
    {kind:"legacy-other";receipt:HomeIndoorArrivalReceipt}|
    {kind:"unavailable";reason:"stale-or-actual"|"identity"|"current-sleep-authority"|"other-no-arrival";receipt:undefined}{
    if(tick!==this.tick||!Number.isSafeInteger(tick)||tick<0||this.restoringSiteVisits||
      this.focusedRoutineWalks.has(code)||this.siteVisitJournal?.eventFor(code))return {kind:"unavailable",reason:"stale-or-actual",receipt:undefined};
    const identity=this.routineResidentIdentity(code);if(!identity)return {kind:"unavailable",reason:"identity",receipt:undefined};
    const context=residentRoutineContext(identity.place,residentFoundationAt(identity.place,identity.index),tick);
    if(context.activity.kind==="sleep"&&context.activity.anchor==="home"&&context.activity.indoors){
      const receipt=this.homeIndoorCurrentOccupancyByCode(code,tick);
      return receipt?{kind:"current-sleep",receipt}:{kind:"unavailable",reason:"current-sleep-authority",receipt:undefined};
    }
    const receipt=this.homeIndoorArrivalByCode(code,tick);
    return receipt?{kind:"legacy-other",receipt}:{kind:"unavailable",reason:"other-no-arrival",receipt:undefined};
  }

  /** Resolve only the requested resident's real completed home-entry time.
   * No room generation, camera state, stored new pose, or route mutation.
   * Focused walks and accepted journal visits have separate authority and do
   * not acquire a synthetic arrival from the analytic schedule. */
  homeIndoorArrivalByCode(code:string,tick=this.tick){
    if(tick!==this.tick||this.focusedRoutineWalks.has(code)||this.siteVisitJournal?.eventFor(code))return;
    const identity=this.routineResidentIdentity(code);if(!identity)return;
    const resident=residentAt(identity.place,identity.index,tick),timing=resident.homeIndoorTiming;
    if(!resident||!timing||!resident.grounded||!resident.indoors||resident.route!==resident.homeEntrance)return;
    if(timing.arrivedTick!==undefined&&timing.arrivedTick<=tick)return certifyHomeIndoorArrival(resident,tick);
    // The daily initial anchor is not proof. A real prior-day completed
    // home leg at this exact door, still indoors through midnight, can carry.
    if(timing.dayStartTick<=0)return;
    const before=residentAt(identity.place,identity.index,timing.dayStartTick-1),prior=before.homeIndoorTiming;
    if(!before||!prior||prior.arrivedTick===undefined||prior.arrivedTick>timing.dayStartTick-1||
      !before.indoors||!before.grounded||before.route!==before.homeEntrance||
      before.homeBuilding!==resident.homeBuilding||before.x!==resident.x||before.z!==resident.z)return;
    return certifyHomeIndoorArrival({...resident,homeIndoorTiming:{...timing,arrivedTick:prior.arrivedTick,entryActivity:prior.entryActivity}},tick);
  }

  /** Presentation-only residence occupancy resolver. A negative is proven by
   * the SAME current routine intent used by scheduleAt. Every possible indoor
   * own-home arrival, unknown or actual override still uses full projection.
   * We cannot infer a positive from planned intent: arrival can be late or
   * blocked. No occupancy result or tick is cached. */
  projectedResidentForHomeLight(code: string, tick = this.tick) {
    if (tick !== this.tick || this.focusedRoutineWalks.has(code) || this.siteVisitJournal?.eventFor(code))
      return this.projectedResidentByCode(code, tick);
    const identity = this.routineResidentIdentity(code);
    if (!identity) return this.projectedResidentByCode(code, tick);
    const foundation = residentFoundationAt(identity.place, identity.index);
    const { activity, index, indoorsAtDestination } = residentRoutineContext(identity.place, foundation, tick);
    // scheduleAt's only other outcomes are active travel (outdoors), or
    // BLOCKED routes (never light an own home). The arrived case uses exactly
    // this indoorsAtDestination rule, including the commute-to-home exception.
    if (!indoorsAtDestination(index)) return undefined;
    if (activity.anchor !== "home") {
      // anchorRoute for work can be a home workshop or a different service.
      // A resolved door may replace a home-equal workOffset; consider BOTH
      // the original site ID and workplace fallback, never reject a possibility.
      if (activity.anchor !== "work") return undefined;
      const isOwnHome = (route: string) =>
        route === foundation.homeEntrance || route.startsWith(`${foundation.homeBuilding}/`);
      const site = (foundation.workOffset as ActivitySite).id;
      if (!isOwnHome(foundation.workplace) && (!site || !isOwnHome(site))) return undefined;
    }
    return this.projectedResidentByCode(code, tick);
  }

  /** Keep a still-local carried walk even if delayed progress left its code
   * out of a new worker scan centred on the analytic schedule's destination. */
  projectResidentView(
    residents: Resident[], tick: number,
    view: Readonly<{ x: number; z: number; radius: number; limit: number; actors?:boolean }>,
  ) {
    const projected = this.siteVisitJournal?.visible(residents, tick, view) ?? residents;
    if (!this.focusedRoutineWalks.size) return projected;
    const floor = Math.max(0, Math.floor(view.limit));
    if (!floor) return [];
    // A progressive actor scan can legitimately return more than its batch
    // size. A single carried walker must not trim that existing crowd.
    const limit = Math.max(floor, projected.length);
    const contains = (p: Resident) => sourceDistance(p.x, p.z, view.x, view.z) <= view.radius;
    const carried: Resident[] = [], ordinary: Resident[] = [], included = new Set<string>();
    for (const original of projected) {
      if (included.has(original.code)) continue;
      const actual = !this.siteVisitJournal?.eventFor(original.code)
        ? this.focusedRoutineWalks.get(original.code)?.projected : undefined;
      if (actual && !contains(actual)) continue;
      (actual ? carried : ordinary).push(actual ?? original);
      included.add(original.code);
    }
    const carriedIndoor:Resident[]=[];
    for (const { projected: actual } of this.focusedRoutineWalks.values()) {
      if (!included.has(actual.code) && contains(actual) && actual.grounded &&
          !this.siteVisitJournal?.eventFor(actual.code)) {
        // Grounded actual indoor state remains available for inspection if
        // room exists; never displace an ordinary outdoor actor to fill it.
        (actual.indoors?carriedIndoor:carried).push(actual);
        included.add(actual.code);
      }
    }
    return trimCarriedResidentProjection([...carried,...ordinary,...carriedIndoor],limit,view.actors===true);
  }

  /**
   * On-demand Simulation authority for a proposed canonical site itinerary:
   * character decides independently from SEED personality, mood and current
   * free-time activity; the current street/gate and every owned river/macro
   * section must validate before a journey event is recorded. No camera/route
   * preview can set acceptedByResident. Import terrain/route proof only on
   * explicit demand, never in focusedResidents or an animation frame.
   *
   * Event journal is not yet a live/persistent worker snapshot: callers must
   * not portray it as actual character movement until the shared resident
   * query surface consumes these events.
   */
  async tryBeginSelfDirectedSiteVisit(
    residentCode: string,
    route: Readonly<{ from: string; to: string; edgeCodes: readonly string[] }>,
  ) {
    return this.restoringSiteVisits ? null : this.verifySiteVisitAt(residentCode, route, this.tick);
  }

  /** A journal visit must reproduce its decision and first physical station
   * from the independently certified routine at the recorded tick. A carried
   * resident can hand off only when their actual outdoor facts agree. */
  private siteVisitDepartureAt(code: string, tick: number): Resident | undefined {
    const canonical = this.residentByCode(code, tick);
    if (this.restoringSiteVisits) return canonical;
    const carried = this.focusedRoutineWalks.get(code);
    if (!carried) return canonical;
    if (carried.walk.read().tick !== tick) return undefined;
    const actual = carried.projected;
    if (!canonical || !actual.grounded || !canonical.grounded || actual.indoors || canonical.indoors ||
        actual.activity !== canonical.activity || actual.route !== canonical.route ||
        !["stroll", "errand", "socialise"].includes(actual.activity) ||
        sourceDistance(actual.x, actual.z, canonical.x, canonical.z) * CANONICAL_METRES_PER_SOURCE_UNIT > 1e-6)
      return undefined;
    return canonical;
  }

  /** Same strict physical and character decision replay at the SAVED Fantasy
   * tick. Never accept a serialized journey, decision flag or position. */
  private async verifySiteVisitAt(
    residentCode: string,
    route: Readonly<{ from: string; to: string; edgeCodes: readonly string[] }>,
    tick: number,
  ) {
    if (!Number.isSafeInteger(tick) || tick < 0 || tick > this.tick ||
        (!this.restoringSiteVisits && tick !== this.tick)) return null;
    const actor = this.siteVisitDepartureAt(residentCode, tick);
    if (!actor || !actor.grounded || actor.indoors ||
        route.edgeCodes.length < 2 || route.edgeCodes.length > 12) return null;
    const place = places.find(entry => entry.id === actor.settlement);
    if (!place || actor.code !== `${place.code}/RESIDENT/${actor.index}`) return null;
    const [{ siteTransportNetwork }, { createTransportWalkingIndex },
      { ResidentSiteVisitJournal }] = await Promise.all([
      import("./site-transport-network.ts"),
      import("./transport-walking-route.ts"),
      import("./resident-transport-events.ts"),
    ]);
    // A stale async candidate never starts a journey at a superseded tick.
    // Live offers cannot be backdated; persisted past events replay against
    // their original Fantasy ticks even while present time keeps advancing.
    if (!this.restoringSiteVisits && (this.tick !== tick || !this.siteVisitDepartureAt(residentCode, tick)))
      return null;
    const nodes = new Map(siteTransportNetwork.nodes.map(node => [node.code, node])),
      origin = nodes.get(route.from), destination = nodes.get(route.to);
    if (!origin || origin.sourceId !== place.id ||
        !["village", "city", "capital"].includes(origin.kind) ||
        !destination || destination.kind !== "site" ||
        !route.edgeCodes.every(code => siteTransportNetwork.roadEdges.some(edge => edge.code === code)))
      return null;
    const roads = new Map(siteTransportNetwork.roadEdges.map(edge => [edge.code, edge])),
      index = createTransportWalkingIndex(siteTransportNetwork);
    const journal = this.replaySiteVisitJournal ??
      (this.siteVisitJournal ??= new ResidentSiteVisitJournal(
        (code, atTick) => this.residentByCode(code, atTick),
      ));
    const event = journal.tryStart(residentCode, tick, route, roads, nodes,
      index.adjacency, siteTransportNetwork.bridges,
      (resident, gate) => residentLocalTransportApproach(place, resident, gate),
      (from, to) => residentLocalTransportSegmentLegal(place, from, to));
    if (event && !this.restoringSiteVisits) this.removeRoadWalk(residentCode);
    return event;
  }

  /**
   * Player advice is a REQUEST, never a travel command. On demand only, ask
   * the existing SEED character whether they will visit one of a few real
   * road-connected sites via an owned bridge, and accept movement only after
   * tryBeginSelfDirectedSiteVisit has independently checked the actor, local
   * gate, full surface, grades and bridge. No background population sweep.
   */
  async considerAdvisorSiteVisit(residentCode: string, options: {
    /**
     * Set only when the Advisor has earned enough trust that the character will
     * set their work aside for one excursion. It never rewrites the routine:
     * the visit is a single journaled journey and the day resumes afterwards.
     */
    allowRoutineBreak?: boolean;
  } = {}): Promise<{
    started: boolean; message: string;
  }> {
    if (this.restoringSiteVisits)
      return { started: false, message: "Saved journeys are being revalidated; no new advice has been applied." };
    const tick = this.tick, actor = this.projectedResidentByCode(residentCode, tick);
    if (!actor || actor.code !== residentCode)
      return { started: false, message: "No canonical resident is available to consider this advice." };
    if (this.siteVisitJournal?.eventFor(residentCode))
      return this.considerAdvisorHomeReturn(residentCode);
    if (!actor.grounded || actor.indoors || actor.route.startsWith("BLOCKED:"))
      return { started: false, message: "The resident cannot leave a legally grounded outdoor position." };
    if (actor.activity === "commute" && this.carriesResidentFocusWalk(residentCode))
      return { started: false, message: "The resident is still walking to their current destination." };
    if (!["stroll", "errand", "socialise"].includes(actor.activity)) {
      // A trusted Advisor may persuade the character to set work aside once.
      // This is still a single validated journey, not a routine rewrite.
      if (!options.allowRoutineBreak) {
        return { started: false, message: "The resident has chosen to keep their current routine." };
      }
    }
    const [{ siteTransportNetwork }, { siteVisitCorridors }] = await Promise.all([
      import("./site-transport-network.ts"),
      import("./site-visit-advice.ts"),
    ]);
    // The helpers above are dynamic imports, so Fantasy Time may advance across
    // the await. Re-resolve the actor at the CURRENT tick instead of dropping a
    // legitimate request; tryBeginSelfDirectedSiteVisit validates at this.tick
    // anyway, so a stale tick can never leak into the journey.
    const freshActor = this.projectedResidentByCode(residentCode, this.tick);
    if (freshActor?.activity === "commute" && this.carriesResidentFocusWalk(residentCode))
      return { started: false, message: "The resident is still walking to their current destination." };
    if (!freshActor || !freshActor.grounded || freshActor.indoors || freshActor.route.startsWith("BLOCKED:"))
      return { started: false, message: "The resident's situation changed before the advice was evaluated." };
    const candidates = siteVisitCorridors(siteTransportNetwork, actor.settlement);
    if (!candidates.length)
      return { started: false, message: "No bounded SEED road-and-bridge visit could be proposed from this settlement." };
    // A graph is only a proposal. Every trial must still pass the resident's
    // actual decision AND all Simulation final-surface evidence, or fail closed.
    for (const corridor of candidates.slice(0, 4)) {
      // Do not abandon the whole request if time ticked while another corridor
      // was being tried; each attempt validates against the current tick.
      const event = await this.tryBeginSelfDirectedSiteVisit(residentCode, corridor);
      if (event) return {
        started: true,
        message: "The resident chose to set out on a fully verified road-and-bridge journey.",
      };
    }
    return { started: false,
      message: "The resident did not begin this visit; an independent choice or lawful physical route was unavailable." };
  }

  /**
   * Actual site-to-owned-home return. A citizen who has not yet walked all
   * outbound stations cannot reverse, and advice cannot force their homeward
   * choice. Freshly prove reverse bank/bridge, town gate, original departure
   * AND the legally resolved house door on the current final surface.
   */
  private async verifyHomeReturnAt(residentCode: string, tick: number) {
    const journal = this.replaySiteVisitJournal ?? this.siteVisitJournal,
      accepted = journal?.eventFor(residentCode),
      previous = journal?.returnFor(residentCode),
      currentTick = this.tick;
    if (!accepted || previous || !Number.isSafeInteger(tick) ||
        tick <= accepted.decidedTick || tick > currentTick) return null;
    const status = journal!.at(residentCode, tick);
    if (!status || status.status !== "arrived") return null;
    const resident = this.residentByCode(residentCode, tick),
      place = places.find(p => p.id === resident?.settlement);
    if (!resident || !place || !resident.grounded) return null;
    const door = resolvedSettlementHomeDoorFor(place, resident.index);
    if (!door) return null;
    const [{ siteTransportNetwork }, { createTransportWalkingIndex }, {
      prepareResidentTransportReturnJourney, appendResidentReturnToOwnedDoor,
    }] = await Promise.all([
      import("./site-transport-network.ts"),
      import("./transport-walking-route.ts"),
      import("./resident-transport-journey.ts"),
    ]);
    if (!this.restoringSiteVisits && this.tick !== currentTick) return null;
    const roads = new Map(siteTransportNetwork.roadEdges.map(edge => [edge.code, edge])),
      nodes = new Map(siteTransportNetwork.nodes.map(node => [node.code, node])),
      index = createTransportWalkingIndex(siteTransportNetwork),
      siteActor = { ...resident, x: status.x, z: status.z,
        position: { ...sourceToLonLat(status.x, status.z), elevation: finalSurfaceAt(status.x, status.z).surfaceHeight },
        indoors: false, grounded: true, route: "SITE VISIT: reached" },
      decision = { acceptedByResident: true as const, residentCode,
        fromNode: accepted.siteNode, siteNode: accepted.fromNode, decidedTick: tick },
      reversed = prepareResidentTransportReturnJourney(
        siteActor, decision, accepted.journey, accepted.fromNode,
        roads, nodes, index.adjacency, siteTransportNetwork.bridges,
        undefined, undefined, (a, b) => residentLocalTransportSegmentLegal(place, a, b));
    if (!reversed) return null;
    const departure = reversed.stations[reversed.stations.length - 1],
      fromDeparture = { ...resident, x: departure.x, z: departure.z,
        indoors: false, grounded: true, route: "HOME RETURN: local streets" },
      homePath = residentLocalTransportApproach(place, fromDeparture, door);
    if (!homePath) return null;
    const complete = appendResidentReturnToOwnedDoor(reversed, homePath,
      (a, b) => residentLocalTransportSegmentLegal(place, a, b));
    if (!complete) return null;
    return journal?.tryRecordHomeReturn(residentCode, tick, complete, door) ?? null;
  }

  async considerAdvisorHomeReturn(residentCode: string) {
    const saved = this.siteVisitJournal?.eventFor(residentCode);
    if (!saved)
      return { started: false, message: "No accepted site journey exists for this resident." };
    if (this.siteVisitJournal?.returnFor(residentCode))
      return { started: false, message: "This resident already chose a verified homeward journey." };
    if (this.siteVisitJournal?.at(residentCode, this.tick)?.status !== "arrived")
      return { started: false, message: "The resident must physically reach the site before returning." };
    const returned = await this.verifyHomeReturnAt(residentCode, this.tick);
    return returned
      ? { started: true, message: "The resident chose a proven route to their own house door." }
      : { started: false, message: "The resident declined or a real door, street, deck or grade made the return unlawful." };
  }

  /** Canonical versioned event history: rebuild original decisions AND physical
   * journeys at saved Fantasy ticks before any restored actor can move. */
  savedSiteVisitHistory() {
    return { version: 1, seed: WORLD_SEED,
      foundation: "v5", visits: this.siteVisitJournal?.savedVisits() ?? [] };
  }

  /**
   * Why the most recent replay was refused, in plain language. A rejection that
   * only returns `false` cannot be diagnosed by a player or an evidence script.
   */
  lastReplayProblem: string | undefined;

  async restoreSiteVisitHistory(saved: unknown): Promise<boolean> {
    this.lastReplayProblem = undefined;
    const reject = (reason: string) => { this.lastReplayProblem = reason; return false; };
    if (!saved || typeof saved !== "object") return reject("The stored journey history had no readable payload.");
    const input = saved as Record<string, unknown>;
    if (input.version !== 1 || input.seed !== WORLD_SEED ||
        input.foundation !== "v5" || !Array.isArray(input.visits) ||
        input.visits.length > 16)
      return reject("The stored journey history was written for a different world or version.");
    if (this.restoringSiteVisits) return reject("Saved journeys were already being revalidated.");
    const replayTick = this.tick;
    this.restoringSiteVisits = true;
    try {
      const { ResidentSiteVisitJournal } = await import("./resident-transport-events.ts");
      this.replaySiteVisitJournal = new ResidentSiteVisitJournal(
        (code, atTick) => this.residentByCode(code, atTick));
      const seen = new Set<string>();
      for (const raw of input.visits) {
        if (!raw || typeof raw !== "object") return reject("A stored journey record was malformed.");
        const record = raw as Record<string, unknown>;
        if (typeof record.residentCode !== "string" || seen.has(record.residentCode) ||
            typeof record.from !== "string" || typeof record.to !== "string" ||
            !Number.isSafeInteger(record.decidedTick) || (record.decidedTick as number) < 0 ||
            (record.decidedTick as number) > replayTick || !Array.isArray(record.edgeCodes) ||
            record.edgeCodes.length < 2 || record.edgeCodes.length > 12 ||
            !record.edgeCodes.every(code => typeof code === "string" && code.length < 256))
          return reject("A stored journey record had an impossible field (time, place or road list).");
        seen.add(record.residentCode);
        const accepted = await this.verifySiteVisitAt(record.residentCode,
          { from: record.from, to: record.to, edgeCodes: record.edgeCodes },
          record.decidedTick as number);
        if (!accepted)
          return reject(`A stored journey for ${record.residentCode.split("/").slice(-1)[0]} no longer passes the current road, bridge, grade or resident-decision check.`);
        if (record.homeReturnTick !== undefined) {
          if (!Number.isSafeInteger(record.homeReturnTick) ||
              (record.homeReturnTick as number) > replayTick ||
              !await this.verifyHomeReturnAt(record.residentCode, record.homeReturnTick as number))
            return reject("A stored homeward journey no longer passes the door, street or grade check.");
        }
      }
      // Publish once all sixteen-or-fewer original decisions and every
      // homeward segment have been freshly revalidated. Readers, inspectors
      // and workers never see a partially accepted imported journey.
      this.siteVisitJournal = this.replaySiteVisitJournal;
      return true;
    } catch (error) {
      return reject(`Saved journeys could not be revalidated: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      this.replaySiteVisitJournal = undefined;
      this.restoringSiteVisits = false;
    }
  }

  /** Accepted, Simulation-validated travel requires current Fantasy Time projection
   * even when a routine worker snapshot arrives late. No route or actor is created. */
  get acceptedSiteVisitCount() { return this.siteVisitJournal?.count ?? 0; }

  /** Read-only validated departure event; not yet an applied worker-visible trip. */
  preparedSiteVisitFor(residentCode: string) {
    return this.siteVisitJournal?.eventFor(residentCode);
  }

  /** Read-only homeward decision: only Simulation can admit a legal return.
   * Inspecting this immutable evidence cannot command or relocate an actor. */
  preparedHomeReturnFor(residentCode: string) {
    return this.siteVisitJournal?.returnFor(residentCode);
  }

  /** Diagnostic compatibility façade. It materializes one analytical sample only on read. */
  get residents() {
    const result = new Map<string, Resident[]>();
    if (!this.activeCountry) return result;
    const place = countryPlaces.get(this.activeCountry)?.[0];
    if (place) result.set(this.activeCountry, [residentAt(place, 0, this.tick)]);
    return result;
  }

  get stats() {
    const residents = this.activeCountry
      ? countryLogicalPopulation(this.activeCountry)
      : 0;
    return {
      tick: this.tick,
      countries: this.summaries.size,
      liveCountries: this.activeCountry ? 1 : 0,
      residents,
      logicalResidents: residents,
      activeScheduleRecords: 0,
      residentEvaluationsSinceAdvance: this.residentEvaluationsSinceAdvance,
      reconstructionCount: this.reconstructionCount,
      residentIndexBuilds: this.residentIndexBuilds,
      activeResidentIndexes: this.residentIndexes.size,
      query: { ...this.lastQuery },
      coarseCountries: [...this.summaries.values()].filter(
        (state) => state.tier === "coarse",
      ).length,
    };
  }
}
