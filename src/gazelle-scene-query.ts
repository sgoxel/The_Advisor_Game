import { WORLD_FOUNDATION_VERSION, WORLD_SEED } from "./config.ts";
import { GAZELLE_TERRITORY_LEVEL, gazelleCanUseContact, gazelleStateAt, type GazelleHerd } from "./gazelle-herd.ts";
import type { DensityViewGroups } from "./gazelle-worker.ts";
import { canonicalCell, cubeFaceToUnit, greatCircleDistance, unitToLonLat, type LonLat } from "./planet.ts";

export const GAZELLE_VISIBLE_LIMIT = 8;
const VIEW_RADIUS_M = 55, CACHE_LIMIT = 12;
export const gazelleCellAt = (p: LonLat) =>
  canonicalCell(p.lon,p.lat,GAZELLE_TERRITORY_LEVEL,WORLD_SEED,WORLD_FOUNDATION_VERSION);

export function gazelleTerritoriesNear(focus: LonLat) {
  const cell=gazelleCellAt(focus), n=2**cell.level;
  const point=(face: typeof cell.face,u: number,v: number)=>
    unitToLonLat(cubeFaceToUnit(face,2*u/n-1,2*v/n-1));
  const result=new Map([[cell.id,focus]]);
  for (const dv of [-1,0,1]) for (const du of [-1,0,1]) {
    if (!(du||dv)) continue;
    const neighbour=gazelleCellAt(point(cell.face,cell.u+.5+du,cell.v+.5+dv));
    if (result.has(neighbour.id)) continue;
    const {face,u,v}=neighbour, center=point(face,u+.5,v+.5);
    // A small geodesic cap containing all four corners contains the
    // convex spherical cell. Only prune cells certainly out of reach.
    const bound=Math.max(...[[u,v],[u+1,v],[u,v+1],[u+1,v+1]]
      .map(([a,b])=>greatCircleDistance(center,point(face,a,b))));
    if (greatCircleDistance(focus,center)<=bound+VIEW_RADIUS_M+.01) result.set(neighbour.id,center);
  }
  return result;
}

export function createGazelleSceneQuery() {
  const cache=new Map<string,GazelleHerd|null>();
  const extra=new Map<string,DensityViewGroups>();
  let desired: ReadonlyMap<string,LonLat>=new Map();
  return {
    request(focus: LonLat | null) { desired=focus?gazelleTerritoriesNear(focus):new Map(); },
    next() {
      for (const entry of desired) if (!cache.has(entry[0])) return entry;
    },
    known(id: string) { return cache.has(id); },
    remember(id: string,herd: GazelleHerd|null,density?:DensityViewGroups) {
      if(density)extra.set(id,density);else extra.delete(id);
      cache.set(id,herd?.territory===id?herd:null);
      while (cache.size>CACHE_LIMIT) {
        const stale=[...cache.keys()].find(k=>!desired.has(k));
        if (!stale) break;
        cache.delete(stale);extra.delete(stale);
      }
    },
    clear() { cache.clear();extra.clear();desired=new Map(); },
    supplementalRabbits:()=>[...desired.keys()].flatMap(key=>extra.get(key)?.rabbits??[]),
    densityEvidence:()=>[...desired.keys()].flatMap(key=>{const x=extra.get(key);return x?[{key,target:x.target,
      existingWorldGroups:x.existingWorldGroups,actualWorldGroups:x.actualWorldGroups,areaM2:x.areaM2,
      rabbits:x.rabbits.length,gazelles:x.gazelles.length}]:[]}),
    visible(focus: LonLat,tick: number) {
      return [...desired.keys()].flatMap(id=>[...(cache.get(id)?.members??[]),...(extra.get(id)?.gazelles??[])])
        .map(member=>({code:member.code,contactAllowed:gazelleCanUseContact(member),...gazelleStateAt(member,tick)}))
        .map(animal=>({animal,distance:greatCircleDistance(focus,animal.position)}))
        .filter(e=>e.distance<=VIEW_RADIUS_M)
        .sort((a,b)=>a.distance-b.distance||(a.animal.code<b.animal.code?-1:1))
        .slice(0,GAZELLE_VISIBLE_LIMIT).map(e=>e.animal);
    },
  };
}
