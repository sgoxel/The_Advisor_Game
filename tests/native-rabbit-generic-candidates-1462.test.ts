import test from "node:test";
import assert from "node:assert/strict";
import {WORLD_SEED,WORLD_FOUNDATION_VERSION} from "../src/config.ts";
import {macroLakes,macroSampleAt} from "../src/macro-geography.ts";
import {canonicalCell,CANONICAL_PLANET_RADIUS,greatCircleDistance,lonLatToSource} from "../src/planet.ts";
import {duckOffset} from "../src/wild-duck-raft.ts";
import {RABBIT_TERRITORY_LEVEL} from "../src/rabbit-warren.ts";
import {rabbitSiteAt,seededRabbitWarrenAt} from "../src/world-rabbit-warrens.ts";
import {deriveRabbitForageCandidate,FORAGE_CERT_OWNER,FORAGE_CERT_SIBLING,KERRAN_RABBIT_FORAGE_OWNER} from "../src/rabbit-forage-pilot-route.ts";
import {wildlifeLegOutsideIntercityRoad} from "../src/world-core.ts";
import {WOLF_ROUTE_RADIUS_M} from "../src/wild-wolf-pack.ts";
test("bounded real SEED habitats propose previously unnamed rabbit lanes, not movement authority",()=>{
 const seen=new Set<string>(),results=[];
 const legacy=new Set([FORAGE_CERT_OWNER,FORAGE_CERT_SIBLING,KERRAN_RABBIT_FORAGE_OWNER]);
 for(const lake of macroLakes.slice(0,6)){
  const limit=lake.radiusRad*Math.max(1,lake.aspect)*1.8*CANONICAL_PLANET_RADIUS;
  for(let i=0;i<8&&results.length<2;i++){
   const bearing=lake.phase+i*Math.PI/4;
   if(macroSampleAt(duckOffset(lake.center,bearing,limit)).code===lake.code)continue;
   let wet=0,dry=limit;
   for(let j=0;j<24;j++){const m=(wet+dry)/2;if(macroSampleAt(duckOffset(lake.center,bearing,m)).code===lake.code)wet=m;else dry=m;}
   for(const distance of [100,300,600]){
    const point=duckOffset(lake.center,bearing,dry+distance),id=canonicalCell(point.lon,point.lat,RABBIT_TERRITORY_LEVEL,WORLD_SEED,WORLD_FOUNDATION_VERSION).id;
    if(seen.has(id))continue;seen.add(id);
    const warren=seededRabbitWarrenAt(point);if(!warren)continue;
    assert.equal(warren.territory,id);
    for(const rabbit of warren.rabbits){
      if(legacy.has(rabbit.code))continue;
      const route=deriveRabbitForageCandidate(rabbit,id,rabbitSiteAt,(a,b)=>wildlifeLegOutsideIntercityRoad(a,b,WOLF_ROUTE_RADIUS_M));
      if(!route)continue;
      const siblings=warren.rabbits.filter(r=>r.code!==rabbit.code);
      const gap=Math.min(...route.knots.flatMap(p=>siblings.map(r=>greatCircleDistance(p,r.position))))-.1251;
      if(gap<2*WOLF_ROUTE_RADIUS_M)continue;
      assert.deepEqual(deriveRabbitForageCandidate(rabbit,id,rabbitSiteAt,(a,b)=>wildlifeLegOutsideIntercityRoad(a,b,WOLF_ROUTE_RADIUS_M)),route);
      results.push({warren,rabbit,route,locator:point,gap});break;
    }
    if(results.length===2)break;
   }
  }
  if(results.length===2)break;
 }
 console.info(JSON.stringify({seed:WORLD_SEED,queried:seen.size,results}));
 assert.equal(results.length,2,"no two lawful proposed routes in bounded cells; do not fabricate");
});
