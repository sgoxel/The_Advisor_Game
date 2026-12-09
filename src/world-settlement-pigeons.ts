import {BUTCHER_ROOF,INN_ROOF} from "./inn-roof-layout.ts";
import type {Place} from "./geography.ts";
import {metresToSource,sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M,lonLatToSource,sourceToLonLat,wrapSourceX,type CanonicalPosition} from "./planet.ts";
import {settlementExteriorFor} from "./settlement-exterior.ts";
import {resolvePigeonFlock,type PigeonFlock,type PigeonRoost} from "./settlement-pigeons.ts";
import {featuresFor,finalSurfaceAt,tileAt,tileForPosition} from "./world.ts";
import {outsideIntercityWildlifeExclusion,wildlifeLegOutsideIntercityRoad} from "./world-core.ts";

type Feature=ReturnType<typeof featuresFor>[number];
type Footprint=Readonly<{halfWidthM:number;halfDepthM:number;heightM:number}>;
const wellWidth=3,wellTop=3.25,margin=.55,featureReachM=125,flightReachM=7.5;
const STATIC_LEVEL=15,MAX_TILES=25,MAX_FEATURES=320,CACHE_LIMIT=24;
type Column=Footprint & Readonly<{x:number;z:number;base:number;yaw:number}>;

function boundsFor(f:Feature):Footprint|null {
  const w=f.widthM??(f.footprintWidth===undefined?0:f.footprintWidth*M),
    d=f.depthM??(f.footprintDepth===undefined?0:f.footprintDepth*M);
  const box=(width:number,depth:number,heightM:number,pad=0):Footprint=>
    ({halfWidthM:width/2+pad,halfDepthM:depth/2+pad,heightM});
  switch(f.kind){
    case "street":case "street-joint":case "path":return null;
    case "well":return box(wellWidth,wellWidth,wellTop);
    case "residence":return box(w||10,d||12,(f.house?.wallHeightM??2.8)+1.5,1);
    case "house":return box(11,12,9);
    case "keep":return box(w||34,d||28,19,4);
    case "service":return box(w||18,d||19,12,7);
    case "guard-post":return box((w||4.5)*1.12,(d||4.5)*1.12,6.2,.3);
    case "gate":return box(w||11,d||11,7.5,1);
    case "border":return box(Math.max(w,2.6),Math.max(d,10),3.4,.3);
    case "tree":return box(8.5,8.5,12);
    case "roadside-tree":return box(10,10,15);
    case "rock":return box(4,3,2);
    case "park":return box(w||40,d||40,12,2);
    case "field":return box(w||18,d||18,f.fieldForm==="orchard"?4:2,2);
    case "garden":return box(w||6,d||6,1,1);
    case "street-lamp":return box(1,1,3.4);
    case "bench":case "planter":case "trough":return box(w||2,d||2,1.8,.5);
    case "notice-board":return box(w||2,d||2,2.7,.5);
    case "yard-prop":return box(w||4,d||4,4,1);
    default:return box(Math.max(w,16),Math.max(d,16),30,4);
  }
}

function matchColumn(c:Column,x:number,z:number,pad:number){
  const scale=sourceUnitsPerMetreAt(c.z),east=wrapSourceX(x-c.x)/scale.x,south=(z-c.z)/scale.z,
    sin=Math.sin(c.yaw),cos=Math.cos(c.yaw);
  return Math.abs(east*cos-south*sin)<=c.halfWidthM+pad &&
    Math.abs(east*sin+south*cos)<=c.halfDepthM+pad;
}

/** Deterministic broad-phase envelopes, never the camera's loaded geometry.
 * Terrain sampled separately. Conservative false rejections are intentional. */
export function compilePigeonObstacleColumns(features:readonly Feature[],wellCode:string) {
  const seen=new Set<string>(),columns:Column[]=[];
  for(const f of features){
    if(f.code===wellCode||seen.has(f.code))continue;
    seen.add(f.code);
    if(seen.size>MAX_FEATURES)return null;
    const bounds=boundsFor(f);
    if(!bounds)continue;
    const yaw=f.yawRad??0;
    if(![f.x,f.z,f.y,yaw,bounds.halfDepthM,bounds.halfWidthM,bounds.heightM].every(Number.isFinite))return null;
    columns.push({...bounds,x:f.x,z:f.z,base:f.y,yaw});
  }
  return (x:number,z:number)=>{
    let highest=-Infinity;
    for(const c of columns)if(matchColumn(c,x,z,margin))highest=Math.max(highest,c.base+c.heightM);
    return highest;
  };
}

function collectFootprint(centre:Feature){
  const tile=tileForPosition(centre.x,centre.z,STATIC_LEVEL),span=2**STATIC_LEVEL,
    scale=sourceUnitsPerMetreAt(centre.z),
    nx=Math.ceil(featureReachM*scale.x/tile.size),nz=Math.ceil(metresToSource(featureReachM)/tile.size);
  if((2*nx+1)*(2*nz+1)>MAX_TILES)return null;
  const features=new Map<string,Feature>();
  for(let j=-nz;j<=nz;j++)for(let i=-nx;i<=nx;i++){
    const z=tile.z+j;
    if(z<0||z>=span)return null;
    for(const feature of featuresFor(tileAt(STATIC_LEVEL,(tile.x+i+span)%span,z))){
      if(Math.hypot(wrapSourceX(feature.x-centre.x)/scale.x,(feature.z-centre.z)/scale.z)>featureReachM)continue;
      if(feature.kind==="street"||feature.kind==="street-joint"||feature.kind==="path")continue;
      const footprint=boundsFor(feature);
      if(footprint && Math.hypot(wrapSourceX(feature.x-centre.x)/scale.x,(feature.z-centre.z)/scale.z)>
        flightReachM+margin+Math.hypot(footprint.halfWidthM,footprint.halfDepthM))continue;
      features.set(feature.code,feature);
      if(features.size>MAX_FEATURES)return null;
    }
  }
  return [...features.values()];
}

function resolvedRoostFeature(place:Place,kind:"well"|"inn"|"butcher") {
  const plot=settlementExteriorFor(place).plots.find(p=>kind==="well"?p.kind==="well":p.service===kind);
  if(!plot)return null;
  const seenTiles=new Set<string>();
  for(const p of plot.candidates){
    const tile=tileForPosition(p.x,p.z,STATIC_LEVEL);
    if(seenTiles.has(tile.key))continue;
    seenTiles.add(tile.key);
    const prop=featuresFor(tile).find(f=>f.code.endsWith("/"+plot.id)
      && (kind==="well"?f.kind==="well":f.kind==="service"&&f.service===kind));
    if(prop)return prop;
  }
  return null;
}

function flockAtRoof(place:Place,roostFeature:Feature):PigeonFlock|null {
  const inn=roostFeature.service==="inn",
    layout=inn?INN_ROOF:roostFeature.service==="butcher"?BUTCHER_ROOF:null,
    width=layout?(roostFeature.widthM??0)*layout.footprintScale:wellWidth,
    depth=layout?(roostFeature.depthM??0)*layout.footprintScale:wellWidth,
    height=layout?layout.bottomM+layout.thicknessM:wellTop;
  if(!outsideIntercityWildlifeExclusion(roostFeature.x,roostFeature.z,.75))return null;
  if(!(width>0&&depth>0))return null;
  const footprint=collectFootprint(roostFeature);
  if(!footprint)return null;
  const sample=compilePigeonObstacleColumns(footprint,roostFeature.code);
  if(!sample)return null;
  const {x,z,y,code}=roostFeature, yawRad=roostFeature.yawRad??0,
    origin={...sourceToLonLat(x,z),elevation:y+height},
    roof:Column={x,z,base:y,yaw:yawRad,halfWidthM:width/2,halfDepthM:depth/2,heightM:height},
    roost:PigeonRoost={origin,yawRad,placeCode:place.code,featureCode:code,widthM:width,depthM:depth};
  let chimney:Column|undefined;
  if(inn){
    const east=roostFeature.widthM!*INN_ROOF.chimneyXFraction,south=roostFeature.depthM!*INN_ROOF.chimneyZFraction,
      units=sourceUnitsPerMetreAt(z),c=Math.cos(yawRad),s=Math.sin(yawRad);
    chimney={x:wrapSourceX(x+(east*c+south*s)*units.x),z:z+(-east*s+south*c)*units.z,
      base:y,yaw:yawRad,halfWidthM:INN_ROOF.chimneyWidthM/2,halfDepthM:INN_ROOF.chimneyWidthM/2,
      heightM:INN_ROOF.chimneyBottomM+INN_ROOF.chimneyHeightM};
  }
  const obstacleAt=(p:CanonicalPosition)=>{
    const q=lonLatToSource(p.lon,p.lat),s=finalSurfaceAt(q.x,q.z);
    // Outside an emitted roof, unknown ground/canopy in a flight column fails closed.
    const onRoof=matchColumn(roof,q.x,q.z,0);
    if((!layout || !onRoof) && (s.water.kind!=="none" || s.deckHeight!==null || s.vegetationDensityScale>0 ||
        (s.reservedUse!==place.code && s.traversal!=="road")))return null;
    const ground=onRoof?origin.elevation:s.surfaceHeight;
    const flue=chimney && matchColumn(chimney,q.x,q.z,margin)?chimney.base+chimney.heightM:-Infinity;
    return Math.max(ground,flue,sample(q.x,q.z));
  };
  return resolvePigeonFlock(roost,obstacleAt,(a,b)=>wildlifeLegOutsideIntercityRoad(
    lonLatToSource(a.lon,a.lat),lonLatToSource(b.lon,b.lat),.75));
}

export function worldPigeonFlockForSettlement(place:Place):PigeonFlock|null {
  if(place.kind!=="village" && place.kind!=="city")return null;
  // Fixed catalogue, not a focus-dependent search. Try the next emitted
  // civic roof when the road/clearance proof rejects the previous one.
  for(const kind of ["well","inn","butcher"] as const){
    const prop=resolvedRoostFeature(place,kind);
    const flock=prop?flockAtRoof(place,prop):null;
    if(flock)return flock;
  }
  return null;
}

const cache=new Map<string,PigeonFlock|null>();
export function seededPigeonFlockForSettlement(place:Place):PigeonFlock|null{
  if(place.kind!=="village" && place.kind!=="city")return null;
  if(cache.has(place.code))return cache.get(place.code)!;
  const flock=worldPigeonFlockForSettlement(place);
  cache.set(place.code,flock);
  while(cache.size>CACHE_LIMIT)cache.delete(cache.keys().next().value!);
  return flock;
}
