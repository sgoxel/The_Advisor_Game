import {test} from "node:test";
import assert from "node:assert/strict";
import {nativeSwampSampleAt,planNativeSwampTile,permitsSwampGround,swampWetness,sampleSwampMaterial,
  SWAMP_TILE_PROBE_LIMIT,type SwampWetEvidence} from "../src/swamp-biome.ts";
import {finalSurfaceAt,finalSurfaceEvidenceAnchors,tileForPosition,WORLD_SEED} from "../src/world.ts";
import {forestCoverForTile} from "../src/forest-cover.ts";
import {SOURCE_PRESENTATION_WIDTH} from "../src/planet.ts";
const wetA=tileForPosition(-22025,30043),wetB=tileForPosition(-22025,30045);
const sample=(t:ReturnType<typeof tileForPosition>)=>{const r=planNativeSwampTile(t);assert.ok(r);return r;};
const original=[54,98,52] as const;

test("real Alderwick wet woodland uses two native forest owners and verified drainage stage instead of claiming all wet forests",()=>{
  const a=sample(wetA),b=sample(wetB);
  assert.equal(WORLD_SEED,"ADVISOR-0126-ALDERWICK");
  assert.equal(a.theme,"wet-woodland");assert.equal(b.theme,"wet-woodland");
  assert.equal(a.nativeTreeCount,12);assert.equal(b.nativeTreeCount,9);
  assert.equal(a.wetProbeCount,7);assert.equal(b.wetProbeCount,8);
  for(const r of [a,b]){
    assert.equal(r.samples.length,SWAMP_TILE_PROBE_LIMIT);
    assert.ok(r.meanWetness>.35&&r.meanWetness<.55);
    assert.equal(r.nativeTreeCount,forestCoverForTile(r===a?wetA:wetB).patches.length);
    for(const s of r.samples.filter(q=>q.wetness>0)){
      assert.ok(s.bank?.code.endsWith("/MAIN/19"));assert.ok(s.groundY-s.bank!.stageY>3&&s.groundY-s.bank!.stageY<4.1);
      const f=finalSurfaceAt(s.x,s.z);assert.ok(permitsSwampGround(f));assert.equal(s.groundY,f.groundHeight);
    }
  }
  assert.deepEqual(sample(wetA),a);assert.deepEqual(sample(wetB),b);
  assert.equal(planNativeSwampTile({...wetA,key:wetA.key+"/foreign"}),undefined);
  assert.equal(planNativeSwampTile(tileForPosition(wetA.minX,wetA.minZ,16)),undefined);
});

test("dry dense forest and elevated inland river-adjacent forest stay unchanged",()=>{
  const dry=sample(tileForPosition(-81955,-26239)),raised=sample(tileForPosition(-16101,33049));
  assert.equal(dry.nativeTreeCount,14);assert.equal(raised.nativeTreeCount,8);
  for(const r of [dry,raised]){
    assert.equal(r.theme,"forest");assert.equal(r.meanWetness,0);
    const x=r.minX+1,z=r.minZ+1;
    assert.deepEqual(sampleSwampMaterial(r,x,z,finalSurfaceAt(x,z),original,.85,.5),
      {color:original,roughness:.85,normalStrength:.5,wetness:0});
  }
  assert.ok(raised.samples.some(s=>s.bank&&s.groundY-s.bank.stageY>20));
});

test("shared native edge has identical wetness and muddy palette; actual water, deck and road never inherit swamp paint",()=>{
  const a=sample(wetA),b=sample(wetB);
  assert.deepEqual(a.samples.slice(6),b.samples.slice(0,3));
  const x=a.minX+.65,z=a.minZ+a.size,ground=finalSurfaceAt(x,z);
  const am=sampleSwampMaterial(a,x,z,ground,original,.85,.5),bm=sampleSwampMaterial(b,x,z,ground,original,.85,.5);
  assert.deepEqual(am,bm);assert.ok(am.wetness>.4);
  assert.ok(am.color[0]>original[0]&&am.color[1]<original[1]&&am.color[2]<original[2]);
  assert.ok(am.roughness<.85&&am.roughness>.47);assert.ok(am.normalStrength<.5&&am.normalStrength>.34);
  const protectedSurfaces=[
    {...ground,water:{...ground.water,kind:"river" as const,level:ground.groundHeight+.24}},
    {...ground,deckHeight:ground.groundHeight+1,material:"Bridge" as const,traversal:"bridge" as const},
    {...ground,groundMaterial:"Road" as const,material:"Road" as const,traversal:"road" as const},
    {...ground,reservedUse:"authored-site"},{...ground,groundMaterialOwnerId:"site/pad"},
  ];
  for(const f of protectedSurfaces)assert.deepEqual(sampleSwampMaterial(a,x,z,f,original,.85,.5),
    {color:original,roughness:.85,normalStrength:.5,wetness:0});
  const bridge=finalSurfaceEvidenceAnchors().bridge,actual=finalSurfaceAt(bridge.x,bridge.z);
  assert.ok(!permitsSwampGround(actual));
  assert.equal(nativeSwampSampleAt(bridge.x,bridge.z)?.wetness,0);
  assert.equal(nativeSwampSampleAt(1,1)?.wetness,0);
});

test("synthetic swamp criteria veto slope, cold, arid, warm dry woodland, high ground and below water stage",()=>{
  const r=sample(wetA),s=r.samples[4],g=finalSurfaceAt(s.x,s.z);
  const e:SwampWetEvidence={ground:g,climate:{moisture:.8,temperatureC:12,forestFamily:"temperate-deciduous-mixed",frozen:false,ruggedness:.06},
    standDensity:.8,slope:.01,bankEdgeSource:2,floodStageY:g.groundHeight-1};
  assert.ok(swampWetness(e)>.9);
  for(const bad of [{slope:.14},{bankEdgeSource:19},{floodStageY:g.groundHeight+1},{floodStageY:g.groundHeight-8},
    {climate:{...e.climate,frozen:true}},{climate:{...e.climate,moisture:.38}},
    {climate:{...e.climate,forestFamily:"warm-dry-woodland" as const}},
    {ground:{...g,vegetationDensityScale:.4}},
    {ground:{...g,deckHeight:g.groundHeight+1}}])
    assert.equal(swampWetness({...e,...bad}),0);
  assert.deepEqual(nativeSwampSampleAt(s.x+SOURCE_PRESENTATION_WIDTH,s.z),nativeSwampSampleAt(s.x,s.z));
});
