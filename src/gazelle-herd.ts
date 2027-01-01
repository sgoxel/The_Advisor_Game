import { localSecondOfDay } from "./clock.ts";
import {livingWindowPhase} from "./living-schedule-window.ts";
import type { TerrainClass } from "./climate.ts";
import { canonicalCell, cubeFaceToUnit, enuToPosition, greatCircleDistance, unitToLonLat,
  type CanonicalPosition, type LonLat } from "./planet.ts";

export const GAZELLE_TERRITORY_LEVEL = 11;
export const GAZELLE_FOOTPRINT_M = .90;
type GazelleLegCheck = (a: LonLat, b: LonLat) => boolean;
const HABITATS = new Set<TerrainClass>(["dryland", "dry-woodland", "grassland"]);
const MAX_SLOPE = Math.tan(20 * Math.PI / 180);
const MIN_HERD = 5, MAX_FIRST_HERD = 8, GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
export type GazelleSite = Readonly<{ terrain: TerrainClass; dryNaturalGround: boolean;
  outsideSettlement: boolean; freshwaterM: number; gradient: number; elevation: number }>;
export const GAZELLE_NATIVE_WALK_SECONDS = 4;
const WALK_KNOTS = 6, WALK_SECONDS = GAZELLE_NATIVE_WALK_SECONDS, FEED_SECONDS = 300, CYCLE_SECONDS = 420;
const CENTRE_CLEARANCE_M = 1.6;
type ForageWalk = Readonly<{ east: number; north: number; yaw: number; heights: readonly number[]; maxGrade: number }>;
export type Gazelle = Readonly<{ code: string; position: Readonly<CanonicalPosition>; yaw: number; groundGrade?: number;
  forageWalk?: ForageWalk }>;
export type GazelleHerd = Readonly<{ code: string; territory: string;
  anchor: Readonly<CanonicalPosition>; members: readonly Gazelle[] }>;

function digest(value: string) {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) h = Math.imul(h ^ value.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function isGazelleHabitat(site: GazelleSite) {
  return HABITATS.has(site.terrain) && site.dryNaturalGround && site.outsideSettlement &&
    Number.isFinite(site.freshwaterM) && site.freshwaterM >= 0 && site.freshwaterM <= 400 &&
    Number.isFinite(site.gradient) && site.gradient >= 0 && site.gradient <= MAX_SLOPE &&
    Number.isFinite(site.elevation);
}

/** Short exclusive out-and-back lanes. Disjoint movement discs keep the
 * same herd separated even when one member is offscreen or on its return leg. */
function forageWalkFor(member: Gazelle, group: readonly Gazelle[], cell: ReturnType<typeof canonicalCell>,
  seed: string, generation: string, sample: (point: LonLat) => GazelleSite, legIsSafe: GazelleLegCheck): ForageWalk | undefined {
  const closest = Math.min(...group.filter(m => m !== member).map(m => greatCircleDistance(m.position, member.position))),
    radius = Math.min(1.5, (closest - CENTRE_CLEARANCE_M - .01) / 2);
  if (radius < .55) return;
  const degrees = digest(`${member.code}/FORAGE_WALK`) % 360, angle = degrees * Math.PI / 180,
    east = radius * Math.sin(angle), north = radius * Math.cos(angle),
    heights = [member.position.elevation];
  let prior: LonLat = member.position, maxGrade = member.groundGrade ?? Infinity;
  for (let i = 1; i <= WALK_KNOTS; i++) {
    const point = enuToPosition({east:east*i/WALK_KNOTS,north:north*i/WALK_KNOTS,up:0},member.position);
    if (canonicalCell(point.lon, point.lat, cell.level, seed, generation).id !== cell.id) return;
    if (!legIsSafe(prior, point)) return;
    const site = sample(point);
    if (!isGazelleHabitat(site) || Math.abs(site.elevation - heights[i-1]) > MAX_SLOPE * radius / WALK_KNOTS) return;
    maxGrade = Math.max(maxGrade,site.gradient);
    heights.push(site.elevation);
    prior = point;
  }
  // Render/world +Z is south. +90 degrees faces east.
  return Object.freeze({east,north,yaw:(540-degrees)%360,heights:Object.freeze(heights),maxGrade});
}

/** One bounded territory query. The lookup point selects a cell, never a spawn position.
 * Every member must have legal ground; a candidate without space for five is rejected. */
export function resolveGazelleHerd(point: LonLat, seed: string, generation: string,
  sample: (point: LonLat) => GazelleSite, legIsSafe: GazelleLegCheck = () => true): GazelleHerd | null {
  const cell = canonicalCell(point.lon, point.lat, GAZELLE_TERRITORY_LEVEL, seed, generation),
    code = `${cell.id}/WILD/gazelles/HERD/0`, size = 2 ** cell.level,
    fractions = [.25, .50, .75],
    desired = MIN_HERD + digest(`${code}/COUNT`) % (MAX_FIRST_HERD - MIN_HERD + 1),
    candidates = fractions.flatMap((v, row) => fractions.map((u, col) => {
      const p = unitToLonLat(cubeFaceToUnit(cell.face, 2 * (cell.u + u) / size - 1, 2 * (cell.v + v) / size - 1));
      return { p, slot: 3 * row + col, site: sample(p) };
    })).filter(({site}) => isGazelleHabitat(site))
      .sort((a, b) => a.site.freshwaterM - b.site.freshwaterM || a.site.gradient - b.site.gradient ||
        digest(`${code}/ANCHOR/${a.slot}`) - digest(`${code}/ANCHOR/${b.slot}`) || a.slot - b.slot);
  for (const {p, site} of candidates) {
    const anchor = Object.freeze({ ...p, elevation: site.elevation }), members: Gazelle[] = [],
      direction = (digest(`${code}/ORIENTATION`) % 360) * Math.PI / 180;
    for (let i = 0; i < 12 && members.length < desired; i++) {
      const angle = direction + GOLDEN_ANGLE * i, radius = 3 * Math.sqrt(i),
        position = enuToPosition({ east: radius * Math.sin(angle), north: radius * Math.cos(angle), up: 0 }, anchor);
      if (canonicalCell(position.lon, position.lat, cell.level, seed, generation).id !== cell.id) continue;
      const memberSite = sample(position);
      if (!isGazelleHabitat(memberSite)) continue;
      const id = `${code}/${i}`;
      members.push(Object.freeze({ code: id, position: Object.freeze({ lon: position.lon,
        lat: position.lat, elevation: memberSite.elevation }), groundGrade:memberSite.gradient, yaw: digest(`${id}/YAW`) % 360 }));
    }
    if (members.length >= MIN_HERD) return Object.freeze({ code, territory: cell.id, anchor,
      members: Object.freeze(members.map(member => {
        const forageWalk = forageWalkFor(member,members,cell,seed,generation,sample,legIsSafe);
        return forageWalk ? Object.freeze({...member,forageWalk}) : member;
      })) });
  }
  return null;
}

/** A cheap horizontal contact cue is only safe on verified near-level ground.
 * If any sampled point along a forage lane is steep, omit it for this member. */
export function gazelleCanUseContact(member: Gazelle) {
  const grade=Math.max(member.groundGrade??Infinity,member.forageWalk?.maxGrade??0);
  return Number.isFinite(grade) && grade>=0 && grade<=.02;
}

type GazelleAction = "walk" | "graze" | "rest";
type GazelleIntent = Readonly<{portion:number; destination:0|1; action:GazelleAction; yaw:number; onLane:boolean}>;

/** Fantasy time chooses an intent, not a physical arrival for focused movers. */
export function gazelleForageIntentAt(member:Gazelle, tick:number):GazelleIntent {
  if (!Number.isSafeInteger(tick) || tick < 0) throw new RangeError("Expected a non-negative Fantasy tick");
  const second = localSecondOfDay(tick, member.position.lon), stagger = digest(`${member.code}/GRAZE`) % CYCLE_SECONDS,
    start = second < 9 * 3600 ? 5 * 3600 : 16 * 3600, end = start + 4 * 3600, active = second >= start && second < end;
  const atBase = {portion:0,destination:0 as const,onLane:false,yaw:member.yaw,
    action: active && (second + stagger) % CYCLE_SECONDS < FEED_SECONDS ? "graze" as const : "rest" as const};
  const route = member.forageWalk, elapsed = second - start - stagger;
  if (!route || !active || elapsed < 0) return atBase;
  const phase = elapsed % CYCLE_SECONDS;
  if (second - phase + FEED_SECONDS + WALK_SECONDS > end || phase >= FEED_SECONDS + WALK_SECONDS) return atBase;
  const window=livingWindowPhase(phase,WALK_SECONDS,FEED_SECONDS-WALK_SECONDS);
  const outbound=window==="outbound",inbound=window==="returning";
  const portion = outbound ? phase / WALK_SECONDS : inbound ? (FEED_SECONDS + WALK_SECONDS - phase) / WALK_SECONDS : 1;
  return {portion,destination:inbound?0:1,onLane:true,
    yaw:inbound ? (route.yaw+180)%360 : route.yaw, action:outbound || inbound ? "walk" : "graze"};
}

/** Ground projection uses only the certified lane and its terrain samples. */
export function gazelleAtLanePortion(member:Gazelle, portion:number, yaw:number, action:GazelleAction) {
  const route=member.forageWalk;
  if(!route) return {position:member.position,yaw,action};
  const point = enuToPosition({east:route.east*portion,north:route.north*portion,up:0},member.position),
    index = Math.min(WALK_KNOTS - 1,Math.floor(portion * WALK_KNOTS)), t = portion * WALK_KNOTS - index;
  return {position:{lon:point.lon,lat:point.lat,elevation:route.heights[index]*(1-t)+route.heights[index+1]*t},yaw,action};
}

/** Native state remains independent of camera, frame rate and read order. */
export function gazelleStateAt(member: Gazelle, tick: number) {
  const intent=gazelleForageIntentAt(member,tick);
  return intent.onLane?gazelleAtLanePortion(member,intent.portion,intent.yaw,intent.action)
    :{position:member.position,yaw:intent.yaw,action:intent.action};
}
