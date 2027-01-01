import test from "node:test";
import assert from "node:assert/strict";
import {WORLD_SEED,WORLD_FOUNDATION_VERSION} from "../src/config.ts";
import {macroLakes,macroSampleAt} from "../src/macro-geography.ts";
import {canonicalCell,CANONICAL_PLANET_RADIUS,greatCircleDistance,lonLatToSource} from "../src/planet.ts";
import {duckOffset} from "../src/wild-duck-raft.ts";
import {GAZELLE_FOOTPRINT_M,GAZELLE_TERRITORY_LEVEL,gazelleForageIntentAt,gazelleStateAt,isGazelleHabitat,type GazelleHerd} from "../src/gazelle-herd.ts";
import {gazelleSiteAt,seededGazelleHerdAt} from "../src/world-gazelles.ts";
import {wildlifeLegOutsideIntercityRoad} from "../src/world-core.ts";
import {tickAtLocalTime} from "../src/clock.ts";

test("bounded native lake-adjacent gazelle territory selection preserves real SEED-owned lanes and timed actions",()=>{
 const queried=new Set<string>(),herds=new Map<string,GazelleHerd>();
 // Sample only canonical nearby shore cells, not a whole-world grid.
 for(const lake of macroLakes.slice(0,24)){
  const limit=lake.radiusRad*Math.max(1,lake.aspect)*1.8*CANONICAL_PLANET_RADIUS;
  for(let i=0;i<8&&herds.size<2;i++){
   const bearing=lake.phase+i*Math.PI/4;
   if(macroSampleAt(duckOffset(lake.center,bearing,limit)).code===lake.code)continue;
   let wet=0,dry=limit;
   for(let j=0;j<24;j++){const m=(wet+dry)/2;
    if(macroSampleAt(duckOffset(lake.center,bearing,m)).code===lake.code)wet=m;else dry=m;}
   for(const distance of [100,300]){
    const point=duckOffset(lake.center,bearing,dry+distance),
      id=canonicalCell(point.lon,point.lat,GAZELLE_TERRITORY_LEVEL,WORLD_SEED,WORLD_FOUNDATION_VERSION).id;
    if(queried.has(id))continue;queried.add(id);
    const herd=seededGazelleHerdAt(point);
    if(herd?.members.some(m=>m.forageWalk))herds.set(herd.code,herd);
    if(herds.size===2)break;
   }
  }
  if(herds.size===2)break;
 }
 assert.equal(herds.size,2,JSON.stringify({seed:WORLD_SEED,actualOwners:[...herds.keys()],queriedCells:queried.size}));
 const evidence=[];
 for(const herd of herds.values()){
  assert.ok(herd.code.startsWith(WORLD_SEED+"/"));
  assert.deepEqual(seededGazelleHerdAt(herd.anchor),herd);
  const actions=new Set<string>();let validated=0;
  for(const m of herd.members){
   assert.ok(isGazelleHabitat(gazelleSiteAt(m.position)));
   const route=m.forageWalk;if(!route)continue;
   for(const day of [1,2]){
    // Locate actual schedule phases from the authoritative seeded intent,
    // not a guessed timestamp. The first cycle is only 420 pure samples.
    const tick=(sec:number)=>tickAtLocalTime(day,sec,m.position.lon),witnesses=new Map<string,number>();
    for(let sec=5*3600;sec<5*3600+840;sec++){
     const intent=gazelleForageIntentAt(m,tick(sec));
     const phase=!intent.onLane?"base":intent.action==="graze"?"graze":
       intent.destination===1?"outbound":"returning";
     if(!witnesses.has(phase))witnesses.set(phase,sec);
     if(witnesses.size===4)break;
    }
    assert.equal(witnesses.size,4);
    for(const sec of [...witnesses.values(),12*3600,18*3600,23*3600]){
     const s=gazelleStateAt(m,tick(sec));
     assert.deepEqual(gazelleStateAt(m,tick(sec)),s);
     assert.ok(isGazelleHabitat(gazelleSiteAt(s.position)));
     assert.ok(greatCircleDistance(s.position,m.position)<=1.5001);
     assert.ok(wildlifeLegOutsideIntercityRoad(lonLatToSource(m.position.lon,m.position.lat),
       lonLatToSource(s.position.lon,s.position.lat),GAZELLE_FOOTPRINT_M));
     assert.equal(canonicalCell(s.position.lon,s.position.lat,GAZELLE_TERRITORY_LEVEL,WORLD_SEED,WORLD_FOUNDATION_VERSION).id,herd.territory);
     actions.add(s.action);validated++;
    }
   }
  }
  assert.deepEqual([...actions].sort(),["graze","rest","walk"]);
  evidence.push({owner:herd.code,members:herd.members.length,validated});
 }
 console.info(JSON.stringify({seed:WORLD_SEED,queriedCells:queried.size,evidence}));
});
