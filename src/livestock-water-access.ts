import { greatCircleDistance, type CanonicalPosition } from "./planet.ts";

export const LIVESTOCK_WATER_LIMIT_M = Object.freeze({ horse: 200, goat: 180, sheep: 160 });
export type LivestockWaterSpecies = keyof typeof LIVESTOCK_WATER_LIMIT_M;
export type LivestockWaterSource = Readonly<{ id: string; kind: "lake" | "river" | "well"; approach: CanonicalPosition }>;
export type LivestockWaterRoute = Readonly<{ source: LivestockWaterSource; path: readonly CanonicalPosition[] }>;
export type LivestockWaterAccess = Readonly<{
  sourceId: string; kind: LivestockWaterSource["kind"]; origin: CanonicalPosition; distanceM: number;
}>;
export type LivestockWaterCertificate = (a: CanonicalPosition, b: CanonicalPosition, footprintM: number) => boolean;
export type LivestockWaterFor = (origin: CanonicalPosition) => LivestockWaterAccess | null;
const bounds = { candidates: 8, points: 129, segmentM: 25 };
const footprints = { horse: .8, goat: .45, sheep: .45 };
const valid = (p: CanonicalPosition) => Number.isFinite(p.lon) && Math.abs(p.lon) <= Math.PI
  && Number.isFinite(p.lat) && Math.abs(p.lat) < Math.PI / 2 && Number.isFinite(p.elevation);
const same = (a: CanonicalPosition, b: CanonicalPosition) => a.lon === b.lon && a.lat === b.lat && a.elevation === b.elevation;

/** Consume supplied surveyed routes only. The certificate must cover the
 * entire dry corridor; it may not treat endpoint clearance as sufficient. */
export function resolveLivestockWaterAccess(
  species: LivestockWaterSpecies, origin: CanonicalPosition, routes: readonly LivestockWaterRoute[],
  certifies: LivestockWaterCertificate | null,
): LivestockWaterAccess | null {
  if (!certifies || !valid(origin) || routes.length > bounds.candidates) return null;
  const limit = LIVESTOCK_WATER_LIMIT_M[species], choices: LivestockWaterAccess[] = [];
  const ids = new Set<string>();
  for (const { source, path } of routes) {
    if (!source.id || ids.has(source.id)) return null; // no ambiguous source record
    ids.add(source.id);
    if (!valid(source.approach) || path.length < 2 || path.length > bounds.points
      || !path.every(valid) || !same(path[0],origin) || !same(path.at(-1)!,source.approach)) continue;
    let distanceM = 0, good = true;
    for (let i=1;i<path.length;i++) {
      const a=path[i-1], b=path[i], span=greatCircleDistance(a,b);
      const step=Math.hypot(span,b.elevation-a.elevation);
      distanceM+=step;
      if (!(step>0 && step<=bounds.segmentM) || !(distanceM<=limit)
        || !certifies(a,b,footprints[species])) {good=false;break;}
    }
    if (good) choices.push(Object.freeze({ sourceId: source.id, kind: source.kind,
      origin: Object.freeze({...origin}), distanceM }));
  }
  choices.sort((a,b)=>a.distanceM-b.distanceM || (a.sourceId<b.sourceId?-1:a.sourceId>b.sourceId?1:0));
  return choices[0] ?? null;
}

export function livestockWaterDistance(origin: CanonicalPosition, access: LivestockWaterAccess | null) {
  return access && same(origin,access.origin) ? access.distanceM : Infinity;
}
