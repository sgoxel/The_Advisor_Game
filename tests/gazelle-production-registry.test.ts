import assert from "node:assert/strict";
import test from "node:test";
import { WORLD_FOUNDATION_VERSION, WORLD_SEED } from "../src/config.ts";
import { GAZELLE_FOOTPRINT_M, GAZELLE_TERRITORY_LEVEL, resolveGazelleHerd, type GazelleSite } from "../src/gazelle-herd.ts";
import { gazelleModel } from "../src/gazelle-model.ts";
import { gazelleRegistryLookup } from "../src/gazelle-worker.ts";
import { roads, villages } from "../src/geography.ts";
import { canonicalCell, sourceToLonLat, wrapSourceX } from "../src/planet.ts";
import { roadNormalSource } from "../src/road-dimensions.ts";
import { outsideIntercityWildlifeExclusion, wildlifeLegOutsideIntercityRoad } from "../src/world-core.ts";
import { gazelleSiteAt } from "../src/world-gazelles.ts";

test("the measured gazelle body fits the protected-road margin in both detail tiers and poses",()=>{
  for (const tier of ["hero","close"] as const) for (const pose of ["upright","graze"] as const) {
    const values=gazelleModel(tier,pose).positions;
    for (let i=0;i<values.length;i+=3) assert.ok(Math.hypot(values[i],values[i+2])<=GAZELLE_FOOTPRINT_M);
  }
  const [a,b]=roads[0].centerline!, dx=wrapSourceX(b.x-a.x),dz=b.z-a.z;
  const centre={x:wrapSourceX(a.x+dx/2),z:a.z+dz/2};
  const at=(m:number)=>{
    const n=roadNormalSource(dx,dz,centre.z,Math.abs(m));
    return {x:wrapSourceX(centre.x+Math.sign(m)*n.x),z:centre.z+Math.sign(m)*n.z};
  };
  const west=at(-60),east=at(60),verge=at(25);
  assert.equal(gazelleSiteAt(sourceToLonLat(verge.x,verge.z)).dryNaturalGround,false);
  assert.equal(outsideIntercityWildlifeExclusion(west.x,west.z,GAZELLE_FOOTPRINT_M),true);
  assert.equal(outsideIntercityWildlifeExclusion(east.x,east.z,GAZELLE_FOOTPRINT_M),true);
  assert.equal(wildlifeLegOutsideIntercityRoad(west,east,GAZELLE_FOOTPRINT_M),false);
});

test("invalid continuous legs hold a stationary herd even when all sampled points pass",()=>{
  const p={lon:.7,lat:.3};
  const sample=():GazelleSite=>({terrain:"grassland",freshwaterM:200,gradient:.01,dryNaturalGround:true,outsideSettlement:true,elevation:25});
  const ok=resolveGazelleHerd(p,"gazelle-registry-audit","v1",sample)!;
  let rejected=0;
  const hold=resolveGazelleHerd(p,"gazelle-registry-audit","v1",sample,()=>{rejected++;return false;})!;
  assert.ok(ok?.members.some(m=>m.forageWalk) && rejected>0);
  assert.deepEqual(hold.members.map(m=>[m.code,m.position]),ok.members.map(m=>[m.code,m.position]));
  assert.ok(hold.members.every(m=>!m.forageWalk));
});

test("canonical worker rejects wrong seed or cell, with no fallback herd on dry or reserved pins",()=>{
  const pins=[sourceToLonLat(-48893,11661),{lon:73.96864*Math.PI/180,lat:11.11688*Math.PI/180},
    villages.find(p=>p.name==="Deep Sablewell")!.canonicalPosition];
  for (const point of pins) {
    const query={seed:WORLD_SEED, point, id:canonicalCell(point.lon,point.lat,
      GAZELLE_TERRITORY_LEVEL,WORLD_SEED,WORLD_FOUNDATION_VERSION).id};
    const result=gazelleRegistryLookup(query);
    assert.deepEqual(result,{id:query.id,seed:WORLD_SEED,herd:null,rejected:false});
    assert.deepEqual(gazelleRegistryLookup(query),result);
    assert.equal(gazelleRegistryLookup({...query,seed:"wrong-seed"}).rejected,true);
    assert.equal(gazelleRegistryLookup({...query,id:"other-territory"}).rejected,true);
    assert.equal(gazelleRegistryLookup({...query,point:{lon:NaN,lat:0}}).rejected,true);
  }
});

test("the existing lake-2 wildlife pin resolves a real five-animal territory with no supplied habitat",()=>{
  // Pre-existing frog bank fixture, not a scan for gameplay events. The
  // territory's deterministic anchor is roughly 240 m from the bank pin.
  const point={lon:-2.840048749607889,lat:.6294588751800733};
  const id=canonicalCell(point.lon,point.lat,GAZELLE_TERRITORY_LEVEL,WORLD_SEED,WORLD_FOUNDATION_VERSION).id;
  const a=gazelleRegistryLookup({id,seed:WORLD_SEED,point});
  assert.equal(a.rejected,false);
  assert.equal(a.herd?.members.length,5);
  assert.ok(a.herd?.members.every(m=>m.forageWalk && gazelleSiteAt(m.position).freshwaterM<=400));
  assert.deepEqual(gazelleRegistryLookup({id,seed:WORLD_SEED,point:a.herd!.anchor}),a);
});
