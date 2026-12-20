import {buildFpsForestGeometry} from "../src/fps-forest-scene.ts";
import {buildVegetationGeometry} from "../src/vegetation-render.ts";
import {vegetationForTile} from "../src/vegetation.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { buildFpsLeafyForestPilot, buildCloseForestTrees, closeForestTreeProfile } from "../src/fps-forest-scene.ts";
import { forestCoverForTile } from "../src/forest-cover.ts";
import { FOLIAGE_SOLID_UV } from "../src/foliage-cards.ts";
import { tileForPosition } from "../src/world.ts";

const tile=tileForPosition(-64151.04067611322,35758.782008539885);
const tree=forestCoverForTile(tile).patches[0];

test("former cone families and current leaf cards use one crown silhouette in close and proxy geometry",()=>{
  assert.ok(tree,"test starts from an existing seeded tree");
  for(const family of ["conifer-boreal","temperate-deciduous-mixed","warm-dry-woodland"] as const){
    for(const variant of [tree.variant,0xffffffff]){
      const patch={...tree,family,variant};
      const close=buildFpsLeafyForestPilot(tile,[patch],"leafy");
      const proxy=buildFpsLeafyForestPilot(tile,[patch],"proxy");
      const crownVertices=24;
      assert.equal(proxy.indices.length,36,"12 triangles, not full close geometry");
      assert.ok(close.indices.length>proxy.indices.length);
      assert.ok(close.uvs&&proxy.uvs);
      assert.deepEqual(proxy.uvs.slice(-crownVertices*2),close.uvs.slice(-crownVertices*2));
      assert.deepEqual(proxy.positions.slice(-crownVertices*3),close.positions.slice(-crownVertices*3));
      assert.deepEqual(proxy.colors.slice(-crownVertices*4),close.colors.slice(-crownVertices*4));
      assert.ok(proxy.uvs.slice(-crownVertices*2).some((v,i)=>!(i%2)&&v<.5));
      assert.ok(Math.abs(proxy.uvs[0]-FOLIAGE_SOLID_UV[0])<1e-6,"trunk stays solid");
      assert.ok(close.leafyWind&&proxy.leafyWind);
      assert.deepEqual(proxy.leafyWind.slice(-crownVertices*2),close.leafyWind.slice(-crownVertices*2));
      assert.ok(proxy.leafyWind.slice(0,-crownVertices*2).every(n=>n===0),"trunk stays rigid");
      assert.ok(proxy.leafyWind.slice(-crownVertices*2).some((n,i)=>i%2===0&&n>0),"foliage tip follows the breeze");
      if(family==="warm-dry-woodland") {
        const {leafyWind,leafyDensityEnds,...rest}=close;
        assert.deepEqual(rest,buildCloseForestTrees(tile,[patch],true),"approved close woodland remains byte-identical except for new presentation metadata");
      }
    }
  }
});


test("middle detail keeps every seeded primary limb tip with one triangle each",()=>{
  for(const variant of [0,0x4000,0x8000]){
    const patch={...tree,variant};
    const profile=closeForestTreeProfile(patch);
    const close=buildFpsLeafyForestPilot(tile,[patch],"leafy");
    const mid=buildFpsLeafyForestPilot(tile,[patch],"mid");
    const coord=(g:typeof mid,v:number)=>Array.from(g.positions.slice(v*3,(v+1)*3));
    assert.equal(mid.indices.length/3,12+profile.branches);
    assert.deepEqual(mid.positions.slice(-72),close.positions.slice(-72),"crown is literally the same");
    // The mean of the three end cap vertices is the tube's exact center.
    const branchStart=close.indices.length-24-profile.branches*21;
    for(let i=0;i<profile.branches;i++){
      const cap=coord(close,branchStart+i*21+18).map((v,k)=>(v+coord(close,branchStart+i*21+19)[k]+coord(close,branchStart+i*21+20)[k])/3);
      const tip=coord(mid,12+i*3+2);
      tip.forEach((n,k)=>assert.ok(Math.abs(n-cap[k])<3e-7,"tapered branch ends on the close branch axis"));
    }
  }
});

test("isolated tree uses shared leaf silhouette while preserving ground anchor and authored height",async()=>{
  const {fpsIsolatedLeafyTree}=await import("../src/fps-forest-scene.ts");
  const feature={code:"isolated/one",owner:tile.key,kind:"tree" as const,family:null,
    x:tree.x,z:tree.z,y:tree.y,scale:1.5,variant:42};
  assert.equal(fpsIsolatedLeafyTree({...feature,kind:"rock"}),undefined);
  const patch=fpsIsolatedLeafyTree(feature);
  assert.ok(patch);
  assert.deepEqual([patch.code,patch.x,patch.y,patch.z],[feature.code,feature.x,feature.y,feature.z]);
  const profile=closeForestTreeProfile(patch);
  assert.ok(Math.abs(profile.heightM-(7.2+2)*1.5*.95)<1e-10);
  const close=buildFpsLeafyForestPilot(tile,[patch],"leafy");
  for(const detail of ["mid","proxy"] as const){
    const outer=buildFpsLeafyForestPilot(tile,[patch],detail);
    assert.deepEqual(outer.positions.slice(-72),close.positions.slice(-72));
    assert.deepEqual(outer.uvs?.slice(-48),close.uvs?.slice(-48));
  }
});

test("reuse of one seeded foliage query keeps map and FPS geometry byte identical",()=>{
  const features=vegetationForTile(tile),forest=forestCoverForTile(tile);
  assert.ok(forest.patches.length>0);
  assert.deepEqual(buildVegetationGeometry(tile,{features,forest:forest.patches}),buildVegetationGeometry(tile));
  const direct=buildFpsForestGeometry(tile,undefined,true,"mid",undefined,false);
  const reused=buildFpsForestGeometry(tile,forest,true,"mid",undefined,false,features);
  assert.ok(direct?.treeCount);
  assert.deepEqual(reused,direct);
});

test("roadside tree uses the same bounded leafy shape at either tile detail",async()=>{
  const {buildFpsLeafyRoadside,roadsideTreeDimensions}=await import("../src/fps-forest-scene.ts");
  const {tileForPosition}=await import("../src/world.ts");
  const {sourceUnitsPerMetreAt}=await import("../src/physical-scale.ts");
  const x=-64148.97,z=35757.365,y=72,variant=51917;
  const xs=sourceUnitsPerMetreAt(z), dims=roadsideTreeDimensions(variant);
  const authored={code:"roadside-shared",x,z,y,variant};
  const a=tileForPosition(x,z,14),b=tileForPosition(x,z,17);
  const A=buildFpsLeafyRoadside(a,[authored]),B=buildFpsLeafyRoadside(b,[authored]);
  assert.ok(A.indices.length/3>=14&&A.indices.length/3<=16);
  assert.equal(A.uvs?.length,A.indices.length*2);
  assert.ok(A.leafyWind?.some((n,i)=>i%2===0&&n>0));
  assert.deepEqual(A.uvs,B.uvs);
  assert.deepEqual(A.leafyWind,B.leafyWind);
  assert.deepEqual(A.indices,B.indices);
  assert.deepEqual(A.colors,B.colors);
  for(let i=0;i<A.positions.length;i+=3){
    assert.ok(Math.abs(A.positions[i]+a.minX+a.size/2-B.positions[i]-b.minX-b.size/2)<.00003);
    assert.equal(A.positions[i+1],B.positions[i+1]);
    assert.ok(Math.abs(A.positions[i+2]+a.minZ+a.size/2-B.positions[i+2]-b.minZ-b.size/2)<.00003);
  }
  assert.ok(Math.abs((Math.max(...A.positions.filter((_,i)=>i%3===1))-y*xs.z)/xs.z-dims.height*.82)<.00003);
});
