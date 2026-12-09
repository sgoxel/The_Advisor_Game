import assert from "node:assert/strict";
import {test} from "node:test";
import { WORLD_FOUNDATION_VERSION,WORLD_SEED } from "../src/config.ts";
import { canonicalCell, cubeFaceToUnit, greatCircleDistance, lonLatToSource, unitToLonLat } from "../src/planet.ts";
import { worldFaunaDensityAt } from "../src/world-fauna-density.ts";
import { outsideIntercityWildlifeExclusion } from "../src/world-core.ts";
import { gazelleStateAt } from "../src/gazelle-herd.ts";

test("lake 2 partitions retain legacy groups and realize the shared physical density on eligible native land",()=>{
  const cell=(u:number)=>{
    const p=unitToLonLat(cubeFaceToUnit(5,2*(u+.5)/2048-1,2*1804.5/2048-1));
    return canonicalCell(p.lon,p.lat,11,WORLD_SEED,WORLD_FOUNDATION_VERSION);
  };
  const left=cell(1342),right=cell(1343);
  const a=worldFaunaDensityAt(left),b=worldFaunaDensityAt(right);
  assert.equal(a.status,"ready");
  assert.equal(b.status,"ready");
  assert.deepEqual([a.target,b.target,a.actualGroups,b.actualGroups],[9,9,9,9]);
  assert.deepEqual([a.existingGroups,b.existingGroups],[1,5]);
  assert.ok(a.actualGroups!+b.actualGroups!>0);
  const rate=(a.actualGroups!+b.actualGroups!)*1e6/(a.areaM2+b.areaM2);
  assert.ok(rate>=49&&rate<=52);
  const all=[...a.added,...b.added];
  assert.equal(new Set(all.map(g=>g.id)).size,all.length);
  assert.ok(all.some(g=>g.species==="rabbit")&&all.some(g=>g.species==="gazelle"));
  for(const g of all) for(const m of ("rabbits" in g.group?g.group.rabbits:g.group.members)){
    const p=lonLatToSource(m.position.lon,m.position.lat);
    assert.ok(outsideIntercityWildlifeExclusion(p.x,p.z,g.species==="gazelle"?.90:.20));
  }
  const g=a.added.find(x=>x.id.endsWith("/GROUP/48"));
  assert.ok(g&&"members" in g.group);
  const visible=g.group.members[0];
  assert.equal(gazelleStateAt(visible,11559).action,"walk");
  assert.ok(greatCircleDistance(gazelleStateAt(visible,11559).position,gazelleStateAt(visible,11561).position)>.25);
  assert.deepEqual(worldFaunaDensityAt(right),b);
  assert.deepEqual(worldFaunaDensityAt(left),a);
});
