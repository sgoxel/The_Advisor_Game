import assert from "node:assert/strict";
import { test } from "node:test";
import { enuToPosition, lonLatToSource, positionToEnu, sourceToLonLat, type CanonicalPosition } from "../src/planet.ts";
import { villages } from "../src/geography.ts";
import { settlementExteriorFor } from "../src/settlement-exterior.ts";
import { featuresFor, finalSurfaceAt, resolvedHorsePaddocksFor, tileForPosition } from "../src/world.ts";
import { freshwaterAccessAt } from "../src/hydrology.ts";
import { livestockWaterDistance, resolveLivestockWaterAccess } from "../src/livestock-water-access.ts";
import { seededLakeDrinkingPoint, suppliedVillageWellPoint } from "../src/world-livestock-water.ts";
import { horseSiteAt } from "../src/domestic-horses.ts";

const term=(centre:CanonicalPosition,east:number,north=0)=>enuToPosition({east,north,up:0},centre);
const dryPosition=(p:CanonicalPosition)=> {
  const {x,z}=lonLatToSource(p.lon,p.lat), s=finalSurfaceAt(x,z);
  assert.ok(s.walkable && s.water.kind==="none" && s.deckHeight===null);
  return {...p,elevation:s.surfaceHeight};
};

test("fixed emitted well authorizes a point only with matching explicit potable service",()=>{
  const place=villages.find(v=>v.name==="Deep Sablewell")!, plot=settlementExteriorFor(place).plots.find(p=>p.kind==="well")!;
  const well=plot.candidates.flatMap(p=>featuresFor(tileForPosition(p.x,p.z)))
    .find(p=>p.kind==="well"&&p.code.endsWith("/"+plot.id))!;
  assert.ok(well);
  const centre={...sourceToLonLat(well.x,well.z),elevation:well.y}, east=term(centre,3.2);
  const svc={wellId:well.code,placeCode:place.code,potable:true,openForStock:true};
  assert.equal(suppliedVillageWellPoint(place,well.code,east,null),null);
  assert.equal(suppliedVillageWellPoint(place,well.code,east,{...svc,openForStock:false}),null);
  assert.equal(suppliedVillageWellPoint(place,well.code,east,{...svc,potable:false}),null);
  assert.equal(suppliedVillageWellPoint(place,well.code,east,{...svc,placeCode:"other"}),null);
  assert.equal(suppliedVillageWellPoint(place,"trough",east,{...svc,wellId:"trough"}),null);
  assert.equal(suppliedVillageWellPoint(place,well.code,centre,svc),null);
  const source=suppliedVillageWellPoint(place,well.code,east,svc);
  assert.ok(source);
  const start=dryPosition(term(centre,10)), mid=dryPosition(term(centre,7));
  const route={source,path:[start,mid,source.approach]};
  // Deliberately controlled corridor evidence, not a world path search or an automatic service grant.
  const eastOf=(p:CanonicalPosition)=>positionToEnu(p,centre).east;
  const corridor=(a:CanonicalPosition,b:CanonicalPosition,r:number)=>[a,b].every(p=>eastOf(p)-r>=2.35&&eastOf(p)+r<=11);
  const access=resolveLivestockWaterAccess("horse",start,[route],corridor);
  assert.ok(access && access.sourceId===well.code && access.distanceM>6.7 && access.distanceM<6.9);
  assert.equal(livestockWaterDistance(start,access),access.distanceM);
  assert.equal(livestockWaterDistance(mid,access),Infinity);
  assert.equal(resolveLivestockWaterAccess("horse",start,[route],null),null);
  const fence=(a:CanonicalPosition,b:CanonicalPosition,r:number)=>corridor(a,b,r)&&!(eastOf(a)>5&&eastOf(b)<5);
  assert.equal(resolveLivestockWaterAccess("horse",start,[route],fence),null);
  assert.equal(resolveLivestockWaterAccess("horse",start,[route,route],corridor),null);
  assert.equal(resolveLivestockWaterAccess("horse",start,[{source,path:[mid,source.approach]}],corridor),null);
});

test("species limits use travelled route rather than a source at its straight-line distance",()=>{
  const origin={lon:0,lat:0,elevation:5};
  const via=[origin,...Array.from({length:8},(_,i)=>term(origin,10*(i+1),0)),
    ...Array.from({length:9},(_,i)=>term(origin,80,10*(i+1)))];
  const source={id:"controlled-well",kind:"well" as const,approach:via.at(-1)!};
  const routes=[{source,path:via}], certified=()=>true;
  assert.ok(resolveLivestockWaterAccess("goat",origin,routes,certified));
  assert.ok(resolveLivestockWaterAccess("horse",origin,routes,certified));
  assert.equal(resolveLivestockWaterAccess("sheep",origin,routes,certified),null);
  assert.equal(resolveLivestockWaterAccess("horse",origin,[{source,path:[origin,source.approach]}],certified),null);
});

test("the fixed lake 2 steep edge is not drinkable and the original Deep Sablewell paddock remains dry",()=>{
  // Same cross-section as the existing SEED lake 2 duck scene, not a new bank search.
  const shore={lon:-2.8400487471802043,lat:.6294588763837693,elevation:0}, bearing=-2.120993564433206;
  const offset=(m:number)=>term(shore,m*Math.sin(bearing),m*Math.cos(bearing));
  const bank=offset(3.25), wet=offset(4.65), survey=[bank,wet].map(q=>{const p=lonLatToSource(q.lon,q.lat);return finalSurfaceAt(p.x,p.z);});
  assert.equal(survey[0].water.kind,"none");
  assert.equal(survey[1].water.kind,"lake");
  assert.ok(survey[0].surfaceHeight-survey[1].water.level>10);
  assert.equal(seededLakeDrinkingPoint("ADVISOR-0126-ALDERWICK/v4/MACRO/LAKE/2",bank,wet),null);
  assert.equal(seededLakeDrinkingPoint("unrecognized",bank,wet),null);
  const place=villages.find(v=>v.name==="Deep Sablewell")!;
  const p=resolvedHorsePaddocksFor(place).find(p=>p.id.endsWith("/PLOT/FIELD/0"))!;
  assert.ok(freshwaterAccessAt(sourceToLonLat(p.centre.x,p.centre.z)).distanceM>200);
  assert.equal(horseSiteAt(p,p.centre.x,p.centre.z).waterM,Infinity);
});
