import { WORLD_FOUNDATION_VERSION, WORLD_SEED } from "./config.ts";
import { canonicalCell, cubeFaceToUnit, greatCircleDistance, unitToLonLat, type LonLat } from "./planet.ts";
import {rabbitForageStateAt,hasRabbitForageCertificates} from "./rabbit-forage-state.ts";
import { RABBIT_TERRITORY_LEVEL, type Rabbit, type RabbitWarren } from "./rabbit-warren.ts";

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

export function createRabbitSceneQuery(resolve: (p: LonLat) => RabbitWarren | null,
  schedule: (run: () => void) => void) {
  const cache = new Map<string, RabbitWarren | null>();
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
  const warrens=()=>[...requested.keys()].flatMap(id=>{const w=cache.get(id);return w?[w]:[];});
  const members=()=>warrens().flatMap(w=>w.rabbits);
  return {
    members,warrens,
    get revision() { return version; },
    request(focus: LonLat | null) { requested = focus ? rabbitTerritoriesNear(focus) : new Map(); },
    step,
    get routesCertified(){return hasRabbitForageCertificates},
    visibleAt(focus:LonLat,tick:number,state?:(rabbit:Rabbit)=>ReturnType<typeof rabbitForageStateAt>,admit?:(rabbit:Rabbit)=>boolean) {
      return members().filter(rabbit=>!admit||admit(rabbit))
        .map(rabbit=>state?.(rabbit)??rabbitForageStateAt(rabbit,tick))
        .map(rabbit=>({rabbit,distance:greatCircleDistance(focus,rabbit.position)}))
        .filter(result=>result.distance<=radiusM)
        .sort((a,b)=>a.distance-b.distance||(a.rabbit.code<b.rabbit.code?-1:1))
        .slice(0,RABBIT_VISIBLE_LIMIT).map(result=>result.rabbit);
    },
    visible(focus: LonLat) {
      return [...requested.keys()].flatMap(id => cache.get(id)?.rabbits ?? [])
        .map(rabbit => ({ rabbit, distance: greatCircleDistance(focus, rabbit.position) }))
        .filter(result => result.distance <= radiusM)
        .sort((a, b) => a.distance - b.distance || (a.rabbit.code < b.rabbit.code ? -1 : 1))
        .slice(0, RABBIT_VISIBLE_LIMIT).map(result => result.rabbit);
    },
  };
}
