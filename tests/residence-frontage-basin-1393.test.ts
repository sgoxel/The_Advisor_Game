import assert from "node:assert/strict";
import test from "node:test";
import {domesticGlazedBasinArt,nativeResidenceFrontage} from "../src/residence-frontage-dressing.ts";
import {themedArtGeometry} from "../src/themed-art-geometry.ts";
import {tileForPosition,WORLD_SEED} from "../src/world.ts";

const size=[.28,.17,.25] as const;
test("domestic basin art preserves the exact stock envelope, atlas and triangle ceiling",()=>{
 for(const variant of [0,1] as const){
  const art=domesticGlazedBasinArt("glazed-basin",size,variant);assert(art);
  assert.deepEqual(art,{family:"medieval",kind:"wash-basin",variant});
  const next=themedArtGeometry(art),shrine=themedArtGeometry({family:"poi",kind:"offering-vessel",variant});assert(next&&shrine);
  assert.deepEqual(next.sizeM,shrine.sizeM);assert.deepEqual(next.sizeM,size);
  assert(next.triangles>0&&next.triangles<=shrine.triangles);
  assert.equal(Math.min(...next.positions.filter((_,i)=>i%3===1)),-.5);
  assert.deepEqual([...new Set(next.uvs.filter((_,i)=>i%2===0).map(u=>Math.floor(u*3)))],[2]);
  assert.equal(domesticGlazedBasinArt("offering-vessel",size,variant),undefined);
  assert.equal(domesticGlazedBasinArt("water-barrel",size,variant),undefined);
  assert.equal(domesticGlazedBasinArt("glazed-basin",[.28,.17,.251],variant),undefined);
  assert.equal(domesticGlazedBasinArt("glazed-basin",[],variant),undefined);
 }
 assert.equal(domesticGlazedBasinArt("glazed-basin",size,2),undefined);
});

test("native Alderwick spring city basins select domestic art at two independent real owners",()=>{
 assert.equal(WORLD_SEED,"ADVISOR-0126-ALDERWICK");
 // Two native survey coordinates are test fixtures only; not part of eligibility.
 const tiles=[tileForPosition(-45265.76459200091,14760.933904860118),tileForPosition(-45261.64522041349,14770.915024146465)];
 const all=tiles.flatMap(tile=>nativeResidenceFrontage({tile,workerSeed:WORLD_SEED,season:"spring"}));
 const basins=all.filter(r=>r.model==="glazed-basin");
 assert(new Set(basins.map(r=>r.ownerCode)).size>=2);
 for(const q of basins){assert.deepEqual(q.art,{family:"medieval",kind:"wash-basin",variant:q.art.variant});assert.deepEqual(q.sizeM,size);assert.equal(q.y,q.anchorYM+size[1]/2);assert.equal(q.physics,"static-dressing");}
 assert.deepEqual(all.filter(r=>r.art.kind==="wash-basin").map(r=>r.id),basins.map(r=>r.id));
 for(const tile of tiles){const input={tile,workerSeed:WORLD_SEED,season:"spring" as const};assert.deepEqual(nativeResidenceFrontage(input),all.filter(r=>r.tileKey===tile.key));assert.deepEqual(nativeResidenceFrontage({...input,workerSeed:"wrong"}),[]);assert.deepEqual(nativeResidenceFrontage({...input,vetoSupport:()=>true}),[]);}
});
