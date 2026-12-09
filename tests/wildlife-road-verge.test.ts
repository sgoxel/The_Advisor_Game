import assert from "node:assert/strict";
import {test} from "node:test";
import {roads} from "../src/geography.ts";
import {sourceToLonLat,wrapSourceX} from "../src/planet.ts";
import {roadNormalSource} from "../src/road-dimensions.ts";
import {outsideIntercityWildlifeExclusion,wildlifeLegOutsideIntercityRoad} from "../src/world-core.ts";
import {rabbitSiteAt} from "../src/world-rabbit-warrens.ts";

test("a controlled transect at the first canonical intercity road keeps both road and verge free of wildlife",()=>{
  const road=roads[0], [a,b]=road.centerline!;
  assert.ok(road.code.includes("/macro-roads-v2/ROAD/"));
  const dx=wrapSourceX(b.x-a.x),dz=b.z-a.z, cx=wrapSourceX(a.x+dx*.5),cz=a.z+dz*.5;
  const at=(m:number)=>{
    const normal=roadNormalSource(dx,dz,cz,Math.abs(m)), sign=Math.sign(m);
    return {x:wrapSourceX(cx+sign*normal.x),z:cz+sign*normal.z};
  };
  const centre=at(0),verge=at(25),west=at(-60),east=at(60);
  assert.equal(outsideIntercityWildlifeExclusion(centre.x,centre.z),false);
  assert.equal(outsideIntercityWildlifeExclusion(verge.x,verge.z),false);
  assert.equal(rabbitSiteAt(sourceToLonLat(verge.x,verge.z)).dryNaturalGround,false);
  assert.equal(outsideIntercityWildlifeExclusion(west.x,west.z),true);
  assert.equal(outsideIntercityWildlifeExclusion(east.x,east.z),true);
  assert.equal(wildlifeLegOutsideIntercityRoad(west,east,1),false,"safe endpoints do not allow crossing");
  assert.equal(wildlifeLegOutsideIntercityRoad(west,at(-50),1),true);
  assert.equal(wildlifeLegOutsideIntercityRoad(west,{x:NaN,z:0}),false);
});
