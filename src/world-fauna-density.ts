import { WORLD_FOUNDATION_VERSION, WORLD_SEED } from "./config.ts";
import { resolveFaunaDensityCell, type DensityCellIndex, type LegacyFaunaGroup } from "./fauna-density-owner.ts";
import { resolveDensitySpeciesGroup, type DensitySpeciesGroup } from "./fauna-density-groups.ts";
import { places } from "./geography.ts";
import { macroLakes } from "./macro-geography.ts";
import {
  CANONICAL_PLANET_RADIUS, canonicalCell, cubeFaceToUnit, greatCircleDistance, unitToLonLat,
  type CubeCell, type LonLat,
} from "./planet.ts";
import { seededGazelleHerdAt } from "./world-gazelles.ts";
import { seededRabbitWarrenAt } from "./world-rabbit-warrens.ts";
import { seededPigeonFlockForSettlement } from "./world-settlement-pigeons.ts";
import { seededWildDuckRaftForLake } from "./world-wild-ducks.ts";
import { seededWildFrogChorusForLake } from "./world-wild-frogs.ts";

const seed=WORLD_SEED, foundation=WORLD_FOUNDATION_VERSION;
const CACHED_LEGACY=48;
const terrestrial=new Map<string,readonly LegacyFaunaGroup[]>();
const cellAt=(p:LonLat,level:number)=>canonicalCell(p.lon,p.lat,level,seed,foundation);
const point=(cell:DensityCellIndex,u:number,v:number)=>
  unitToLonLat(cubeFaceToUnit(cell.face, 2*u/2**cell.level-1, 2*v/2**cell.level-1));
const centre=(cell:DensityCellIndex)=>point(cell,cell.u+.5,cell.v+.5);
function regionRadius(c:CubeCell,p:LonLat){
  return Math.max(...[[c.u,c.v],[c.u+1,c.v],[c.u,c.v+1],[c.u+1,c.v+1]]
    .map(([u,v])=>greatCircleDistance(p,point(c,u,v))));
}
function localTerrestrial(cell:CubeCell) {
  const known=terrestrial.get(cell.id);
  if(known)return known;
  const groups:LegacyFaunaGroup[]=[];
  const herd=seededGazelleHerdAt(centre(cell));
  if(herd)groups.push({ id:herd.code,anchor:herd.anchor,
    footprints:herd.members.map(m=>({position:m.position,radiusM:2.45})) });
  for(const dv of [0,1])for(const du of [0,1]){
    const warren=seededRabbitWarrenAt(point(cell,cell.u+(du+.5)/2,cell.v+(dv+.5)/2));
    if(warren?.rabbits.length)groups.push({id:warren.code,anchor:warren.rabbits[0].position,
      footprints:warren.rabbits.map(r=>({position:r.position,radiusM:8.25}))});
  }
  terrestrial.set(cell.id,groups);
  if(terrestrial.size>CACHED_LEGACY)terrestrial.delete(terrestrial.keys().next().value!);
  return groups;
}

/** The bounded, canonical neighbour ring is for prior actors' footprints,
 * not to look for an alternative when this owner is unsuitable. */
function legacyFor(cell:CubeCell):readonly LegacyFaunaGroup[] {
  const p=centre(cell), reach=regionRadius(cell,p)+95;
  const adjacent=new Map<string,CubeCell>();
  for(const dv of [-1,0,1])for(const du of [-1,0,1]){
    const next=cellAt(point(cell,cell.u+.5+du,cell.v+.5+dv),cell.level);
    adjacent.set(next.id,next);
  }
  const groups=[...adjacent.values()].flatMap(localTerrestrial);
  const close=(position:LonLat)=>greatCircleDistance(p,position)<=reach;
  for(const place of places){
    if(greatCircleDistance(p,place.canonicalPosition)>reach+1600)continue;
    const flock=seededPigeonFlockForSettlement(place);
    if(flock&&close(flock.roost.origin))groups.push({id:flock.code,anchor:flock.roost.origin,
      footprints:[{position:flock.roost.origin,radiusM:18}]});
  }
  for(const lake of macroLakes){
    const bound=lake.radiusRad*Math.max(1,lake.aspect)*1.8*CANONICAL_PLANET_RADIUS;
    if(greatCircleDistance(p,lake.center)>bound+reach)continue;
    const raft=seededWildDuckRaftForLake(lake.code);
    if(raft&&close(raft.shore))groups.push({id:raft.code,anchor:raft.shore,footprints:[{position:raft.shore,radiusM:35}]});
    const chorus=seededWildFrogChorusForLake(lake.code);
    if(chorus&&close(chorus.shore))groups.push({id:chorus.code,anchor:chorus.shore,footprints:[{position:chorus.shore,radiusM:18}]});
  }
  return groups;
}
/** Supplements ordinary dry-land groups. Other species retain their native
 * quotas. Dogs and certified wolves are separate campaign authority, not
 * manufactured or auto-multiplied by this static wild-territory planner. */
export function worldFaunaDensityAt(cell:CubeCell) {
  return resolveFaunaDensityCell<DensitySpeciesGroup["group"]>(seed,foundation,cell,legacyFor(cell),candidate=>{
    const slot={groupId:candidate.id,position:candidate.anchor,territory:candidate.cell.id};
    return candidate.slot%3===0 ? (resolveDensitySpeciesGroup(slot,"gazelle")??resolveDensitySpeciesGroup(slot,"rabbit"))
      : (resolveDensitySpeciesGroup(slot,"rabbit")??resolveDensitySpeciesGroup(slot,"gazelle"));
  });
}
