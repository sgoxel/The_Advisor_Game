import {test} from "node:test";
import assert from "node:assert/strict";
import {FOREST_DRESSING_ANCHOR_LIMIT,FOREST_DRESSING_BASELINE_TILE_LIMIT,FOREST_DRESSING_SURFACE_CHECK_LIMIT,
  FOREST_DRESSING_TILE_LIMIT,planForestThemedDressing,type ForestDressingInput} from "../src/forest-themed-dressing.ts";
import {MEDIEVAL_WORLD_PROP_RECIPES} from "../src/medieval-world-prop-recipes.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
import {SOURCE_PRESENTATION_WIDTH,wrapSourceX} from "../src/planet.ts";

const dry:ReturnType<ForestDressingInput["readSurface"]>={
  groundHeight:46, groundMaterial:"Woodland", material:"Woodland",
  water:{kind:"none",level:0,flowX:0,flowZ:0}, walkable:true, traversal:"open",
  reservedUse:null, vegetationDensityScale:.92,slope:.024,standDensity:.76,
};
const tile=(key:string,minX=0)=>({key,minX,minZ:0,size:2,level:17});
function scenario(owner=tile("canonical/woodland-A"),seed="FOREST-PILOT"):ForestDressingInput{
  return {seed,tile:owner,fineCover:true,halosComplete:true,vegetation:[],readSurface:()=>dry,
    crowns:Array.from({length:16},(_,i)=>({code:seed+"/FOREST/TREE/"+owner.key+"/"+i,
      x:wrapSourceX(owner.minX+.26+(i%4)*.48),z:owner.minZ+.26+Math.floor(i/4)*.48,
      family:"temperate-deciduous-mixed"})),
  };
}

test("one fine forest owner replays bounded poses and never grants an orphan trail prop",()=>{
  const input=scenario(), probes:Array<readonly [number,number]>=[];
  const plan=planForestThemedDressing({...input,readSurface(x,z){probes.push([x,z]);return dry;}});
  assert.ok(plan.length>0&&plan.length<=FOREST_DRESSING_TILE_LIMIT);
  assert.ok(probes.length>=5&&probes.length<=FOREST_DRESSING_ANCHOR_LIMIT*3*5);
  assert.equal(plan.length,new Set(plan.map(p=>p.id)).size);
  assert.deepEqual(plan,planForestThemedDressing({...input,crowns:[...input.crowns].reverse()}));
  for(const receipt of plan){
    assert.equal(receipt.owner,input.tile.key);assert.equal(receipt.y,dry.groundHeight);assert.equal(receipt.theme,"forest");
    assert.ok(["fallen-branch","rotting-stump","forest-fern"].includes(receipt.model));
    assert.ok(receipt.variant<MEDIEVAL_WORLD_PROP_RECIPES[receipt.model].variants);
  }
  assert.deepEqual(planForestThemedDressing({...input,halosComplete:false}),[]);
  assert.deepEqual(planForestThemedDressing({...input,tile:{...input.tile,level:16,size:4}}),[]);
  assert.deepEqual(planForestThemedDressing({...input,seed:"OUTDATED-SOURCE"}),[]);
  assert.deepEqual(planForestThemedDressing({...input,crowns:[...input.crowns,{...input.crowns[0],z:1.63}]}),[]);
});

test("adjacent antimeridian owners stay half-open and an existing rock halo cannot become a second spawn owner",()=>{
  const east=scenario(tile("canonical/east",SOURCE_PRESENTATION_WIDTH/2-2));
  const west=scenario(tile("canonical/west",-SOURCE_PRESENTATION_WIDTH/2));
  const crowns=[...east.crowns,...west.crowns], withEast={...east,crowns},withWest={...west,crowns};
  const a=planForestThemedDressing(withEast),b=planForestThemedDressing(withWest);
  assert.ok(a.length>0&&b.length>0);
  assert.deepEqual(a,planForestThemedDressing(east));assert.deepEqual(b,planForestThemedDressing(west));
  assert.equal(a.length+b.length,new Set([...a,...b].map(p=>p.id)).size);
  for(const [side,values] of [[withEast,a],[withWest,b]] as const)for(const p of values){
    const dx=wrapSourceX(p.x-side.tile.minX), dz=p.z-side.tile.minZ;
    assert.ok(dx>=0&&dx<side.tile.size&&dz>=0&&dz<side.tile.size);
    assert.ok(p.x>=-SOURCE_PRESENTATION_WIDTH/2&&p.x<SOURCE_PRESENTATION_WIDTH/2);
  }
  const target=b[0];
  const rock={code:"native-rock",x:target.x+SOURCE_PRESENTATION_WIDTH,z:target.z,kind:"rock" as const,scale:1,family:null};
  const blocked=planForestThemedDressing({...withWest,vegetation:[rock,{...rock,x:target.x}]});
  const metric=sourceUnitsPerMetreAt(target.z);
  for(const p of blocked)assert.ok(Math.hypot(wrapSourceX(p.x-target.x)/metric.x,(p.z-target.z)/metric.z)>1.25);
});

test("water, reserved road, glade and excessive slopes are vetoed, and trail fixtures need an authored verge",()=>{
  const input=scenario();
  const first=planForestThemedDressing(input)[0];assert.ok(first);
  for(const patch of [
    {water:{...dry.water,kind:"river" as const}},
    {material:"Road" as const},
    {reservedUse:"clearing-authority"},
    {standDensity:.1},
    {vegetationDensityScale:.25},
    {slope:.78},
  ])assert.deepEqual(planForestThemedDressing({...input,readSurface:()=>({...dry,...patch})}),[]);
  assert.deepEqual(planForestThemedDressing({...input,trailEdgeDistanceM:()=>.14}),[]);
  const plans=Array.from({length:30},(_,i)=>{
    const s=scenario(input.tile,"TREE-SEED-"+i);
    return planForestThemedDressing({...s,trailEdgeDistanceM:()=>1.1});
  }).flat();
  assert.ok(plans.some(p=>p.model==="trail-marker"||p.model==="forest-cairn"));
  const round=planForestThemedDressing({...input,blockers:[{x:first.x,z:first.z,widthM:1.2,depthM:1.2}]});
  assert.ok(!round.some(p=>p.id===first.id));
});

test("measured stand earns only bounded extra roots; one dark pocket cannot densify sparse, steep or wet ground",()=>{
  const input=scenario(),base=planForestThemedDressing({...input,density:"baseline"});
  let probes=0;
  const dense=planForestThemedDressing({...input,density:"native-stand",readSurface(){
    probes++;return dry;
  }});
  assert.equal(base.length,FOREST_DRESSING_BASELINE_TILE_LIMIT);
  assert.equal(dense.length,FOREST_DRESSING_TILE_LIMIT);
  assert.deepEqual(dense.slice(0,base.length),base);
  assert.ok(probes<=FOREST_DRESSING_SURFACE_CHECK_LIMIT);
  assert.equal(dense.length,new Set(dense.map(q=>q.anchorKey)).size);
  const pocket=planForestThemedDressing({...input,density:"native-stand",readSurface(x,z){
    return {...dry,standDensity:x<.75&&z<.75?.96:.39};
  }});
  assert.ok(pocket.length>0&&pocket.length<=FOREST_DRESSING_BASELINE_TILE_LIMIT);
  const sparse=planForestThemedDressing({...input,density:"native-stand",readSurface:()=>({...dry,standDensity:.42})});
  assert.ok(sparse.length>0&&sparse.length<=2);
  for(const patch of [{slope:.70},{water:{...dry.water,kind:"lake" as const}},{material:"Road" as const}]){
    assert.deepEqual(planForestThemedDressing({...input,density:"native-stand",readSurface:()=>({...dry,...patch})}),[]);
  }
});
