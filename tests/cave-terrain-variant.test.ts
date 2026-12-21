import test from "node:test";
import assert from "node:assert/strict";
import type {Geometry,TileGeometry} from "../src/geometry-core.ts";
import {buildTile} from "../src/geometry-core.ts";
import {buildInspectionNativeIndex} from "../src/inspection-native-index.ts";
import {buildCaveTerrainVariant,type CaveTerrainProvenance} from "../src/cave-terrain-variant.ts";
import {rebuildNaturalSurface} from "../src/natural-surface-mesh.ts";
import {refineTileSurfacePresentation} from "../src/surface-refinement.ts";
import {convertTileGeometryToEnu,tilePatchOrigin} from "../src/render-frame.ts";
import {positionToEnu,sourceToLonLat,CANONICAL_METRES_PER_SOURCE_UNIT as SCALE} from "../src/planet.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
import {tileForPosition} from "../src/world.ts";
import {appendWildernessGeometry} from "../src/wilderness-geometry.ts";

const empty=():Geometry=>({positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()});
const volume={halfWidth:1.55,depth:4.25,clearance:2.45};
test("the rewritten buffer preserves side/roof and non-ground triangles and forwards exact adaptive support ranges",()=>{
  const positions=Float32Array.from([-3,0,-2,3,0,-2,3,0,6,-3,0,6, -1,8,1,1,8,1,0,8,2, -.5,-2,1,.5,-2,1,0,-2,2]);
  const n=positions.length/3;
  const g:Geometry={positions,normals:Float32Array.from({length:n*3},(_,i)=>i%3===1?1:0),
    colors:Uint8Array.from({length:n*4},(_,i)=>i),uvs:Float32Array.from({length:n*2},(_,i)=>i*.0625),
    forestCoarseTint:Uint8Array.from({length:n*4},(_,i)=>i+32),
    indices:Uint32Array.from([0,2,1,0,3,2,4,6,5,7,9,8])};
  const original=Array.from(g.indices),cut=buildCaveTerrainVariant(g,{kind:"adaptive-prefix",surfaceVertices:7},
    (x,y,inward)=>({x,y,inward}),volume);
  assert.ok(cut);
  assert.equal(cut.changedTriangles,2);
  assert.deepEqual(Array.from(g.indices),original);
  assert.deepEqual(Array.from(cut.geometry.indices.slice(-6)),[4,6,5,7,9,8]);
  assert.equal(cut.surfaceRanges.at(-1)![1],cut.geometry.indices.length-3);
  assert.ok(cut.geometry.indices.some(i=>i>=n),"new clipped vertices still count as authoritative terrain");
  const m=cut.geometry.positions.length/3;
  assert.equal(cut.geometry.colors.length,m*4);
  assert.equal(cut.geometry.uvs?.length,m*2);
  assert.equal(cut.geometry.forestCoarseTint?.length,m*4);
  const index=buildInspectionNativeIndex({...cut.geometry,surfaceRanges:cut.surfaceRanges},cut.topVertexCount,[],1);
  assert.ok(index);
  assert.equal(index.support(0,-1)?.heightM,0);
  assert.equal(index.support(2,1)?.heightM,0);
  assert.equal(index.support(0,1.3)?.heightM,8,"uncut valid hill survives; visual-only underlay never substitutes");
  assert.equal(index.support(0,2.55),undefined);
  assert.equal(index.support(0,5)?.heightM,0);
  assert.equal(buildCaveTerrainVariant(g,{kind:"tagged",ranges:[[0,6],[3,9]]},(x,y,inward)=>({x,y,inward}),volume),undefined);
});

test("actual Alderwick cave tiles produce a bounded mouth aperture in the same terrain indexed for collision",()=>{
  const site={x:-49311.80151002818,z:21600.567586849484,y:24.260395984444234,yaw:.32622346243664074};
  const owner=tileForPosition(site.x,site.z,17);
  const marker:TileGeometry={terrain:empty(),structures:empty(),detail:empty(),nature:empty()};
  appendWildernessGeometry(owner,marker);
  const r=marker.caveMouthReceipts?.find(v=>v.interiorId==="ADVISOR-0126-ALDERWICK/COUNTRYSIDE/-193/84/0/ENTRANCE");
  assert.ok(r&&r.sourceX===site.x&&r.sourceZ===site.z&&r.thresholdHeightM===site.y&&r.yawRad===site.yaw);
  const {x:sx,z:sz}=sourceUnitsPerMetreAt(site.z),c=Math.cos(site.yaw),s=Math.sin(site.yaw);
  const at=(x:number,z:number)=>[site.x+(x*c-z*s)*sx,site.z+(x*s+z*c)*sz] as const;
  const cache=new Map<string,{base:ReturnType<typeof buildInspectionNativeIndex>;edited:ReturnType<typeof buildInspectionNativeIndex>;toMetres(x:number,z:number):readonly [number,number];changed:number}>();
  function point(x:number,z:number){
    const [a,b]=at(x,z),tile=tileForPosition(a,b,17);
    if(!cache.has(tile.key)){
      const natural=rebuildNaturalSurface(tile,empty());
      const data=buildTile(tile,{skipBaseTerrain:natural.replaced});
      if(natural.replaced)data.terrain=natural.geometry;
      refineTileSurfacePresentation(tile,data,natural.replaced,natural.waterBoundary4);
      convertTileGeometryToEnu(tile,data);
      const origin=tilePatchOrigin(tile);
      function toMetres(x:number,z:number){const p=positionToEnu({...sourceToLonLat(x,z),elevation:0},origin);return [p.east,-p.north] as const;}
      const [ox,oz]=toMetres(site.x,site.z),[ux,uz]=toMetres(...at(1,0)),[vx,vz]=toMetres(...at(0,1));
      const U=[ux-ox,uz-oz],V=[vx-ox,vz-oz],det=U[0]*V[1]-U[1]*V[0];
      const provenance:CaveTerrainProvenance=natural.replaced?{kind:"adaptive-prefix",surfaceVertices:natural.surfaceVertices}:
        {kind:"tagged",ranges:data.inspectionTerrainTops??[]};
      const cut=buildCaveTerrainVariant(data.terrain,provenance,(x,y,z)=>{
        const dx=x*SCALE-ox,dz=z*SCALE-oz;
        return {x:(dx*V[1]-dz*V[0])/det,inward:(U[0]*dz-U[1]*dx)/det,y:y*SCALE-site.y};
      },volume);
      const base=buildInspectionNativeIndex({...data.terrain,surfaceRanges:data.inspectionTerrainTops},
        natural.replaced?natural.surfaceVertices:0,[],SCALE);
      const edited=cut?buildInspectionNativeIndex({...cut.geometry,surfaceRanges:cut.surfaceRanges},cut.topVertexCount,[],SCALE):base;
      assert.ok(base&&edited,"both unchanged and edited geometry admit a native index");
      cache.set(tile.key,{base,edited,toMetres,changed:cut?.changedTriangles??0});
    }
    const row=cache.get(tile.key)!,world=row.toMetres(a,b);
    return {base:row.base!.support(...world),edited:row.edited!.support(...world)};
  }
  const requiredOutside=[point(0,-1.2),point(2.2,1.65),point(0,5.5)];
  for(const hit of requiredOutside){
    assert.ok(hit.base&&hit.edited);
    assert.ok(Math.abs(hit.base.heightM-hit.edited.heightM)<.005);
  }
  assert.ok(requiredOutside[2].edited!.heightM>site.y+2);
  for(const x of [-.8,0,.8])for(const z of [.6,1,1.6]){
    const hit=point(x,z);
    assert.ok(hit.base,"resident authored terrain covered the route before the cut");
    assert.equal(hit.edited,undefined,"only the overlaid threshold strip loses its outdoor tread");
  }
  assert.ok([...cache.values()].some(v=>v.changed>0));
});
