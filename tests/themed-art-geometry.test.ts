import {test} from "node:test";
import assert from "node:assert/strict";
import {themedArtGeometry,themedArtId,type ThemedArtKey} from "../src/themed-art-geometry.ts";
import {MARKET_PROP_KINDS} from "../src/market-prop-art.ts";
import {RESIDENCE_DRESSING_KINDS} from "../src/residence-dressing-art.ts";
import {MEDIEVAL_WORLD_PROP_RECIPES,type MedievalWorldPropKind} from "../src/medieval-world-prop-recipes.ts";
import {MEDIEVAL_POI_DRESSING_ART,type MedievalPoiDressingKind} from "../src/medieval-poi-dressing-art.ts";
test("every published recipe shape fits one small atlas mesh and carries consistent vertex data",()=>{
 const keys:ThemedArtKey[]=[
  {family:"medieval",kind:"barrel",variant:0},{family:"medieval",kind:"barrel",variant:1},
  ...MARKET_PROP_KINDS.flatMap(kind=>([0,1] as const).map(variant=>({family:"market" as const,kind,variant}))),
  ...RESIDENCE_DRESSING_KINDS.flatMap(kind=>([0,1] as const).map(variant=>({family:"residence" as const,kind,variant}))),
  ...(Object.keys(MEDIEVAL_WORLD_PROP_RECIPES) as MedievalWorldPropKind[]).flatMap(kind=>Array.from({length:MEDIEVAL_WORLD_PROP_RECIPES[kind].variants},(_,variant)=>({family:"natural" as const,kind,variant}))),
  ...(Object.keys(MEDIEVAL_POI_DRESSING_ART) as MedievalPoiDressingKind[]).flatMap(kind=>[0,1].map(variant=>({family:"poi" as const,kind,variant}))),
 ];
 assert.equal(keys.length,87);assert.equal(new Set(keys.map(themedArtId)).size,87);
 for(const key of keys){
  const geo=themedArtGeometry(key);assert(geo,themedArtId(key));
  const n=geo.triangles*3;
  assert.equal(geo.positions.length,n*3);assert.equal(geo.colors.length,n*4);
  assert.equal(geo.normals.length,n*3);assert.equal(geo.uvs.length,n*2);
  assert(geo.uvs.every(v=>v>0&&v<1));assert(geo.sizeM.every(v=>v>0));
  assert(geo.positions.every(v=>Number.isFinite(v)&&Math.abs(v)<=.500001));
 }
 assert.equal(themedArtGeometry({family:"natural",kind:"rotting-stump",variant:2}),undefined);
 assert.equal(themedArtGeometry({family:"poi",kind:"broken-column",variant:-1}),undefined);
});
