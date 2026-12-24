import {swampReleaseTile,swampReleaseWeight,FOREST_BIOME_RELEASE_SEED} from "../src/forest-biome-release.ts";
import {test} from "node:test";
import assert from "node:assert/strict";
import {buildTile,type Geometry} from "../src/geometry.ts";
import {rebuildNaturalSurface} from "../src/natural-surface-mesh.ts";
import {refineTileSurfacePresentation} from "../src/surface-refinement.ts";
import {prepareNativeSwampPigment,prepareReleasedNativeSwampPigment,swampTerrainTint} from "../src/swamp-biome.ts";
import {terrainSurfaceKind,SURFACE_KIND} from "../src/surface-detail.ts";
import {tileForPosition,finalSurfaceAt,finalSurfaceEvidenceAnchors,type Tile} from "../src/world.ts";
import {forestCoverForTile} from "../src/forest-cover.ts";
const empty:Geometry={positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()};
function renderNative(t:Tile,paint:boolean){
  const swamp=paint?prepareReleasedNativeSwampPigment(t):undefined;
  const n=rebuildNaturalSurface(t,empty,swamp);
  const base=buildTile(t,{skipBaseTerrain:n.replaced,fpsFoliage:true,swamp});
  if(n.replaced)base.terrain=n.geometry;
  return {terrain:refineTileSurfacePresentation(t,base,n.replaced,n.waterBoundary4).terrain,
    natural:n,swamp};
}
const aTile=tileForPosition(-22025,30043),bTile=tileForPosition(-22025,30045);
const color=(g:Geometry,v:number)=>Array.from(g.colors.slice(v*4,v*4+3)) as [number,number,number];
function assertSameGeometry(a:Geometry,b:Geometry){
  assert.deepEqual(a.positions,b.positions);assert.deepEqual(a.indices,b.indices);
  assert.deepEqual(a.normals,b.normals);assert.deepEqual(a.uvs,b.uvs);
  assert.deepEqual(a.forestCoarseTint,b.forestCoarseTint);
  assert.equal(a.colors.length,b.colors.length);
  for(let i=3;i<a.colors.length;i+=4)assert.equal(a.colors[i],b.colors[i],"road/water alpha unchanged");
}
function compare(a:Geometry,b:Geometry){
  assertSameGeometry(a,b);let changed=0,mud=0;
  for(let v=0;v<a.positions.length/3;v++){
    const old=color(a,v),now=color(b,v);
    if(now.some((q,k)=>q!==old[k])){
      changed++;
      if(terrainSurfaceKind(now,Math.abs(b.normals[v*3+1]),b.colors[v*4+3]===255)===SURFACE_KIND.mud)mud++;
    }
  }
  return {changed,mud};
}
test("native detail worker's real two swamp surfaces preserve the meshes but carry shader-classified mud",()=>{
  const native=[aTile,bTile].map(t=>renderNative(t,true));
  const seed=FOREST_BIOME_RELEASE_SEED;
  assert.equal(swampReleaseWeight(seed,-22025,30043),1);
  assert.equal(swampReleaseWeight(seed,-22025,30047),.5);
  assert.equal(swampReleaseWeight(seed,-22025,30048),0);
  assert.equal(swampReleaseWeight("OTHER",-22025,30043),0);
  for(const t of [aTile,bTile])assert.deepEqual(prepareReleasedNativeSwampPigment(t),prepareNativeSwampPigment(t));
  const fringe=tileForPosition(-22025,30047),next=tileForPosition(-22025,30049);
  assert(swampReleaseTile(seed,fringe));assert(!swampReleaseTile(seed,next));
  const edge=prepareReleasedNativeSwampPigment(fringe);if(edge)assert(edge.samples.filter(p=>p.z===30048).every(p=>p.wetness===0));
  assert.equal(prepareReleasedNativeSwampPigment(next),undefined);
  for(const [i,t] of [aTile,bTile].entries()){
    const before=renderNative(t,false),after=native[i];
    assert.ok(after.swamp&&after.swamp.samples.length===9);
    assert.ok(before.natural.replaced&&after.natural.replaced);
    const counts=compare(before.terrain,after.terrain);
    assert.ok(counts.changed>200&&counts.mud>counts.changed*.60);
    assert.equal(forestCoverForTile(t).patches.length,[12,9][i]);
    // Both adaptive and ordinary fallback use the same receipt; the optional
    // shape remains byte-identical even if a future native feature selects it.
    const ordinary0=buildTile(t).terrain,ordinary1=buildTile(t,{swamp:after.swamp}).terrain;
    const basic=compare(ordinary0,ordinary1);assert.ok(basic.changed>0);
  }
  // Compare only actual visible top vertices whose canonical edge positions
  // exist in both adaptive meshes (one side may have additional bank samples).
  const common=new Map<number,[number,number,number]>();
  const [a,b]=native.map(x=>x.terrain);
  for(let v=0;v<a.positions.length/3;v++)
    if(a.positions[v*3+2]===1&&a.normals[v*3+1]>.6)common.set(a.positions[v*3],color(a,v));
  let witnesses=0;
  for(let v=0;v<b.positions.length/3;v++)if(b.positions[v*3+2]===-1&&b.normals[v*3+1]>.6){
    const other=common.get(b.positions[v*3]);if(!other)continue;
    assert.deepEqual(color(b,v),other);witnesses++;
  }
  assert.ok(witnesses>=5);
});
test("dry and elevated native forests have no receipt and render byte-identically",()=>{
  for(const p of [[-81955,-26239],[-16101,33049]] as const){
    const t=tileForPosition(...p),a=renderNative(t,false),b=renderNative(t,true);
    assert.equal(b.swamp,undefined);assert.deepEqual(a.terrain,b.terrain);
  }
});
test("actual composed bridge and water prevent mud even with a wet neighbouring/interpolated receipt",()=>{
  const p=prepareNativeSwampPigment(aTile);assert.ok(p);
  const point=finalSurfaceEvidenceAnchors().bridge,f=finalSurfaceAt(point.x,point.z);
  const fake={...p,minX:point.x-1,minZ:point.z-1};
  const rgb=[112,92,62] as const;
  assert.deepEqual(swampTerrainTint(fake,point.x,point.z,f,rgb),rgb);
  const ocean=finalSurfaceAt(1,1),o={...p,minX:0,minZ:0};
  assert.equal(ocean.water.kind,"ocean");assert.deepEqual(swampTerrainTint(o,1,1,ocean,rgb),rgb);
  const natural=finalSurfaceAt(aTile.minX+1,aTile.minZ+1);
  const road={...natural,groundMaterial:"Road" as const,material:"Road" as const,traversal:"road" as const};
  assert.deepEqual(swampTerrainTint(p,aTile.minX+1,aTile.minZ+1,road,rgb),rgb);
  // A future sparse native render-channel type cannot silently authorize mud.
  const {water,groundHeight,groundMaterial,vegetationDensityScale}=natural;
  assert.deepEqual(swampTerrainTint(p,aTile.minX+1,aTile.minZ+1,{water,groundHeight,groundMaterial,vegetationDensityScale},rgb),rgb);
});
