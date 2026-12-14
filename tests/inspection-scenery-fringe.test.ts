import assert from "node:assert/strict";
import test from "node:test";
import {inspectionHalo,inspectionTerrainCoverageView} from "../src/inspection-view.ts";
import {inspectionSceneryFringe} from "../src/inspection-terrain-streaming.ts";
import {tileAt,tileForPosition,selectTiles,featuresFor} from "../src/world.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as METRES,wrapSourceX} from "../src/planet.ts";

import {buildTile} from "../src/geometry.ts";
import {villages} from "../src/geography.ts";

const inside=(point:{x:number;z:number},t:ReturnType<typeof tileAt>)=>
  Math.abs(wrapSourceX(point.x-t.minX-t.size/2))<t.size/2&&point.z>=t.minZ&&point.z<t.minZ+t.size;

test("the FPS far scenery selection is deterministic, bounded and disjoint",()=>{
  const center={x:-30827,z:14950}, frame=new LocalRenderFrame(center.x,center.z);
  const near=inspectionHalo(tileForPosition(center.x,center.z))!;
  for(const touch of [false,true])for(const distance of [500,2000]){
    const coverage=selectTiles(inspectionTerrainCoverageView(center,16/9,900,touch,distance),675,16);
    const far=inspectionSceneryFringe(coverage,near,39,tileAt);
    assert.ok(far.length>0&&far.length<=39);
    assert.deepEqual(far,inspectionSceneryFringe(coverage,near,39,tileAt));
    for(const [i,a] of far.entries()){
      assert.ok(a.size<=512);
      for(const b of [...near,...far.slice(i+1)]){
        const small=a.size<=b.size?a:b, large=small===a?b:a;
        assert.equal(inside({x:small.minX+small.size/2,z:small.minZ+small.size/2},large),false);
      }
    }
    for(const angle of [0,Math.PI/3,Math.PI/2,Math.PI,3*Math.PI/2]){
      const radius=distance*.9/METRES;
      const p=frame.renderToSource(Math.sin(angle)*radius,Math.cos(angle)*radius);
      assert.ok(far.some(t=>inside(p,t)),`misses ${distance}m at angle ${angle}, touch=${touch}`);
    }
  }
});

test("High supplements omitted canonical residences without duplicating map residences",()=>{
  const village=villages[0], leaf=tileForPosition(village.x,village.z);
  const level=11, factor=2**(leaf.level-level);
  const tile=tileAt(level,Math.floor(leaf.x/factor),Math.floor(leaf.z/factor));
  const current=featuresFor(tile), full=featuresFor(tile,true);
  const extra=full.filter(f=>f.fpsSupplement);
  assert.ok(extra.length>0);
  assert.equal(new Set(full.map(f=>f.code)).size,full.length);
  assert.deepEqual(full.filter(f=>!f.fpsSupplement),current);
  assert.ok(extra.every(f=>f.kind==="residence"&&inside(f,tile)&&!current.some(c=>c.code===f.code)));
  const added=buildTile(tile,{skipBaseTerrain:true}).fpsDistantHomes;
  assert.equal(added?.indices.length,extra.length*60,"two open-bottom box silhouettes per added residence");
});
