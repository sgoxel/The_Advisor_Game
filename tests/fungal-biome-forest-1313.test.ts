import assert from "node:assert/strict";
import test from "node:test";
import {planForestFungalBiome,selectFungalLights,FUNGAL_BUDGET,type ForestFungalInput} from "../src/fungal-biome.ts";
import {forestCoverForTile} from "../src/forest-cover.ts";
import {forestTextureAt} from "../src/forest-texture.ts";
import {captureNativeForestShrubs,nativeForestDressingHalo,planNativeForestThemedDressing} from "../src/forest-dressing-native.ts";
import {vegetationForTile} from "../src/vegetation.ts";
import {billboardGuardRadius} from "../src/ground-billboard-data.ts";
import {makeBillboardPlacementGuard} from "../src/billboard-placement-guard.ts";
import {MEDIEVAL_WORLD_PROP_RECIPES} from "../src/medieval-world-prop-recipes.ts";
import {finalSurfaceAt,finalSurfaceLocalSlopeAt,tileForPosition,WORLD_SEED} from "../src/world.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
import {wrapSourceX} from "../src/planet.ts";

function inputs(x:number,z:number):ForestFungalInput{
 const tile=tileForPosition(x,z),halo=nativeForestDressingHalo(tile)!;assert(halo);
 const snapshots=new Map(halo.tiles.map((t,i)=>[t.key,captureNativeForestShrubs(t,100+i)!]));
 assert([...snapshots.values()].every(Boolean));
 const source={currentSerial:(t:typeof tile)=>snapshots.get(t.key)?.serial,billboards:(t:typeof tile)=>snapshots.get(t.key)};
 const inHalo=(p:{x:number;z:number})=>{
  const east=tile.minX+wrapSourceX(p.x-tile.minX);
  return east>=halo.bounds.x0&&east<halo.bounds.x1&&p.z>=halo.bounds.z0&&p.z<halo.bounds.z1;
 };
 const crowns=halo.tiles.flatMap(t=>forestCoverForTile(t).patches.filter(inHalo));
 const vegetation=halo.tiles.flatMap(t=>vegetationForTile(t).features.filter(inHalo));
 const blockers=[...snapshots.values()].flatMap(s=>s.roots.filter(o=>o.kind==="shrub"&&inHalo(o)).map(o=>{
  const d=billboardGuardRadius(o)*2;return{x:o.x,z:o.z,widthM:d,depthM:d}
 }));
 const occupied=planNativeForestThemedDressing(tile,source).map(o=>{
  const [w,d]=MEDIEVAL_WORLD_PROP_RECIPES[o.model].footprintM,diam=Math.hypot(w,d)+.16;
  return {x:o.x,z:o.z,widthM:diam,depthM:diam};
 });
 const guard=makeBillboardPlacementGuard(tile);
 return {seed:WORLD_SEED,tile,crowns,vegetation,blockers,occupied,fineCover:true,halosComplete:true,readSurface(x,z){
  const surface=finalSurfaceAt(x,z);if(surface.deckHeight!==null||guard.blocked(x,z,.65))return;
  return {...surface,standDensity:forestTextureAt(x,z),slope:finalSurfaceLocalSlopeAt(x,z)};
 }};
}
test("actual dark Alderwick native forest hosts stable colorful groups and attached trunk vines within budget",()=>{
 const maps=[inputs(-81955,-26239),inputs(-81955,-26237),inputs(-81957,-26239)];
 const roster=maps.map(q=>planForestFungalBiome(q));
 const ids=new Set<string>();let mushrooms=0,vines=0;
 for(let i=0;i<roster.length;i++){
  const q=maps[i],p=roster[i],m=sourceUnitsPerMetreAt(q.tile.minZ+1);
  assert.deepEqual(planForestFungalBiome({...q,crowns:[...q.crowns].reverse(),vegetation:[...q.vegetation].reverse()}),p);
  assert.equal(p.lights.length,1);assert(p.props.filter(r=>r.kind==="mushroom-cluster").length<=4);
  assert(p.props.length<=6);
  for(const prop of p.props){
   assert(!ids.has(prop.id));ids.add(prop.id);assert.equal(prop.owner,q.tile.key);
   assert(prop.x>=q.tile.minX&&prop.x<q.tile.minX+2&&prop.z>=q.tile.minZ&&prop.z<q.tile.minZ+2);
   if(prop.kind==="mushroom-cluster"){
    mushrooms++;const f=q.readSurface(prop.x,prop.z);assert(f&&f.standDensity>=.68&&f.walkable&&f.water.kind==="none");
    assert.equal(prop.y,f.groundHeight);
    for(const b of q.occupied)assert(Math.abs(wrapSourceX(prop.x-b.x))/m.x>=b.widthM/2+FUNGAL_BUDGET.clusterRadiusM+.20-1e-6||
      Math.abs(prop.z-b.z)/m.z>=b.depthM/2+FUNGAL_BUDGET.clusterRadiusM+.20-1e-6);
   }else{
    vines++;assert(prop.attachment);const trunk=q.crowns.find(c=>c.code===prop.attachment!.supportId);assert(trunk);
    assert(Math.abs(Math.hypot(wrapSourceX(prop.x-trunk.x)/m.x,(prop.z-trunk.z)/m.z)-.25)<.00001);
    assert.equal(prop.y,trunk.y+.05);assert(prop.scale*.48<.48);
   }
  }
  assert.equal(planForestFungalBiome({...q,halosComplete:false}).props.length,0);
 }
 assert(mushrooms>=6&&vines>=3);
 const lights=roster.flatMap(p=>p.lights);
 assert.equal(selectFungalLights([...lights,...lights],"forest",2,()=>1).length,2);
 assert.equal(selectFungalLights(lights,"cave",3,()=>1).length,0);
 assert.equal(selectFungalLights(lights,"forest",3,()=>20).length,0);
 assert.equal(selectFungalLights(lights,"forest",0,()=>1).length,0);
 const sparse=inputs(-81943,-26283);assert.equal(planForestFungalBiome(sparse).props.length,0);
 console.log(JSON.stringify({mushrooms,vines,lightCandidates:lights.length,ids:ids.size,owners:maps.map(m=>m.tile.key)}));
});
