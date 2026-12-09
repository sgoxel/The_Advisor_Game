import assert from "node:assert/strict";
import test from "node:test";
import { heroGroundCoverForTile, HERO_GROUND_COVER_LIMITS } from "../src/hero-ground-cover.ts";
import { buildVegetationGeometry } from "../src/vegetation-render.ts";
import { tileForPosition } from "../src/world.ts";
import { SOURCE_PRESENTATION_WIDTH, lonLatToSource } from "../src/planet.ts";
import { GRASS_ATLAS, grassWhiteUv, makeGrassBladeAtlas } from "../src/grass-blade-atlas.ts";
import { sourceUnitsPerMetreAt } from "../src/physical-scale.ts";

type Surface = NonNullable<Parameters<typeof heroGroundCoverForTile>[1]> extends (...args: any[]) => infer V ? V : never;
const meadow: Surface = {
  water:{kind:"none",level:0,flowX:0,flowZ:0},
  walkable:true,traversal:"open",deckHeight:null,reservedUse:null,
  vegetationDensityScale:1,groundMaterial:"Meadow",groundHeight:27
};
const tile = {size:2,minX:0,minZ:0};

test("Hero terrain gets bounded, deterministic grass and shrubs rather than a different tree scatter", () => {
  const a = heroGroundCoverForTile(tile,()=>meadow);
  assert.ok(a.plants.some(p=>p.kind==="shrub"));
  assert.ok(a.plants.some(p=>p.kind==="grass"));
  assert.ok(a.plants.length <= a.candidateCount && a.candidateCount <= HERO_GROUND_COVER_LIMITS.candidateCount);
  assert.ok(a.plants.every(p=>p.x>=0 && p.x<2 && p.z>=0 && p.z<2 && p.y===27 && p.heightM<1));
  assert.deepEqual(a,heroGroundCoverForTile(tile,()=>meadow));
  const alias=heroGroundCoverForTile({...tile,minX:SOURCE_PRESENTATION_WIDTH},()=>meadow);
  assert.equal(alias.plants.length,a.plants.length);
  for(const [i,{x,...shape}] of alias.plants.entries()){
    const {x:originalX,...originalShape}=a.plants[i];
    assert.ok(Math.abs(x-SOURCE_PRESENTATION_WIDTH-originalX)<1e-9);
    assert.equal(shape.variant,originalShape.variant);
    assert.equal(shape.kind,originalShape.kind);
    assert.equal(shape.z,originalShape.z);
    assert.ok(Math.abs(shape.radiusM-originalShape.radiusM)<1e-7);
    assert.ok(Math.abs(shape.heightM-originalShape.heightM)<1e-7);
  }
  assert.deepEqual(heroGroundCoverForTile({...tile,size:4},()=>{throw Error("not a Hero tile");}),
    {plants:[],candidateCount:0});
});

test("roads, wet ground, decks, reservations and non-walkable surfaces reject ground plants",()=>{
  const fields: Partial<Surface>[] = [
    {groundMaterial:"Road"}, {traversal:"road"}, {deckHeight:1}, {reservedUse:"plot"},
    {groundMaterial:"Settlement"}, {walkable:false}, {vegetationDensityScale:0},
    {water:{...meadow.water,kind:"lake"}},
  ];
  for(const patch of fields)
    assert.equal(heroGroundCoverForTile(tile,()=>({...meadow,...patch})).plants.length,0);
  // A plant centred on a dry patch must also stay within it.
  const full=heroGroundCoverForTile(tile,()=>meadow).plants;
  const selected=full[Math.floor(full.length/2)];
  const partial = heroGroundCoverForTile(tile,(x,z)=>Math.hypot(x-selected.x,z-selected.z)<.015
    ? meadow : {...meadow,walkable:false});
  assert.deepEqual(partial.plants,[]);
});


test("the fixed Alderwick countryside tile actually emits both forms in the existing nature mesh",()=>{
  const t=tileForPosition(-48893,11661), view=buildVegetationGeometry(t);
  assert.equal(t.size,2);
  assert.ok(view.telemetry.grassTufts>0 && view.telemetry.shrubs>0);
  assert.equal(view.telemetry.drawCalls,1);
  assert.equal(view.telemetry.triangles,view.geometry.indices.length/3);
  assert.ok(view.telemetry.triangles<=8192);
  assert.ok(view.geometry.positions.every(Number.isFinite));
  assert.equal(view.telemetry.estimatedBytes,view.geometry.positions.byteLength+view.geometry.normals.byteLength
    +view.geometry.colors.byteLength+view.geometry.indices.byteLength+(view.geometry.uvs?.byteLength??0));
  assert.ok(view.geometry.positions.length/3 < view.geometry.indices.length*.82,
    "paired upward blade triangles still share vertices; shrub facets keep their color and normal");
  assert.ok(view.geometry.indices.every(i=>i<view.geometry.positions.length/3));
  assert.deepEqual(view,buildVegetationGeometry(t));
  const nextDetail=buildVegetationGeometry(tileForPosition(-48893,11661,16));
  assert.equal(nextDetail.telemetry.grassTufts,0);
  assert.equal(nextDetail.telemetry.shrubs,0);
});

test("the reported phone meadow has substantial raised cover without exceeding the tile budget",()=>{
  const pos=lonLatToSource(73.96864*Math.PI/180,11.11688*Math.PI/180), tile=tileForPosition(pos.x,pos.z);
  const {geometry:g,telemetry:t}=buildVegetationGeometry(tile), units=sourceUnitsPerMetreAt(pos.z);
  assert.ok(t.grassTufts>100 && t.shrubs>0 && t.drawCalls===1);
  assert.ok(t.visibleInstances<=t.maxInstances && t.triangles<=t.maxTriangles);
  const n=100, pixels=new Uint8Array(n*n), span=6;
  const ax=pos.x-tile.minX-tile.size/2-span*units.x/2,az=pos.z-tile.minZ-tile.size/2-span*units.z/2;
  const point=(i:number)=>[(g.positions[i*3]-ax)*n/(span*units.x),(g.positions[i*3+2]-az)*n/(span*units.z)];
  const side=(a:number[],b:number[],x:number,z:number)=>(b[0]-a[0])*(z-a[1])-(b[1]-a[1])*(x-a[0]);
  const atlas=makeGrassBladeAtlas(), {width,height}=GRASS_ATLAS;
  assert.ok(g.uvs && g.uvs.length===g.positions.length/3*2);
  const alpha=(u:number,v:number)=>atlas[(Math.floor(v*height)*width+Math.floor(u*width))*4+3];
  assert.equal(alpha(...grassWhiteUv),255);
  const start=g.indices.length-3*(6*t.grassTufts+36*t.shrubs);
  assert.ok(g.indices.subarray(0,start).every(id=>alpha(g.uvs![id*2],g.uvs![id*2+1])===255),
    "existing trees and rocks must not use the cutout");
  for(let i=start;i<g.indices.length;i+=3){
    const ids=[g.indices[i],g.indices[i+1],g.indices[i+2]];
    const [a,b,c]=ids.map(point);
    const area=side(a,b,c[0],c[1]);
    if(area>=0)continue;
    const loX=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0]))),hiX=Math.min(n-1,Math.floor(Math.max(a[0],b[0],c[0])));
    const loZ=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1]))),hiZ=Math.min(n-1,Math.floor(Math.max(a[1],b[1],c[1])));
    for(let z=loZ;z<=hiZ;z++)for(let x=loX;x<=hiX;x++){
      const w=[side(b,c,x+.5,z+.5)/area,side(c,a,x+.5,z+.5)/area,side(a,b,x+.5,z+.5)/area];
      if(w.some(k=>k<0))continue;
      const u=ids.reduce((sum,id,j)=>sum+w[j]*g.uvs![id*2],0),v=ids.reduce((sum,id,j)=>sum+w[j]*g.uvs![id*2+1],0);
      if(alpha(u,v)>=128)pixels[z*n+x]=1;
    }
  }
  const occupied=pixels.reduce((a,b)=>a+b,0)/(n*n);
  assert.ok(t.triangles<=2178 && t.estimatedBytes<=194832,
    "more varied spacing should not increase the previous draft's pinned tile geometry");
  assert.ok(occupied>=.53 && occupied<=.70,`actual cover in the pinned 6 m meadow: ${occupied}`);
});
