import test from "node:test";
import assert from "node:assert/strict";
import {WORLD_SEED} from "../src/config.ts";
import {villages} from "../src/geography.ts";
import {settlementExteriorFor} from "../src/settlement-exterior.ts";
import {nativeStreetEdgeForStreet} from "../src/route-obstacle-delta.ts";
import {pickNativeLocalRoad} from "../src/native-local-road-selection.ts";
import {nativeRoadAtMapFocus} from "../src/native-local-road-action.ts";
import {offsetForSource} from "../src/simulation.ts";
import {wrapSourceX} from "../src/planet.ts";
test("actual seed-local street picker selects genuine non-shared segment from native plan",()=>{
 const place=villages[0],plan={owner:place.code,streets:settlementExteriorFor(place).streets},
  project=(p:{x:number;z:number})=>offsetForSource(place,p.x,p.z);
 let attempted=0;
 for(const street of plan.streets)for(let segment=0;segment+1<street.points.length;segment++){
  if(street.sharedSegments?.includes(segment))continue;
  const edge=nativeStreetEdgeForStreet(WORLD_SEED,place.code,street,segment);if(!edge)continue;
  const a=edge.from,b=edge.to,point={x:wrapSourceX(a.x+wrapSourceX(b.x-a.x)/2),z:(a.z+b.z)/2};
  const picked=pickNativeLocalRoad(WORLD_SEED,[plan],point,project);
  if(picked.state==="selected"&&picked.edge.entity===edge.entity){
   assert.ok(picked.distanceM<1e-6);
   assert.deepEqual(pickNativeLocalRoad(WORLD_SEED,[plan],point,project),picked);
   const actual=nativeRoadAtMapFocus(point);assert.equal(actual.state,"selected");
   assert.ok(actual.state==="selected"&&actual.edge.entity===edge.entity&&actual.distanceM<.01);
   console.info(JSON.stringify({seed:WORLD_SEED,edge:edge.entity,attempted:attempted+1,distanceM:picked.distanceM}));return;
  }
  if(++attempted>=32)assert.fail("no unambiguous actual local non-shared street within bounded candidates");
 }
 assert.fail("no unambiguous actual local street");
});
