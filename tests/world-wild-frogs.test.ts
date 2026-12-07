import assert from "node:assert/strict";
import test from "node:test";
import {WORLD_FOUNDATION_VERSION,WORLD_SEED} from "../src/config.ts";
import {composeFinalSurface,type SurfaceBase} from "../src/final-surface.ts";
import {macroLakes,macroSampleAt} from "../src/macro-geography.ts";
import {frogOffset,resolveWildFrogChorus,wildFrogsAt} from "../src/wild-frog-chorus.ts";
import {frogBankFromSurface,seededWildFrogChorusForLake,selectFrogChorusForLake,wildFrogChorusNearFocus,worldFrogBankAt} from "../src/world-wild-frogs.ts";

const active=macroLakes[2], dryland=macroLakes[0];
const fresh:SurfaceBase={groundHeight:2,material:"Lake",water:{kind:"lake",level:3,flowX:0,flowZ:0},
  walkable:false,reservedUse:null,vegetationDensityScale:0};
const grass:SurfaceBase={...fresh,material:"Meadow",groundHeight:3.1,
  water:{...fresh.water,kind:"none",level:-Infinity},walkable:true,vegetationDensityScale:1};

test("ground and water stay distinct; bridges, reservations and unresolved waters are not habitat",()=>{
  assert.deepEqual(frogBankFromSurface(composeFinalSurface(fresh,[]),"lake",active.code,0),
    {terrain:"lake",grade:0,elevation:2,water:{kind:"lake",code:active.code,depthM:1},
      unreserved:true,walkable:false});
  for(const kind of ["river","ocean"] as const)
    assert.equal(frogBankFromSurface(composeFinalSurface({...fresh,water:{...fresh.water,kind}},[]),"lake",active.code,0).unreserved,false);
  assert.equal(frogBankFromSurface(composeFinalSurface(fresh,[]),"lake",null,0).unreserved,false);
  const bridge=composeFinalSurface(fresh,[{id:"deck",priority:8,deckHeight:4,walkable:true}]);
  assert.equal(frogBankFromSurface(bridge,"lake",active.code,0).unreserved,false);
  const road=composeFinalSurface(grass,[{id:"road",priority:8,material:"Road",reservedUse:"road"}]);
  assert.equal(frogBankFromSurface(road,"grassland",null,0).unreserved,false);
});

test("fixed SEED lake 2 places dry hop lanes near verified water, without a hand-placed coordinate",()=>{
  const resolve=()=>selectFrogChorusForLake(active,p=>macroSampleAt(p).code===active.code,
    bank=>resolveWildFrogChorus(bank,WORLD_SEED,WORLD_FOUNDATION_VERSION,worldFrogBankAt));
  const chorus=seededWildFrogChorusForLake(active.code);
  assert.ok(chorus);
  assert.deepEqual(resolve(),chorus);
  assert.equal(seededWildFrogChorusForLake(active.code),chorus);
  assert.ok(chorus.members.length>=2 && chorus.members.length<=4);
  assert.equal(worldFrogBankAt(active.center).water?.code,active.code);
  for(const frog of chorus.members)
    assert.equal(worldFrogBankAt(frogOffset(frog.bank,chorus.towardWater,7)).water?.code,active.code);
  const ticks=[0,31,54,89,43200,86400];
  const before=ticks.map(tick=>wildFrogsAt(chorus,tick));
  for(let index=ticks.length-1;index>=0;index--){
    const states=wildFrogsAt(chorus,ticks[index]);
    assert.deepEqual(states,before[index]);
    for(const frog of states){
      const sampled=worldFrogBankAt(frog.position);
      assert.equal(sampled.water,null);
      assert.equal(sampled.walkable,true);
      assert.ok(Math.abs(sampled.elevation-frog.position.elevation)<.01);
    }
  }
});

test("fixed dryland lake remains empty and failed candidate work is bounded",()=>{
  assert.equal(seededWildFrogChorusForLake(dryland.code),null);
  assert.equal(seededWildFrogChorusForLake("missing-lake"),null);
  let count=0;
  assert.equal(selectFrogChorusForLake(active,p=>macroSampleAt(p).code===active.code,()=>{
    count++;
    return null;
  }),null);
  assert.equal(count,16);
});

test("focus and detail cull without changing the resolved chorus",()=>{
  const chorus=seededWildFrogChorusForLake(active.code)!;
  assert.ok(chorus);
  assert.equal(wildFrogChorusNearFocus(chorus.shore,2.5),chorus);
  assert.equal(wildFrogChorusNearFocus(chorus.shore,12),chorus);
  assert.equal(wildFrogChorusNearFocus(chorus.shore,24),null);
  assert.equal(wildFrogChorusNearFocus(frogOffset(chorus.shore,0,200),4),null);
  assert.equal(wildFrogChorusNearFocus(dryland.center,4),null);
  assert.equal(wildFrogChorusNearFocus(chorus.shore,2.5),chorus);
});
