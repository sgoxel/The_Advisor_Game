import assert from "node:assert/strict";
import test from "node:test";
import {eagleProjectedFlightHasRoadClearance,EAGLE_ROAD_PROJECTION_MARGIN_M} from "../src/eagle-flight-evidence.ts";
import {seededEagleCliffForCell} from "../src/world-eagle-cliff.ts";
import {roads} from "../src/geography.ts";
import {roadNormalSource} from "../src/road-dimensions.ts";
import {wrapSourceX} from "../src/planet.ts";
import {outsideIntercityWildlifeExclusion,wildlifeLegOutsideIntercityRoad} from "../src/world-core.ts";

test("current production road authority protects all existing fixed eagle legs, including a real road crossing negative",()=>{
  const cliff=seededEagleCliffForCell(-192,43)!;
  let calls=0;
  assert.equal(eagleProjectedFlightHasRoadClearance(cliff,(a,b,pad)=>{calls++;return wildlifeLegOutsideIntercityRoad(a,b,pad);}),true);
  assert.equal(calls,28);
  // Same already-pinned transect as tests/wildlife-road-verge.test.ts.
  const [a,b]=roads[0].centerline!,dx=wrapSourceX(b.x-a.x),dz=b.z-a.z,cx=wrapSourceX(a.x+dx*.5),cz=a.z+dz*.5;
  const normal=roadNormalSource(dx,dz,cz,60), from={x:wrapSourceX(cx-normal.x),z:cz-normal.z},to={x:wrapSourceX(cx+normal.x),z:cz+normal.z};
  assert.ok([from,to].every(p=>outsideIntercityWildlifeExclusion(p.x,p.z,EAGLE_ROAD_PROJECTION_MARGIN_M)));
  assert.equal(wildlifeLegOutsideIntercityRoad(from,to,EAGLE_ROAD_PROJECTION_MARGIN_M),false);
  console.log("EAGLE ROAD",calls,"canonical legs safe, fixed protected transect vetoed");
});
