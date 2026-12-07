import assert from "node:assert/strict";
import test from "node:test";
import { WORLD_FOUNDATION_VERSION, WORLD_SEED } from "../src/config.ts";
import { composeFinalSurface, type SurfaceBase } from "../src/final-surface.ts";
import { macroLakes, macroSampleAt } from "../src/macro-geography.ts";
import { CANONICAL_PLANET_RADIUS as R, lonLatToSource } from "../src/planet.ts";
import { duckOffset, resolveWildDuckRaft, wildDucksAt } from "../src/wild-duck-raft.ts";
import { finalSurfaceAt } from "../src/world-core.ts";
import { duckShoreFromSurface, seededWildDuckRaftForLake, selectDuckRaftForLake, wildDuckRaftNearFocus, worldDuckShoreAt, worldWildDuckRaftAt } from "../src/world-wild-ducks.ts";

const lake = macroLakes[0];

test("reads actual SEED lake identity, water level and bed from an existing fixed lake centre", () => {
  const {x,z}=lonLatToSource(lake.center.lon,lake.center.lat);
  const world=finalSurfaceAt(x,z), duck=worldDuckShoreAt(lake.center);
  assert.equal(world.water.kind,"lake");
  assert.ok(!world.walkable && duck.clearOfReservations);
  assert.deepEqual(duck.water,{kind:"lake",id:lake.code,surfaceElevation:world.water.level,
    depthM:world.water.level-world.groundHeight});
  assert.ok(duck.water!.depthM>0);
  assert.equal(worldWildDuckRaftAt({shore:lake.center,inwardBearing:0,lakeId:lake.code}),null,
    "even an actual lake centre cannot masquerade as a dry shore");
  assert.equal(worldWildDuckRaftAt({shore:lake.center,inwardBearing:0,lakeId:"invented-lake"}),null);
});

const wet:SurfaceBase={groundHeight:14.15,material:"Lake",water:{kind:"lake",level:14.8,flowX:0,flowZ:0},
  walkable:false,vegetationDensityScale:0,reservedUse:null};
const dry:SurfaceBase={groundHeight:14.9,material:"Meadow",water:{kind:"none",level:-Infinity,flowX:0,flowZ:0},
  walkable:true,vegetationDensityScale:1,reservedUse:null};

test("world-surface composition rejects bridges, occupied banks, other waters and missing lake identity", () => {
  const bridge=composeFinalSurface(wet,[{id:"deck",priority:8,deckHeight:16,walkable:true}]);
  assert.ok(bridge.walkable && bridge.water.kind==="lake");
  assert.ok(!duckShoreFromSurface(bridge,"lake",lake.code,0).clearOfReservations);
  const road=composeFinalSurface(dry,[{id:"road",priority:8,material:"Road",reservedUse:"road"}]);
  assert.ok(!duckShoreFromSurface(road,"grassland",null,0).clearOfReservations);
  for(const kind of ["ocean","river"] as const) {
    const other=composeFinalSurface({...wet,water:{...wet.water,kind}},[]);
    assert.ok(!duckShoreFromSurface(other,"lake",lake.code,0).clearOfReservations);
  }
  assert.ok(!duckShoreFromSurface(composeFinalSurface(wet,[]),"lake",null,0).clearOfReservations);
});

test("the composed-surface adapter feeds lawful wet paths but refuses a reserved strip", () => {
  const anchor={shore:{lon:.3,lat:0},inwardBearing:0,lakeId:lake.code};
  const raft=(deck:boolean)=>resolveWildDuckRaft(anchor,WORLD_SEED,WORLD_FOUNDATION_VERSION,p=>{
    const north=p.lat*R;
    if(north<1.2)return duckShoreFromSurface(composeFinalSurface(dry,[]),"grassland",null,.05);
    const surface=composeFinalSurface(wet,deck&&Math.abs(north-4.6)<.14?
      [{id:"controlled-deck",priority:8,deckHeight:16}]:[]);
    return duckShoreFromSurface(surface,"lake",lake.code,0);
  });
  assert.ok(raft(false));
  assert.equal(raft(true),null);
  assert.ok(wildDucksAt(raft(false)!,43200).every(duck=>duck.position.elevation===wet.water.level));
});

test("fixed SEED lake 2 automatically yields repeatable legal shoreline and wet lanes", () => {
  const recipe=macroLakes[2];
  const resolve=()=>selectDuckRaftForLake(recipe,
    point=>macroSampleAt(point).code===recipe.code,worldWildDuckRaftAt);
  const raft=resolve();
  assert.ok(raft);
  assert.deepEqual(resolve(),raft);
  assert.deepEqual(seededWildDuckRaftForLake(recipe.code),raft);
  assert.equal(worldDuckShoreAt(raft.shore).water,null);
  assert.ok(["grassland","beach"].includes(worldDuckShoreAt(raft.shore).terrain));
  for (const s of [0,30,60,45000]) {
    for (const duck of wildDucksAt(raft,s)) {
      const wet=worldDuckShoreAt(duck.position);
      assert.equal(wet.water?.id,recipe.code);
      assert.equal(wet.water?.surfaceElevation,duck.position.elevation);
    }
  }
});

test("bounded selection gives no placement when every bank is refused or the lake is unknown", () => {
  const recipe=macroLakes[2];
  let attempts=0;
  const absent=selectDuckRaftForLake(recipe,p=>macroSampleAt(p).code===recipe.code,()=>{
    attempts++;
    return null;
  });
  assert.equal(absent,null);
  assert.equal(attempts,16);
  assert.equal(seededWildDuckRaftForLake("unknown-lake"),null);
  assert.equal(seededWildDuckRaftForLake(macroLakes[0].code),null,"fixed dryland lake stays empty");
});

test("focus only exposes a canonical raft; zoom and distance never alter it", () => {
  const raft=seededWildDuckRaftForLake(macroLakes[2].code)!;
  assert.ok(raft);
  assert.equal(wildDuckRaftNearFocus(raft.shore,12),raft);
  assert.equal(wildDuckRaftNearFocus(raft.shore,36),raft);
  assert.equal(wildDuckRaftNearFocus(raft.shore,80),null);
  assert.equal(wildDuckRaftNearFocus(duckOffset(raft.shore,0,200),12),null);
  assert.equal(wildDuckRaftNearFocus(raft.shore,12),raft);
});
