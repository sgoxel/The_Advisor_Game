import { greatCircleDistance, sourceToLonLat, wrapSourceX } from "./planet.ts";
import type { ObstaclePoint, ResidentObstacleIndex } from "./resident-obstacles.ts";
import { planTransportRouteCorridorByLeg, sampledCorridorStationFailure } from "./transport-route-corridor.ts";
import { finalSurfaceAt, finalSurfaceLocalSlopeAt } from "./world-core.ts";
import type { FinalSurface } from "./final-surface.ts";
import type { TransportRoadEdge, TransportNode } from "./transport-network.ts";
import type { ValidatedResidentJourney } from "./resident-transport-journey.ts";

type Point = Readonly<{ x: number; z: number }>;
type Edge = Pick<TransportRoadEdge, "code" | "from" | "to" | "centerline" | "surfaceLengthM">;
type Node = Pick<TransportNode, "x" | "z">;
type Adjacency = ReadonlyMap<string, readonly Readonly<{ edge: Edge }>[]>;
type Query = Readonly<{
  journey: ValidatedResidentJourney;
  originalFrom: string;
  blockedRoadCode: string;
  stopDistanceM: number;
  tick: number;
  clearanceM: number;
  overlay: ResidentObstacleIndex;
  project: (point: Point) => ObstaclePoint;
  roads: ReadonlyMap<string, Edge>;
  nodes: ReadonlyMap<string, Node>;
  adjacency: Adjacency;
  sample?: (x: number, z: number) => FinalSurface;
  slope?: (x: number, z: number) => number;
}>;
const MAX_BACKTRACK_M = 120, MAX_NODES = 64, MAX_LINKS = 256,
  MAX_RIGHT_OF_WAY_M = 15_000, MAX_ROUTE_EDGES = 8, MAX_WITNESS_STATIONS = 4096;
const distance = (a: Point, b: Point) =>
  greatCircleDistance(sourceToLonLat(a.x, a.z), sourceToLonLat(b.x, b.z));

function candidateRoads(from: string, to: string, blocked: string, adjacency: Adjacency) {
  const pending = [{ code: from, metres: 0, edgeCodes: [] as readonly string[] }],
    best = new Map([[from, 0]]), visited = new Set<string>();
  let links = 0;
  while (pending.length && visited.size < MAX_NODES) {
    pending.sort((a, b) => a.metres - b.metres || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
    const state = pending.shift()!;
    if (visited.has(state.code) || state.metres !== best.get(state.code)) continue;
    visited.add(state.code);
    if (state.code === to) return state.edgeCodes.length <= MAX_ROUTE_EDGES ? state.edgeCodes : null;
    // This adjacency is canonically sorted by the SEED walking index.
    for (const { edge } of adjacency.get(state.code) ?? []) {
      if (++links > MAX_LINKS) return null;
      const next = edge.from === state.code ? edge.to : edge.to === state.code ? edge.from : null;
      if (!next || edge.code === blocked || visited.has(next)) continue;
      const metres = state.metres + edge.surfaceLengthM;
      if (!(edge.surfaceLengthM > 0 && metres <= MAX_RIGHT_OF_WAY_M) ||
          metres >= (best.get(next) ?? Infinity)) continue;
      best.set(next, metres);
      pending.push({ code: next, metres, edgeCodes: [...state.edgeCodes, edge.code] });
    }
  }
  return null;
}

function lastStationAtOrBefore(metres: readonly number[], target: number) {
  let lo = 0, hi = metres.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (metres[mid] <= target) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

function between(a: Point, b: Point, t: number) {
  return {
    x: wrapSourceX(a.x + wrapSourceX(b.x - a.x) * t),
    z: a.z + (b.z - a.z) * t,
  };
}

/** One fallback from the actual stop: retrace the certified original prefix
 * to the near-side junction, then try a single bounded alternate-road
 * hypothesis. The obstructed edge is excluded only in that private query.
 * No nearest-node chord, mutation of SEED, retry on every frame, or teleport.
 * A refusal leaves the caller's actual stop intact. */
export function planResidentAlternateRoad(query: Query) {
  const { journey, blockedRoadCode, stopDistanceM, roads, nodes, adjacency } = query,
    { stations, cumulativeMetres: metres } = journey;
  if (!(stopDistanceM >= 0 && stopDistanceM < journey.distanceM) || !journey.edgeCodes.includes(blockedRoadCode)) return null;
  let upstream = query.originalFrom;
  for (const code of journey.edgeCodes) {
    if (code === blockedRoadCode) break;
    const edge = roads.get(code);
    if (!edge) return null;
    if (edge.from === upstream) upstream = edge.to;
    else if (edge.to === upstream) upstream = edge.from;
    else return null;
  }
  const node = nodes.get(upstream), edge = roads.get(blockedRoadCode);
  if (!node || !edge || upstream === journey.siteNode || (edge.from !== upstream && edge.to !== upstream)) return null;
  const fromIdx = lastStationAtOrBefore(metres, stopDistanceM),
    endIdx = lastStationAtOrBefore(metres, stopDistanceM - MAX_BACKTRACK_M);
  if (fromIdx < 0 || fromIdx + 1 >= stations.length) return null;
  let upstreamIndex = -1;
  for (let i = fromIdx; i >= Math.max(0, endIdx); i--) {
    if (stopDistanceM - metres[i] > MAX_BACKTRACK_M || fromIdx - i > MAX_WITNESS_STATIONS) break;
    if (distance(stations[i], node) <= .001) { upstreamIndex = i; break; }
  }
  if (upstreamIndex < 0) return null;

  const stop = stopDistanceM === metres[fromIdx] ? stations[fromIdx]
    : between(stations[fromIdx], stations[fromIdx + 1],
      (stopDistanceM - metres[fromIdx]) / (metres[fromIdx + 1] - metres[fromIdx]));
  const projectedStop = query.project(stop),
    ahead = query.project(stations[fromIdx + 1]);
  if (query.overlay.blockingIds(projectedStop, projectedStop, query.tick, query.clearanceM).length ||
      !query.overlay.blockingIds(projectedStop, ahead, query.tick, query.clearanceM).length) return null;
  const retreat = [stop, ...stations.slice(upstreamIndex, fromIdx +
    (stopDistanceM === metres[fromIdx] ? 0 : 1)).reverse()];
  const clear = (a: Point, b: Point) =>
    !query.overlay.blockingIds(query.project(a), query.project(b), query.tick, query.clearanceM).length;
  if (retreat.slice(1).some((p, i) => !clear(retreat[i], p))) return null;

  const edgeCodes = candidateRoads(upstream, journey.siteNode, blockedRoadCode, adjacency);
  if (!edgeCodes) return null;
  const planned = planTransportRouteCorridorByLeg({ from: upstream, to: journey.siteNode, edgeCodes }, roads, nodes, adjacency);
  if (planned.status !== "ready" || planned.stations.length < 2 ||
      planned.stations.length > MAX_WITNESS_STATIONS) return null;
  const head = planned.stations[0], tail = planned.stations[planned.stations.length - 1];
  // Exact joins only: no hidden connector at either end of the alternate.
  if (distance(retreat.at(-1)!, head) > .001 || distance(stations.at(-1)!, tail) > .001) return null;

  const sample = query.sample ?? finalSurfaceAt, slope = query.slope ?? finalSurfaceLocalSlopeAt;
  const sampleRoad = (station: (typeof planned.stations)[number], point: Point) => {
    const surface = sample(point.x, point.z),
      local = surface.traversal === "open" && surface.deckHeight === null ? slope(point.x, point.z) : undefined;
    if (sampledCorridorStationFailure(station, surface, local) || !(surface.groundHeight > .1 || surface.deckHeight !== null))
      return null;
    return surface;
  };
  let previous = sampleRoad(head, head);
  if (!previous) return null;
  for (let i = 1; i < planned.stations.length; i++) {
    const a = planned.stations[i - 1], b = planned.stations[i], mid = between(a, b, .5),
      s = sampleRoad(b, b), m = sampleRoad(b, mid), first = distance(a, mid), second = distance(mid, b);
    if (!s || !m || !clear(a, b) || !(first > 0 && second > 0) ||
        Math.abs(m.surfaceHeight - previous.surfaceHeight) > .08 * first ||
        Math.abs(s.surfaceHeight - m.surfaceHeight) > .08 * second) return null;
    previous = s;
  }

  const points = [...retreat, ...planned.stations.slice(1, -1), stations.at(-1)!],
    cumulativeMetres = [0];
  for (let i = 1; i < points.length; i++) {
    const metres = distance(points[i - 1], points[i]);
    if (!(metres > 0)) return null;
    cumulativeMetres.push(cumulativeMetres[i - 1] + metres);
  }
  return Object.freeze({
    residentCode: journey.residentCode, siteNode: journey.siteNode, upstream,
    edgeCodes: Object.freeze([...edgeCodes]), points: Object.freeze(points.map(p => Object.freeze({ x: p.x, z: p.z }))),
    cumulativeMetres: Object.freeze(cumulativeMetres), distanceM: cumulativeMetres.at(-1)!,
  });
}

export type ResidentAlternateRoadContext = Pick<Query, "originalFrom" | "roads" | "nodes" | "adjacency" | "sample" | "slope">;
