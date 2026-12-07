import type { AssetMesh } from "./asset-meshes.ts";
import { WORLD_FOUNDATION_VERSION, WORLD_SEED } from "./config.ts";
import { canonicalCell, cubeFaceToUnit, greatCircleDistance, unitToLonLat, type LonLat } from "./planet.ts";
import { RABBIT_TERRITORY_LEVEL, type RabbitWarren } from "./rabbit-warren.ts";

import type { RabbitEntrance } from "./rabbit-warren-entrance.ts";

const radiusM = 90;
export const RABBIT_VISIBLE_LIMIT = 24;
const cacheLimit = 48;

const cellAt = (point: LonLat) =>
  canonicalCell(point.lon, point.lat, RABBIT_TERRITORY_LEVEL, WORLD_SEED, WORLD_FOUNDATION_VERSION);

/** Schedule at most nine canonical territories. Points outside the face may
 * cross a cube seam; recover their true cells through the same spherical map. */
export function rabbitTerritoriesNear(point: LonLat): ReadonlyMap<string, LonLat> {
  const cell = cellAt(point), n = 2 ** cell.level;
  const result = new Map([[cell.id, point]]);
  for (const dz of [-1, 0, 1]) for (const dx of [-1, 0, 1]) {
    if (dx === 0 && dz === 0) continue;
    const p = unitToLonLat(cubeFaceToUnit(cell.face, 2 * ((cell.u + .5 + dx) / n) - 1,
      2 * ((cell.v + .5 + dz) / n) - 1));
    const id = cellAt(p).id;
    if (!result.has(id)) result.set(id, p);
  }
  return result;
}

type SceneWarren = RabbitWarren & { entrance?: RabbitEntrance; entranceMesh?: AssetMesh };

export function createRabbitSceneQuery(resolve: (p: LonLat) => SceneWarren | null,
  schedule: (run: () => void) => void) {
  const cache = new Map<string, SceneWarren | null>();
  let pending = false, requested: ReadonlyMap<string, LonLat> = new Map(), version = 0;
  function step() {
    if (pending || [...requested.keys()].every(id => cache.has(id))) return;
    pending = true;
    schedule(() => {
      const next = [...requested].find(([id]) => !cache.has(id));
      try {
        if (!next) return;
        const [id, point] = next, result = resolve(point);
        cache.set(id, result?.territory === id ? result : null);
        while (cache.size > cacheLimit) cache.delete(cache.keys().next().value!);
      } finally {
        pending = false;
        version++;
      }
    });
  }
  return {
    get revision() { return version; },
    request(focus: LonLat | null) { requested = focus ? rabbitTerritoriesNear(focus) : new Map(); },
    step,
    entrances(focus: LonLat) {
      return [...requested.keys()].flatMap(id => {
        const entry = cache.get(id);
        const entrance = entry?.entrance, mesh = entry?.entranceMesh;
        return entrance && mesh && greatCircleDistance(focus, entrance.mouth) <= radiusM ? [{ entrance, mesh }] : [];
      });
    },
    visible(focus: LonLat) {
      return [...requested.keys()].flatMap(id => {
        const warren = cache.get(id);
        // Canonical membership does not switch back to the former anchors
        // when the common entrance is outside the current view radius.
        return warren && !(warren.entrance && warren.entranceMesh) ? warren.rabbits : [];
      })
        .map(rabbit => ({ rabbit, distance: greatCircleDistance(focus, rabbit.position) }))
        .filter(result => result.distance <= radiusM)
        .sort((a, b) => a.distance - b.distance || (a.rabbit.code < b.rabbit.code ? -1 : 1))
        .slice(0, RABBIT_VISIBLE_LIMIT).map(result => result.rabbit);
    },
  };
}
