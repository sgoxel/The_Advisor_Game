import {swampReleaseTile,swampReleaseWeight} from "./forest-biome-release.ts";
import {climateSampleAt,type ClimateSample,type RGB} from "./climate.ts";
import type {FinalSurface} from "./final-surface.ts";
import {forestCoverForTile} from "./forest-cover.ts";
import {canonicalForestDressingTile} from "./forest-dressing-halo.ts";
import {forestTextureFor} from "./forest-texture.ts";
import {drainageSegmentsInBounds,naturalSurfaceAt,type DrainageSegment} from "./hydrology.ts";
import {sourceToLonLat,wrapSourceX,SOURCE_PRESENTATION_POLE_DISTANCE} from "./planet.ts";
import {finalSurfaceAt,finalSurfaceLocalSlopeAt,WORLD_SEED,type Tile} from "./world.ts";

/** WP-S010-005-055. A swamp is a *presentation/placement theme*, not a new
 * hydrology authority. Existing land, water, road, deck and contact owners win.
 * A fine native tile is evaluated once per streamed receipt, never per frame. */
export const SWAMP_TILE_PROBE_LIMIT=9;
export const SWAMP_DRAINAGE_CANDIDATE_LIMIT=64;
const MAX_FRESHWATER_DISTANCE_SOURCE=20;
const NATURAL_GROUND=new Set(["Meadow","Island meadow","Woodland","Riverbank"]);
const smooth=(a:number,b:number,x:number)=>{
  const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);
};
export type SwampGround=Pick<FinalSurface,"walkable"|"water"|"traversal"|"deckHeight"|"groundHeight"|
  "material"|"groundMaterial"|"groundMaterialOwnerId"|"reservedUse"|"vegetationDensityScale">;
export type SwampWetEvidence=Readonly<{
  ground:SwampGround; climate:Pick<ClimateSample,"moisture"|"temperatureC"|"forestFamily"|"frozen"|"ruggedness">;
  standDensity:number; slope:number; bankEdgeSource:number; floodStageY:number;
}>;
export function permitsSwampGround(s:SwampGround):boolean {
  return s.walkable&&s.water.kind==="none"&&s.deckHeight===null&&s.traversal==="open"&&
    s.reservedUse===null&&s.groundMaterialOwnerId===null&&NATURAL_GROUND.has(s.material)&&
    NATURAL_GROUND.has(s.groundMaterial)&&s.vegetationDensityScale>=.60&&Number.isFinite(s.groundHeight);
}
/** Wetness uses actual flood stage and native local grade rather than simply
 * tropical colour, distance to water or a randomly selected forest tile.
 * Smooth edges permit dry pockets and a continuous river-bank ecotone. */
export function swampWetness(e:SwampWetEvidence):number {
  const {ground:g,climate:c,slope,standDensity,bankEdgeSource,floodStageY}=e;
  if(!permitsSwampGround(g)||c.frozen||!c.forestFamily||c.forestFamily==="warm-dry-woodland"||
    ![c.moisture,c.temperatureC,c.ruggedness,slope,standDensity,bankEdgeSource,floodStageY].every(Number.isFinite)||
    slope<0||bankEdgeSource<0||c.temperatureC<0||c.moisture<.54)return 0;
  const above=g.groundHeight-floodStageY;
  if(above<=.04)return 0; // Do not pretend dry-authority terrain below water stage is traversable swamp.
  return Math.min(
    smooth(.54,.62,c.moisture),1-smooth(.025,.12,slope),
    1-smooth(2,5.6,above),1-smooth(5,16,bankEdgeSource),
    1-smooth(65,105,g.groundHeight),1-smooth(.2,.5,c.ruggedness),
    smooth(.18,.55,standDensity),smooth(.6,.85,g.vegetationDensityScale),
  );
}
type Bank=Readonly<{code:string;catchment:string;distance:number;edgeSource:number;stageY:number}>;
function closestBank(x:number,z:number,catchment:string,expectedDistance:number,segments:readonly DrainageSegment[]):Bank|undefined {
  if(segments.length>SWAMP_DRAINAGE_CANDIDATE_LIMIT)return;
  let best:Bank|undefined;
  for(const s of segments){
    const owner=s.code.split("/MAIN/")[0].split("/TRIBUTARY/")[0];
    if(owner!==catchment)continue;
    const dx=wrapSourceX(s.bx-s.ax),dz=s.bz-s.az,qx=wrapSourceX(x-s.ax),qz=z-s.az,len2=dx*dx+dz*dz;
    if(len2<=0)continue;
    const t=Math.max(0,Math.min(1,(qx*dx+qz*dz)/len2)),distance=Math.hypot(qx-dx*t,qz-dz*t);
    const candidate={code:s.code,catchment:owner,distance,edgeSource:distance-s.width,
      stageY:Math.max(0,s.bedA+(s.bedB-s.bedA)*t+.24)};
    if(!best||distance<best.distance||(distance===best.distance&&s.code<best.code))best=candidate;
  }
  // Native river authority is the proof. A missing or ambiguous indexed
  // candidate cannot establish a swamp by borrowing some different river.
  if(best&&Math.abs(best.distance-expectedDistance)<=1e-5&&best.edgeSource>=0)return best;
}
export type NativeSwampSample=Readonly<{
  x:number;z:number;wetness:number;bank?:Bank;standDensity:number;groundY:number
}>;
/** Exact canonical point sampler. Only at a fixed, bounded native tile grid. */
export function nativeSwampSampleAt(x:number,z:number):NativeSwampSample|undefined {
  if(!Number.isFinite(x)||!Number.isFinite(z)||Math.abs(z)>SOURCE_PRESENTATION_POLE_DISTANCE)return;
  x=wrapSourceX(x);
  const ground=finalSurfaceAt(x,z);
  const empty={x,z,wetness:0,standDensity:0,groundY:ground.groundHeight};
  if(!permitsSwampGround(ground))return empty;
  const p=sourceToLonLat(x,z),climate=climateSampleAt(p,ground.groundHeight);
  const standDensity=forestTextureFor(p,climate.forestFamily,ground.vegetationDensityScale);
  if(!climate.forestFamily||climate.frozen||climate.forestFamily==="warm-dry-woodland"||climate.moisture<.54||
    standDensity<=.18||ground.groundHeight>=105)return {...empty,standDensity};
  const natural=naturalSurfaceAt(x,z);
  if(!natural.catchmentCode||natural.water.kind!=="none"||natural.cliff||
    natural.freshwaterDistanceSource>MAX_FRESHWATER_DISTANCE_SOURCE||!Number.isFinite(natural.freshwaterDistanceSource))return {...empty,standDensity};
  const segments=drainageSegmentsInBounds(x-MAX_FRESHWATER_DISTANCE_SOURCE,z-MAX_FRESHWATER_DISTANCE_SOURCE,
    MAX_FRESHWATER_DISTANCE_SOURCE*2);
  const bank=closestBank(x,z,natural.catchmentCode,natural.freshwaterDistanceSource,segments);
  if(!bank)return {...empty,standDensity};
  const slope=finalSurfaceLocalSlopeAt(x,z);
  return {x,z,standDensity,groundY:ground.groundHeight,bank,
    wetness:swampWetness({ground,climate,standDensity,slope,bankEdgeSource:bank.edgeSource,floodStageY:bank.stageY})};
}
export type NativeSwampPigmentTile=Readonly<{
  seed:string;key:string;minX:number;minZ:number;size:number;
  samples:readonly NativeSwampSample[];
  wetProbeCount:number;meanWetness:number;
}>;
/** The nine exact samples share their perimeter with adjoining native fine
 * tiles. Theme categorization never clips pigment at tile boundaries. */
export function planNativeSwampPigmentTile(tile:Tile):NativeSwampPigmentTile|undefined {
  const t=canonicalForestDressingTile(tile);if(!t)return;
  const samples:NativeSwampSample[]=[];
  for(let j=0;j<3;j++)for(let i=0;i<3;i++){
    const s=nativeSwampSampleAt(t.minX+i*t.size/2,t.minZ+j*t.size/2);if(!s)return;
    samples.push(s);
  }
  const wetProbeCount=samples.filter(s=>s.wetness>=.25).length,
    meanWetness=samples.reduce((a,b)=>a+b.wetness,0)/SWAMP_TILE_PROBE_LIMIT;
  return {seed:WORLD_SEED,key:t.key,minX:t.minX,minZ:t.minZ,size:t.size,
    samples,wetProbeCount,meanWetness};
}
/** Fast negative-only worker preflight. The square encloses every grid
 * point plus its full supported river distance, so a dry rejection cannot
 * cut a positive shared edge. Worker calls this just once per detail tile. */
export function prepareNativeSwampPigment(tile:Tile):NativeSwampPigmentTile|undefined {
  const t=canonicalForestDressingTile(tile);if(!t)return;
  const r=MAX_FRESHWATER_DISTANCE_SOURCE;
  if(!drainageSegmentsInBounds(t.minX-r,t.minZ-r,t.size+2*r).length)return;
  const plan=planNativeSwampPigmentTile(t);
  return plan&&plan.samples.some(s=>s.wetness>0)?plan:undefined;
}
/** Normal-game release pilot. Outside the narrow continuous region there is
 * no drainage or native sampling work. Common edges share the same weight. */
export function prepareReleasedNativeSwampPigment(tile:Tile):NativeSwampPigmentTile|undefined {
  if(!swampReleaseTile(WORLD_SEED,tile))return;
  const plan=prepareNativeSwampPigment(tile);if(!plan)return;
  const samples=plan.samples.map(p=>({...p,wetness:p.wetness*swampReleaseWeight(WORLD_SEED,p.x,p.z)}));
  if(!samples.some(s=>s.wetness>0))return;
  return {...plan,samples,wetProbeCount:samples.filter(s=>s.wetness>=.25).length,
    meanWetness:samples.reduce((a,b)=>a+b.wetness,0)/SWAMP_TILE_PROBE_LIMIT};
}
export type NativeSwampTile=NativeSwampPigmentTile&Readonly<{
  theme:"wet-woodland"|"forest"|"other";nativeTreeCount:number;
}>;
export function planNativeSwampTile(tile:Tile):NativeSwampTile|undefined {
  const pigment=planNativeSwampPigmentTile(tile);if(!pigment)return;
  // The renderer does not require a repeated forest tree enumeration.
  // Biome/prop callers can instead use their canonical forest receipt.
  const nativeTreeCount=forestCoverForTile(tile).patches.length;
  return {...pigment,nativeTreeCount,
    theme:pigment.wetProbeCount>=5&&pigment.meanWetness>=.25&&nativeTreeCount>=4?"wet-woodland":nativeTreeCount?"forest":"other"};
}
/** Render only native-owned dry terrain with interpolated pigment; the
 * current authoritative point is supplied by the terrain presenter so roads,
 * bridges, water and reservations remain untouched even between sample points.
 * No new texture, geometry, draw, water surface, collision or tree identity. */
export function sampleSwampMaterial(tile:NativeSwampPigmentTile,x:number,z:number,ground:SwampGround,
  originalColor:RGB,originalRoughness:number,originalNormalStrength:number){
  const unchanged={color:originalColor,roughness:originalRoughness,normalStrength:originalNormalStrength,wetness:0};
  if(tile.seed!==WORLD_SEED||tile.samples.length!==SWAMP_TILE_PROBE_LIMIT||!permitsSwampGround(ground)||
    !Number.isFinite(x)||!Number.isFinite(z)||!Number.isFinite(originalRoughness)||!Number.isFinite(originalNormalStrength))return unchanged;
  const u=wrapSourceX(x-tile.minX)/tile.size*2,v=(z-tile.minZ)/tile.size*2;
  if(u< -1e-8||v< -1e-8||u>2+1e-8||v>2+1e-8)return unchanged;
  const a=Math.max(0,Math.min(2,u)),b=Math.max(0,Math.min(2,v));
  const i=Math.min(1,Math.floor(a)),j=Math.min(1,Math.floor(b)),tx=a-i,tz=b-j;
  const lerp=(p:number,q:number,t:number)=>p+(q-p)*t;
  const s=(i:number,j:number)=>tile.samples[j*3+i].wetness;
  const w=lerp(lerp(s(i,j),s(i+1,j),tx),lerp(s(i,j+1),s(i+1,j+1),tx),tz);
  if(w<=1e-6||!Number.isFinite(w)||w>1)return unchanged;
  // Existing terrain shader classifiers (both GLSL and WGSL) already have
  // wet mud detail. This brown pigment stays in their mud saturation/luma band
  // rather than accidentally selecting rock or desert dunes. Dry fringe blends.
  const mud:RGB=[100,64,35],strength=1-(1-w)**3;
  const color=originalColor.map((c,i)=>Math.round(lerp(c,mud[i],strength))) as unknown as RGB;
  return {color,roughness:lerp(originalRoughness,.47,w),normalStrength:lerp(originalNormalStrength,.34,w),wetness:w};
}

/** The render-channel result already carries these composed ground facts.
 * Its public narrow type omits them; use an explicit structural check and
 * fail closed if a future sparse channel ever stops supplying them. No
 * additional native composed surface/slope request per emitted vertex. */
export function swampTerrainTint(tile:NativeSwampPigmentTile|undefined,x:number,z:number,
  surface:Pick<SwampGround,"groundHeight"|"groundMaterial"|"water"|"vegetationDensityScale">,
  original:RGB):[number,number,number] {
  const g=surface as Partial<SwampGround>;
  if(!tile||!g.material||!g.traversal||typeof g.walkable!=="boolean"||
    !("deckHeight" in g)||!("reservedUse" in g)||!("groundMaterialOwnerId" in g))
    return [...original];
  return [...sampleSwampMaterial(tile,x,z,g as SwampGround,original,.85,.5).color];
}