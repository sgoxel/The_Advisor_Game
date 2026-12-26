import {climateSampleAt} from "./climate.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M,lonLatToSource,sourceToLonLat,greatCircleDistance,type CanonicalPosition} from "./planet.ts";
import {finalSurfaceAt,outsideIntercityWildlifeExclusion,wildlifeLegOutsideIntercityRoad} from "./world-core.ts";
import type {LocalRenderFrame} from "./render-frame.ts";
import type {InspectionCollision,InspectionPose,InspectionGround} from "./inspection-locomotion.ts";
import {WILDLIFE_REACTION_PROFILES,type WildlifeReactionContext,type WildlifeSpecies} from "./wildlife-player-proximity.ts";
/** Only current grounded, outdoor FPS can provide a proximity contact context.
 * Geometry, wetness and current upload-serial completeness remain native. */
export function wildlifeNativeProximity(frame:LocalRenderFrame,world:InspectionCollision&{portalSurfacePoint?:(x:number,z:number)=>InspectionGround|undefined},pose:InspectionPose):WildlifeReactionContext|undefined{
 if(!pose.grounded)return;
 const source=frame.renderToSource(pose.feet.x/M,pose.feet.z/M),player={...sourceToLonLat(source.x,source.z),elevation:pose.feet.y};
 const toLocal=(p:CanonicalPosition)=>{const s=lonLatToSource(p.lon,p.lat),q=frame.sourceToRender(s.x,s.z);return {source:s,x:q.x*M,z:q.z*M,y:p.elevation};};
 /** At an exact native Float32 tile join, the owner's single mathematical
  * ray may fall between faces. Retain the full nine-point body footprint;
  * only a missing seam point may be certified by four actual surrounding
  * native rays within 1 cm, with mutually consistent heights. Unknown,
  * non-seam or blocked geometry remains fail-closed. The original body
  * centre is unchanged, and the ordinary swept native clearance still
  * requires all current neighbour serials. */
 function floor(p:ReturnType<typeof toLocal>,radius:number){
  const central=world.ground(p.x,p.z,radius);if(central)return central;
  if(!world.portalSurfacePoint)return;
  const nearSeam=(v:number)=>Math.abs(v-Math.round(v/2)*2)<.0002;
  function point(x:number,z:number):InspectionGround|undefined{
   const native=world.portalSurfacePoint!(x,z);if(native)return native;
   const s=frame.renderToSource(x/M,z/M);if(!nearSeam(s.x)&&!nearSeam(s.z))return;
   const delta=.01,others=[[-delta,-delta],[-delta,delta],[delta,-delta],[delta,delta]].map(([dx,dz])=>world.portalSurfacePoint!(x+dx,z+dz));
   if(others.some(q=>!q?.walkable||!Number.isFinite(q.heightM)||!Number.isFinite(q.slope)))return;
   const values=others.map(q=>q!.heightM),top=Math.max(...values);if(top-Math.min(...values)>.012)return;
   return {heightM:top,slope:Math.max(...others.map(q=>q!.slope)),walkable:true};
  }
  const center=point(p.x,p.z);if(!center?.walkable)return;let slope=center.slope;
  for(const dx of [-radius,0,radius])for(const dz of [-radius,0,radius]){const q=point(p.x+dx,p.z+dz);if(!q?.walkable||!Number.isFinite(q.heightM)||!Number.isFinite(q.slope))return;slope=Math.max(slope,q.slope);}
  return {heightM:center.heightM,slope,walkable:true};
 }
 function step(species:WildlifeSpecies,from:CanonicalPosition,to:CanonicalPosition):CanonicalPosition|undefined{
  const cfg=WILDLIFE_REACTION_PROFILES[species],a=toLocal(from),b=toLocal(to),distance=greatCircleDistance(from,to);
  if(distance>.205||distance<=0)return;
  const legal=(p:{x:number;z:number})=>{const s=finalSurfaceAt(p.x,p.z);if(!s.walkable||s.water.kind!=="none"||s.deckHeight!==null||s.reservedUse!==null||s.groundMaterialOwnerId!==null||!outsideIntercityWildlifeExclusion(p.x,p.z,cfg.radiusM))return false;
    const terrain=climateSampleAt(sourceToLonLat(p.x,p.z),s.surfaceHeight).terrainClass;
    return species==="wolf"?["temperate-forest","conifer-forest","dry-woodland","grassland","highland"].includes(terrain):species==="rabbit"?["meadow","temperate-forest","grassland","dry-woodland"].includes(terrain):["dryland","dry-woodland","grassland"].includes(terrain);};
  if(!legal(a.source)||!legal(b.source)||!wildlifeLegOutsideIntercityRoad(a.source,b.source,cfg.radiusM))return;
  const ga=floor(a,cfg.radiusM),gb=floor(b,cfg.radiusM);
  if(!ga?.walkable||!gb?.walkable||![ga.heightM,gb.heightM,ga.slope,gb.slope].every(Number.isFinite)||ga.slope>cfg.grade||gb.slope>cfg.grade||Math.abs(ga.heightM-from.elevation)>.12||Math.abs(gb.heightM-ga.heightM)>.04+cfg.grade*distance)return;
  if(world.clear({...a,y:ga.heightM},{...b,y:gb.heightM},{radiusM:cfg.radiusM,heightM:cfg.heightM})!==true)return;
  return {...to,elevation:gb.heightM};
 }
 return {player,step,contact:(species,from,to)=>{
  const cfg=WILDLIFE_REACTION_PROFILES[species],a=toLocal(from),b=toLocal(to);
  if(species!=="wolf"||greatCircleDistance(from,to)>cfg.reachM+.001||Math.abs(a.y-b.y)>.45)return false;
  const ga=floor(a,cfg.radiusM),gb=floor(b,.26);
  if(!ga?.walkable||!gb?.walkable||Math.abs(ga.heightM-a.y)>.12||Math.abs(gb.heightM-b.y)>.12)return false;
  return world.clear({...a,y:ga.heightM},{...b,y:gb.heightM},{radiusM:cfg.radiusM,heightM:cfg.heightM})===true;
 }};
}
