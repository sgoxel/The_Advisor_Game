import { localSecondOfDay } from "./clock.ts";
import type { TerrainClass } from "./climate.ts";
import { canonicalCell, cubeFaceToUnit, enuToPosition, unitToLonLat,
  type CanonicalPosition, type LonLat } from "./planet.ts";

export const GAZELLE_TERRITORY_LEVEL = 11;
const HABITATS = new Set<TerrainClass>(["dryland", "dry-woodland", "grassland"]);
const MAX_SLOPE = Math.tan(20 * Math.PI / 180);
const MIN_HERD = 5, MAX_FIRST_HERD = 8, GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
export type GazelleSite = Readonly<{ terrain: TerrainClass; dryNaturalGround: boolean;
  outsideSettlement: boolean; freshwaterM: number; gradient: number; elevation: number }>;
export type Gazelle = Readonly<{ code: string; position: Readonly<CanonicalPosition>; yaw: number }>;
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

/** One bounded territory query. The lookup point selects a cell, never a spawn position.
 * Every member must have legal ground; a candidate without space for five is rejected. */
export function resolveGazelleHerd(point: LonLat, seed: string, generation: string,
  sample: (point: LonLat) => GazelleSite): GazelleHerd | null {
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
        lat: position.lat, elevation: memberSite.elevation }), yaw: digest(`${id}/YAW`) % 360 }));
    }
    if (members.length >= MIN_HERD) return Object.freeze({ code, territory: cell.id, anchor,
      members: Object.freeze(members) });
  }
  return null;
}

/** Camera-independent first slice. Travel and flee still need lawful routes. */
export function gazelleStateAt(member: Gazelle, tick: number) {
  if (!Number.isSafeInteger(tick) || tick < 0) throw new RangeError("Expected a non-negative Fantasy tick");
  const second = localSecondOfDay(tick, member.position.lon), stagger = digest(`${member.code}/GRAZE`) % 420;
  const active = (second >= 5 * 3600 && second < 9 * 3600) || (second >= 16 * 3600 && second < 20 * 3600);
  return { position: member.position, yaw: member.yaw,
    action: active && (second + stagger) % 420 < 300 ? "graze" as const : "rest" as const };
}
