import { WORLD_SEED } from "./config.ts";
import { nearbyPlaces,places,roads,type Place } from "./geography.ts";
import { sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { wrapSourceX } from "./planet.ts";
import { settlementExteriorFor } from "./settlement-exterior.ts";
import { nativeSquareStreetVerge } from "./town-square-dressing.ts";
import { nativeResidenceFrontage } from "./residence-frontage-dressing.ts";
import { featuresFor,MAX_LEVEL,tileForPosition,type Tile } from "./world.ts";

/** First live-bound candidate, not a generic random packet-wide scatter.
 * Do not survey any other city's land until its authored density is profiled. */
let rememberedSeed="",saved:ReturnType<typeof surveyCity>;
function surveyCity(){
 if(WORLD_SEED!=="ADVISOR-0126-ALDERWICK")return;
 const place=places.find(p=>p.id==="0/0/1"&&p.code.startsWith(WORLD_SEED+"/"));
 if(!place)return;
 const plan=settlementExteriorFor(place),civic=plan.plots.find(p=>p.kind==="park"&&p.park==="square");
 const homes=sourceUnitsPerMetreAt(place.z);
 return {place,plan,civic,homes};
}
export function closeCivicScope(tile:Tile){
 if(tile.size!==2||WORLD_SEED!=="ADVISOR-0126-ALDERWICK")return;
 if(rememberedSeed!==WORLD_SEED){rememberedSeed=WORLD_SEED;saved=surveyCity();}
 if(!saved)return;
 const {place,homes}=saved;
 if(Math.hypot(wrapSourceX(tile.minX+1-place.x)/homes.x,(tile.minZ+1-place.z)/homes.z)>174)return;
 return saved;
}
type Feature=ReturnType<typeof featuresFor>[number];
let cachedSurvey:{seed:string;tile:Tile;features:readonly Feature[];square:Feature}|undefined;
export function closedSquareVergeForTile(tile:Tile,features:readonly Feature[]){
 const c=closeCivicScope(tile);
 if(!c?.civic||!features.some(f=>f.kind==="street"&&f.code.startsWith(WORLD_SEED+"/")&&
   (f.code.endsWith("/"+c.plan.streets[0]?.id)||f.code.endsWith("/"+c.plan.streets[7]?.id))))return [];
 if(cachedSurvey?.seed!==WORLD_SEED){
  const position=c.civic.candidates[0];if(!position)return [];
  const survey=tileForPosition(position.x,position.z,13),all=featuresFor(survey,true);
  const square=all.find(f=>f.kind==="park"&&f.label==="square"&&f.code.endsWith(c.civic!.id));
  if(!square)return [];
  cachedSurvey={seed:WORLD_SEED,tile:survey,features:all,square};
 }
 const {square,...survey}=cachedSurvey;
 return features.filter(f=>f.kind==="street").flatMap(street=>nativeSquareStreetVerge({
  seed:WORLD_SEED,place:c.place,plan:c.plan,square,street,tile,survey,roads,
 }));
}
type FrontageBounds=Readonly<{x0:number;x1:number;z0:number;z1:number}>;
let thornmereBounds:{code:string;bounds:FrontageBounds|undefined}|undefined;
function thornmereFrontageBounds(place:Place):FrontageBounds|undefined{
 if(thornmereBounds?.code===place.code)return thornmereBounds.bounds;
 const border=settlementExteriorFor(place).border;
 let x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity;
 for(const p of border){
  const x=wrapSourceX(p.x-place.x);
  x0=Math.min(x0,x);x1=Math.max(x1,x);
  z0=Math.min(z0,p.z);z1=Math.max(z1,p.z);
 }
 const bounds=border.length>=3&&[x0,x1,z0,z1].every(Number.isFinite)&&x0<x1&&z0<z1?{x0,x1,z0,z1}:undefined;
 thornmereBounds={code:place.code,bounds};
 return bounds;
}
/** Residential pilots are independent of the Falconcross civic-only scope. */
export function closedHomeFrontageForTile(tile:Tile){
 if(closeCivicScope(tile))return nativeResidenceFrontage({tile,workerSeed:WORLD_SEED});
 const thornmere=WORLD_SEED==="ADVISOR-0126-THORNMERE";
 if((!thornmere&&WORLD_SEED!=="ADVISOR-0126-KERRAN")||tile.size!==2)return [];
 const x=tile.minX+1,z=tile.minZ+1;
 if(!Number.isFinite(x)||!Number.isFinite(z))return [];
 // Use the existing geographic bucket, not a settlement/road rebuild. Near
 // is only a cheap gate; the owner/door/path and fine patch still have to match.
 const place=nearbyPlaces(x,z).find(p=>p.id==="0/0/0/0"&&p.kind==="village"&&p.code.startsWith(WORLD_SEED+"/"));
 if(!place)return [];
 if(thornmere){
  // Native village footprint is a bounded broad phase, not a fixed radius.
  // A coarse false positive cannot manufacture an owner, a path or support.
  if(tile.level!==MAX_LEVEL)return [];
  const bounds=thornmereFrontageBounds(place),tileX=wrapSourceX(tile.minX-place.x);
  if(!bounds||tileX+tile.size<bounds.x0||tileX>bounds.x1||tile.minZ+tile.size<bounds.z0||tile.minZ>bounds.z1)return [];
  return nativeResidenceFrontage({tile,workerSeed:WORLD_SEED,settlementCode:place.code});
 }
 const metric=sourceUnitsPerMetreAt(place.z);
 if(Math.hypot(wrapSourceX(x-place.x)/metric.x,(z-place.z)/metric.z)>174)return [];
 return nativeResidenceFrontage({tile,workerSeed:WORLD_SEED,settlementCode:place.code});
}
