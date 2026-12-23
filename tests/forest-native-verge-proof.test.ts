import assert from "node:assert/strict";
import {test} from "node:test";
import {nativeForestVergeProofCurrent,proveNativeForestVerge,type NativeForestVergeSource} from "../src/forest-native-verge-proof.ts";
import {finalSurfaceAt,tileForPosition,WORLD_SEED,type Tile} from "../src/world-core.ts";

const x=-50038.410119503955,z=9915.929699721493;
const routeX=-50038.20062231682,routeZ=9916.081667623415;
const owner=tileForPosition(x,z),routeTile=tileForPosition(routeX,routeZ);
const candidate={x,z,owner,footprintRadiusM:Math.hypot(.55,.43)/2+.08};
const serials=new Map([[owner.key,901],[routeTile.key,902]]);
const source:NativeForestVergeSource={
  expectedSerial:t=>serials.get(t.key),
  installed(t){
    const serial=serials.get(t.key);
    return serial===undefined?undefined:{key:t.key,seed:WORLD_SEED,serial,representation:"ground",kind:"detail"};
  },
};

test("native Alderwick access verge verifies the actual cairn footprint and adjacent owned road",()=>{
  assert.notEqual(routeTile.key,owner.key);
  const p=proveNativeForestVerge(candidate,source);assert.ok(p);
  assert.equal(p.routeCode,WORLD_SEED+"/v4/CONT/0/COUNTRY/0/SITE/0/ACCESS");
  assert.equal(finalSurfaceAt(p.routeX,p.routeZ).groundMaterialOwnerId,p.routeCode);
  assert.deepEqual(p.owner,{tile:owner,serial:901});
  assert.deepEqual(p.routeTiles,[{tile:routeTile,serial:902}]);
  assert.ok(Math.abs(p.edgeDistanceM-1.3797393784)<1e-7&&p.laneClearanceM>.9);
  assert.deepEqual(proveNativeForestVerge(candidate,source),p);
  assert.equal(nativeForestVergeProofCurrent(p,source),true);
});

test("no certificate when road neighbour is missing, stale, hidden, foreign or lost during proof",()=>{
  const proof=proveNativeForestVerge(candidate,source);assert.ok(proof);
  for(const mode of ["missing","stale","overlay","hidden","foreign","other"]){
    const modified:NativeForestVergeSource={...source,installed(t:Tile){
      const row=source.installed(t);if(!row||t.key!==routeTile.key)return row;
      if(mode==="missing")return;
      if(mode==="overlay"||mode==="hidden")return {...row,representation:mode};
      if(mode==="foreign")return {...row,seed:"foreign"};
      if(mode==="other")return {...row,kind:"other"};
      return {...row,serial:row.serial+1};
    }};
    assert.equal(proveNativeForestVerge(candidate,modified),undefined,mode);
    assert.equal(nativeForestVergeProofCurrent(proof,modified),false,mode);
  }
  let hits=0;
  const switches:NativeForestVergeSource={...source,installed(t){
    const row=source.installed(t);
    return row&&t.key===routeTile.key&&++hits>=4?{...row,serial:row.serial+1}:row;
  }};
  assert.equal(proveNativeForestVerge(candidate,switches),undefined);
  assert.equal(hits,4,"three owned stations and a final installed-serial recheck");
});

test("no route footprint claim across the owner boundary, on the travel lane, or in deep water",()=>{
  assert.equal(proveNativeForestVerge({...candidate,z:9915.995,footprintRadiusM:.5},source),undefined);
  assert.equal(proveNativeForestVerge({...candidate,owner:{...owner,minX:owner.minX-1}},source),undefined);
  assert.equal(proveNativeForestVerge({x:routeX,z:routeZ,owner:routeTile,footprintRadiusM:.3},source),undefined);
  const wetOwner=tileForPosition(1,1);
  const wetSource:NativeForestVergeSource={
    expectedSerial:()=>88,installed:t=>({key:t.key,seed:WORLD_SEED,serial:88,representation:"ground",kind:"detail"}),
  };
  assert.equal(finalSurfaceAt(1,1).water.kind,"ocean");
  assert.equal(proveNativeForestVerge({x:1,z:1,owner:wetOwner,footprintRadiusM:.25},wetSource),undefined);
});
