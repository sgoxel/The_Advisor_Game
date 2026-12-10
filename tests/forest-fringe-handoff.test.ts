import assert from "node:assert/strict";
import test from "node:test";
import { buildTile } from "../src/geometry.ts";
import { rebuildNaturalSurface } from "../src/natural-surface-mesh.ts";
import { lonLatToSource } from "../src/planet.ts";
import { tileForPosition } from "../src/world.ts";

const EMPTY = {positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()};
const pin = (lon: number, lat: number, level: number) => {
  const p=lonLatToSource(lon*Math.PI/180,lat*Math.PI/180);
  return tileForPosition(p.x,p.z,level);
};

test("mixed dry conifer shares parent pigment only at supported terrain zoom tiers",()=>{
  for(const [lon,lat,level,triangles] of [[-87.90,-49.15,10,8704],[-87.73,-49.29,9,640]] as const){
    const tile=pin(lon,lat,level), native=rebuildNaturalSurface(tile,EMPTY);
    assert.equal(native.replaced,false);
    const {terrain}=buildTile(tile), t=terrain.forestCoarseTint;
    assert.equal(terrain.indices.length/3,triangles);
    assert.ok(t);
    assert.equal(t.byteLength,terrain.colors.byteLength);
    let changed=0;
    for(let i=0;i<t.length/4;i++){
      assert.equal(t[i*4+3],160);
      const v=t.subarray(i*4,i*4+3), c=terrain.colors.subarray(i*4,i*4+3);
      if(!v.some((ch,j)=>ch!==c[j]))continue;
      changed++;
      assert.equal(terrain.colors[i*4+3],0,"base road/wet detail marker was retinted");
      assert.ok(Math.abs(terrain.positions[3*i])<tile.size/2 &&
        Math.abs(terrain.positions[3*i+2])<tile.size/2,"tile border tint changed");
    }
    assert.ok(changed>0,"paired detail tier needs a parent pigment witness");
  }
});

test("legacy adaptive forest/shore and ordinary arid terrain never use the new pigment tag",()=>{
  for(const [lon,lat] of [[-60,-65],[-30,-61],[-76,-35],[-56,-13]] as const){
    for(const level of [9,10]){
      const tile=pin(lon,lat,level), native=rebuildNaturalSurface(tile,EMPTY);
      const g=native.replaced?native.geometry:buildTile(tile).terrain,t=g.forestCoarseTint;
      if(!t)continue;
      for(let i=3;i<t.length;i+=4)assert.notEqual(t[i],160);
    }
  }
});
