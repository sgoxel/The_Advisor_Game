import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";
import {certifyEagleRimSupport,type EagleSupportFacet} from "../src/eagle-rim-support.ts";
import type {Geometry} from "../src/geometry-core.ts";
import {eagleRimSupportTiles,inspectEmittedEagleRim,seededEagleCliffForCell} from "../src/world-eagle-cliff.ts";
import type {Tile} from "../src/world.ts";

function quad(slope=0,offset=0):readonly EagleSupportFacet[] {
  const p=(east:number,north:number)=>({east,north,up:east*slope+offset});
  const a=p(-.24,-.24),b=p(.24,-.24),c=p(.24,.24),d=p(-.24,.24);
  return [[a,b,c],[a,c,d]];
}

test("both model tiers and launch feet fit one continuous flat support across a stitched edge",()=>{
  assert.deepEqual(certifyEagleRimSupport(quad()),{ok:true,pieces:2,minM:0,maxM:0});
  assert.equal(certifyEagleRimSupport([...quad()].reverse()).ok,true);
});

test("center contact without full support, compensated overlap, tilted top and wrong datum fail",()=>{
  const [a,b]=quad();
  assert.deepEqual(certifyEagleRimSupport([a]),{ok:false,why:"incomplete",pieces:1});
  assert.deepEqual(certifyEagleRimSupport([a,a]),{ok:false,why:"overlap"});
  assert.deepEqual(certifyEagleRimSupport([a,b,a]),{ok:false,why:"overlap"});
  for(const fixture of [quad(.05),quad(0,.025)]){
    const result=certifyEagleRimSupport(fixture);
    assert.ok(!result.ok&&result.why==="not-flat");
  }
  assert.deepEqual(certifyEagleRimSupport(Array.from({length:4097},()=>a)),{ok:false,why:"invalid"});
});

test("existing Alderwick rim is evaluated from actual emitted detail tiles, without placing an eagle",async t=>{
  const cliff=seededEagleCliffForCell(-192,43)!;
  assert.ok(cliff);
  const tiles=eagleRimSupportTiles(cliff);
  assert.ok(tiles.length>=1&&tiles.length<=4);
  assert.deepEqual(inspectEmittedEagleRim(cliff,[]),{ok:false,why:"incomplete"});
  const nativeFetch=globalThis.fetch, previous=Object.getOwnPropertyDescriptor(globalThis,"self");
  let reply:undefined|{tile:Tile;data?:{terrain:Geometry};error?:string};
  Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(msg:typeof reply){reply=msg}}});
  globalThis.fetch=async (input,init)=>{
    const url=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);
    return url.protocol==="file:"?new Response(await readFile(url)):nativeFetch(input,init);
  };
  t.after(()=>{
    globalThis.fetch=nativeFetch;
    if(previous)Object.defineProperty(globalThis,"self",previous);else Reflect.deleteProperty(globalThis,"self");
  });
  const {renderTileJob}=await import("../src/tile-render-worker.ts");
  const packs=[];
  for(const tile of tiles){
    reply=undefined;
    await renderTileJob({tile,kind:"detail"},performance.now());
    const got=reply as {tile:Tile;data?:{terrain:Geometry};error?:string}|undefined;
    assert.ok(got?.data,got?.error);
    packs.push({tile:got.tile,terrain:got.data.terrain});
  }
  const result=inspectEmittedEagleRim(cliff,packs);
  console.log("NATIVE EAGLE SUPPORT",cliff.cliffId,JSON.stringify(result),"tiles",tiles.length);
  assert.ok(result.ok,"the fixed rim has complete flat support in the emitted mesh");
  assert.ok(Math.max(Math.abs(result.minM),Math.abs(result.maxM))<.001);
  assert.ok(result.pieces>=1);
  const wrongDatum={...cliff,rim:{...cliff.rim,position:{...cliff.rim.position,elevation:cliff.rim.position.elevation+.03}}};
  const offset=inspectEmittedEagleRim(wrongDatum,packs);
  assert.ok(!offset.ok&&offset.why==="not-flat","same mesh cannot certify an invented raised eyrie");
  assert.deepEqual(inspectEmittedEagleRim(cliff,[...packs].reverse()),result);
});
