import assert from "node:assert/strict";
import test from "node:test";
import { dogVerifiedDryFrontage } from "../src/dog-dry-frontage.ts";
import { villages } from "../src/geography.ts";
import { drainageRecipes, naturalWaterKindAt } from "../src/hydrology.ts";
import { macroDryMainlandCap, macroLakes } from "../src/macro-geography.ts";
import { sourceUnitsPerMetreAt } from "../src/physical-scale.ts";
import { CANONICAL_PLANET_RADIUS, lonLatToSource, sourceToLonLat, wrapSourceX } from "../src/planet.ts";
import { seededDogHousehold } from "../src/world-domestic-dog.ts";

test("the fixed real Alderwick doorstep passes at full width and reversed endpoints", () => {
  const home = seededDogHousehold(villages[0], 37)!;
  const a = home.home, u = sourceUnitsPerMetreAt(a.z);
  const b = {x: wrapSourceX(a.x + .5 * u.x * Math.sin(home.facingRad)), z: a.z + .5 * u.z * Math.cos(home.facingRad)};
  assert.ok(dogVerifiedDryFrontage(a, b, .45));
  assert.ok(dogVerifiedDryFrontage(b, a, .45));
  assert.ok(!dogVerifiedDryFrontage(a, b, NaN));
  assert.ok(!dogVerifiedDryFrontage(a, {...b,z: b.z + 10}, .45));
});

test("the real lake-2 boundary vetoes a grazing body even with both route stations dry", () => {
  const lake = macroLakes.find(lake => lake.id === 2)!;
  const center = lonLatToSource(lake.center.lon, lake.center.lat);
  assert.equal(naturalWaterKindAt(center.x,center.z),"lake");
  const u=sourceUnitsPerMetreAt(center.z), at=(m:number)=>({...center,x:wrapSourceX(center.x + m*u.x)});
  const wet=(m:number)=>naturalWaterKindAt(at(m).x,center.z)==="lake";
  let lo=0, hi=lake.radiusRad * CANONICAL_PLANET_RADIUS * 4;
  assert.ok(wet(lo) && !wet(hi));
  for (let i=0;i<45;i++) {
    const mid=(lo+hi)/2;
    if(wet(mid))lo=mid;
    else hi=mid;
  }
  const a=at(hi+.05), b=at(hi+.25);
  assert.equal(naturalWaterKindAt(a.x,a.z),"none");
  assert.equal(naturalWaterKindAt(b.x,b.z),"none");
  assert.ok(wet(hi+.05-.45), "an actual wet point lies in the guarded envelope");
  assert.ok(!dogVerifiedDryFrontage(a,b,.45));
  assert.ok(!dogVerifiedDryFrontage(center,center,.45));
});

test("a fixed inland river passes the mainland shape but not full-width dryness", () => {
  const path = drainageRecipes[0].points;
  const i = Math.floor(path.length/2), a=path[i-1], b=path[i];
  const p={x:wrapSourceX(a.x + wrapSourceX(b.x-a.x)/2),z:(a.z+b.z)/2};
  assert.equal(naturalWaterKindAt(p.x,p.z),"river");
  assert.ok(macroDryMainlandCap(sourceToLonLat(p.x,p.z),1/CANONICAL_PLANET_RADIUS));
  assert.ok(!dogVerifiedDryFrontage(p,p,.45));
});

test("invalid unbounded or polar evidence fails closed", () => {
  const p={x:0,z:65536};
  assert.ok(!dogVerifiedDryFrontage(p,p,.45));
  assert.ok(!dogVerifiedDryFrontage(p,p,3));
  assert.ok(!macroDryMainlandCap({lon:0,lat:0},Infinity));
});
