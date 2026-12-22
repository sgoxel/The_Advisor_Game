import assert from "node:assert/strict";
import {test} from "node:test";
import {captureNativeForestShrubs,nativeForestDressingHalo,planNativeForestThemedDressing,
  type ForestDressingBillboardSnapshot} from "../src/forest-dressing-native.ts";
import {forestCoverForTile} from "../src/forest-cover.ts";
import {forestTextureAt} from "../src/forest-texture.ts";
import {billboardGuardRadius} from "../src/ground-billboard-data.ts";
import {MEDIEVAL_WORLD_PROP_RECIPES} from "../src/medieval-world-prop-recipes.ts";
import {SOURCE_PRESENTATION_POLE_DISTANCE,SOURCE_PRESENTATION_WIDTH,wrapSourceX} from "../src/planet.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
import {finalSurfaceAt,finalSurfaceLocalSlopeAt,tileForPosition,WORLD_SEED,type Tile} from "../src/world.ts";

test("3m native halo visits each wrapped finest neighbour exactly once and refuses unsupportable edges",()=>{
  const half=SOURCE_PRESENTATION_WIDTH/2,t=tileForPosition(half-.7,10600.7);
  const halo=nativeForestDressingHalo(t);assert.ok(halo);
  assert.equal(halo.tiles[0].key,t.key);
  assert.equal(new Set(halo.tiles.map(q=>q.key)).size,9);
  assert.equal(halo.tiles.filter(q=>q.minX===-half).length,3);
  const maxMetric=Math.max(sourceUnitsPerMetreAt(halo.bounds.z0).x,sourceUnitsPerMetreAt(halo.bounds.z1).x);
  assert.ok(Math.abs((halo.bounds.x1-t.minX-t.size)/maxMetric-3)<1e-8);
  assert.ok(Math.abs((t.minZ-halo.bounds.z0)/sourceUnitsPerMetreAt(t.minZ).z-3)<1e-8);
  assert.equal(nativeForestDressingHalo(tileForPosition(0,SOURCE_PRESENTATION_POLE_DISTANCE-1)),undefined);
  assert.equal(nativeForestDressingHalo(tileForPosition(t.minX,t.minZ,16)),undefined);
  assert.equal(nativeForestDressingHalo({...t,key:t.key+"/foreign"}),undefined);
  // A floating round trip through the globe must not invalidate an exact L17 x.
  assert.ok(nativeForestDressingHalo(tileForPosition(-81949,-26239)));
});

const tile=tileForPosition(-81955,-26247),halo=nativeForestDressingHalo(tile)!;
const billboards=new Map<string,ForestDressingBillboardSnapshot>();
function fixture(tileSet:readonly Tile[]=halo.tiles){
  for(const t of tileSet)if(!billboards.has(t.key)){
    const q=captureNativeForestShrubs(t,100+billboards.size);assert.ok(q);billboards.set(t.key,q);
  }
  return {currentSerial:(q:Tile)=>billboards.get(q.key)?.serial,billboards:(q:Tile)=>billboards.get(q.key)};
}
test("actual Alderwick woodland keeps seeded crest ownership, exact foot height and native shrub clearance",()=>{
  const source=fixture(),rows=planNativeForestThemedDressing(tile,source,"baseline");
  assert.equal(rows.length,1);const p=rows[0];
  assert.equal(p.model,"forest-fern");assert.equal(p.variant,2);assert.equal(p.owner,tile.key);
  assert.equal(p.anchorKey,WORLD_SEED+"/FOREST/TREE/-52496/291381/ground-fringe-v1");
  assert.ok(forestCoverForTile(tile).patches.some(q=>p.anchorKey.startsWith(q.code+"/")));
  assert.equal(p.y,finalSurfaceAt(p.x,p.z).groundHeight);
  assert.ok([...billboards.values()].reduce((n,q)=>n+q.roots.length,0)>20);
  const m=sourceUnitsPerMetreAt(tile.minZ+1);
  const [width,depth]=MEDIEVAL_WORLD_PROP_RECIPES[p.model].footprintM;
  const c=Math.abs(Math.cos(p.yaw)),s=Math.abs(Math.sin(p.yaw));
  for(const q of billboards.values())for(const root of q.roots){
    const radius=billboardGuardRadius(root)+.46;
    assert.ok(Math.abs(wrapSourceX(p.x-root.x))/m.x>=radius+(width*c+depth*s)/2+.08||
       Math.abs(p.z-root.z)/m.z>=radius+(width*s+depth*c)/2+.08);
  }
  assert.deepEqual(planNativeForestThemedDressing(tile,source,"baseline"),rows);
});

test("three adjoining real Alderwick forest owners rise from 5 to 18 decorations only in their measured dense stand",()=>{
  const tiles=[[-81955,-26239],[-81955,-26237],[-81957,-26239]].map(([x,z])=>tileForPosition(x,z));
  const source=fixture(tiles.flatMap(t=>nativeForestDressingHalo(t)!.tiles));
  const placed=new Set<string>();
  for(const [i,t] of tiles.entries()){
    for(const a of [.5,1.5])for(const b of [.5,1.5])
      assert.ok(forestTextureAt(t.minX+a,t.minZ+b)>.90);
    const base=planNativeForestThemedDressing(t,source,"baseline"),adaptive=planNativeForestThemedDressing(t,source);
    assert.equal(base.length,[1,1,3][i]);assert.equal(adaptive.length,6);
    assert.deepEqual(adaptive.slice(0,base.length),base);
    assert.deepEqual(planNativeForestThemedDressing(t,source),adaptive);
    const real=forestCoverForTile(t).patches,ownerKeys=new Set(real.map(q=>q.code+"/ground-fringe-v1"));
    for(const row of adaptive){
      assert.equal(row.owner,t.key);assert.ok(ownerKeys.has(row.anchorKey));
      assert.ok(!placed.has(row.id));placed.add(row.id);
      assert.ok(row.x>=t.minX&&row.x<t.minX+t.size&&row.z>=t.minZ&&row.z<t.minZ+t.size);
      assert.equal(row.y,finalSurfaceAt(row.x,row.z).groundHeight);
      assert.ok(["forest-fern","rotting-stump","fallen-branch"].includes(row.model));
    }
  }
  assert.equal(placed.size,18);
});

test("native patchy forest, sharp grade and ocean do not borrow a dense stand's quota",()=>{
  const sparse=tileForPosition(-81943,-26283),sharp=tileForPosition(-48781,11899),wet=tileForPosition(1,1);
  const probes=(t:Tile)=>[.5,1.5].flatMap(a=>[.5,1.5].map(b=>[t.minX+a,t.minZ+b] as const));
  const strengths=probes(sparse).map(q=>forestTextureAt(...q));
  assert.ok(strengths.some(p=>p>.74)&&strengths.filter(p=>p<.35).length===2);
  assert.equal(forestCoverForTile(sparse).patches.length,5);
  assert.ok(probes(sharp).every(q=>finalSurfaceLocalSlopeAt(...q)>.49));
  assert.ok(probes(wet).every(q=>finalSurfaceAt(...q).water.kind==="ocean"));
  const source=fixture([sparse,sharp,wet].flatMap(t=>nativeForestDressingHalo(t)!.tiles));
  assert.ok(planNativeForestThemedDressing(sparse,source).length<=2);
  assert.deepEqual(planNativeForestThemedDressing(sharp,source),[]);
  assert.deepEqual(planNativeForestThemedDressing(wet,source),[]);
});

test("missing, stale, foreign or withdrawn 3m neighbour snapshot cannot certify any forest art",()=>{
  const source=fixture(),victim=halo.tiles[1],real=source.billboards(victim);assert.ok(real);
  for(const incomplete of [undefined,{...real,serial:real.serial+1},{...real,seed:"other-seed"},
    {...real,tileKey:tile.key}]){
    assert.deepEqual(planNativeForestThemedDressing(tile,{...source,
      billboards(q:Tile){return q.key===victim.key?incomplete:source.billboards(q);}}),[]);
  }
  let calls=0;
  assert.deepEqual(planNativeForestThemedDressing(tile,{...source,currentSerial(q){
    const n=source.currentSerial(q);
    return q.key===tile.key&&++calls>1&&n!==undefined?n+1:n;
  }}),[]);
});
