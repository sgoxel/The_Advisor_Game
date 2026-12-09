import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";
import {eagleFlightTerrainReceiptsComplete,eagleProjectedFlightHasRoadClearance,EAGLE_ROAD_PROJECTION_MARGIN_M,requiredEagleFlightTiles} from "../src/eagle-flight-evidence.ts";
import {eagleRidgeLoop} from "../src/highland-eagle.ts";
import {eagleRimSupportTiles,inspectEmittedEagleRim,seededEagleCliffForCell} from "../src/world-eagle-cliff.ts";
import type {Geometry} from "../src/geometry-core.ts";
import type {Tile} from "../src/world.ts";

const cliff=seededEagleCliffForCell(-192,43)!;
test("every authored segment is protected by the shared-road adapter, including launch and approach",()=>{
  const points=eagleRidgeLoop(cliff.openBearing);
  let calls=0;
  assert.equal(eagleProjectedFlightHasRoadClearance(cliff,(a,b,r)=>{
    assert.ok([a.x,a.z,b.x,b.z].every(Number.isFinite));
    assert.equal(r,EAGLE_ROAD_PROJECTION_MARGIN_M);assert.ok(r>1.25);
    calls++;return true;
  }),true);
  assert.equal(calls,points.length-1);
  for(const veto of [1,Math.floor(calls/2),calls]){
    let i=0;
    assert.equal(eagleProjectedFlightHasRoadClearance(cliff,()=>++i!==veto),false);
    assert.equal(i,veto);
  }
  assert.equal(eagleProjectedFlightHasRoadClearance(cliff,undefined!),false);
});

function extrema(tiles:readonly Tile[]){
  return [Math.min(...tiles.map(t=>t.minX)),Math.max(...tiles.map(t=>t.minX)),
    Math.min(...tiles.map(t=>t.minZ)),Math.max(...tiles.map(t=>t.minZ))];
}

test("missing native middle tile vetoes the fixed flight even with the same bounding box and a good rim",async t=>{
  assert.ok(cliff);
  const tiles=requiredEagleFlightTiles(cliff), rim=eagleRimSupportTiles(cliff);
  assert.ok(tiles.length>2&&tiles.length<=32);
  const boundaries=extrema(tiles);
  const middle=tiles.find(u=>!rim.some(r=>r.key===u.key)&&
    extrema(tiles.filter(v=>v.key!==u.key)).every((b,i)=>b===boundaries[i]));
  assert.ok(middle,"use the real fixed loop, not a handpicked artificial flight");
  const nativeFetch=globalThis.fetch, previous=Object.getOwnPropertyDescriptor(globalThis,"self");
  let reply:undefined|{tile:Tile;kind:"detail";data?:{terrain:Geometry};error?:string};
  Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(msg:typeof reply){reply=msg}}});
  globalThis.fetch=async (input,init)=>{
    const url=typeof input==="string"?new URL(input):input instanceof URL?new URL(input.url):input;
    return url.protocol==="file:"?new Response(await readFile(url)):nativeFetch(input,init);
  };
  t.after(()=>{
    globalThis.fetch=nativeFetch;
    if(previous)Object.defineProperty(globalThis,"self",previous);else Reflect.deleteProperty(globalThis,"self");
  });
  const {renderTileJob}=await import("../src/tile-render-worker.ts"), receipts=[];
  for (const tile of tiles){
    reply=undefined;
    await renderTileJob({tile,kind:"detail"},performance.now());
    const r=reply as {tile:Tile;kind:"detail";data?:{terrain:Geometry};error?:string}|undefined;
    assert.ok(r?.data,r?.error);
    receipts.push({tile:r.tile,kind:r.kind,terrain:r.data.terrain});
  }
  const missing=receipts.filter(r=>r.tile.key!==middle.key),rimReceipts=receipts.filter(r=>rim.some(t=>t.key===r.tile.key));
  assert.ok(inspectEmittedEagleRim(cliff,rimReceipts).ok,"native rim remains independently valid");
  assert.equal(eagleFlightTerrainReceiptsComplete(cliff,[...receipts].reverse()),true);
  assert.deepEqual(extrema(missing.map(r=>r.tile)),boundaries);
  assert.equal(eagleFlightTerrainReceiptsComplete(cliff,missing),false);
  assert.equal(eagleFlightTerrainReceiptsComplete(cliff,[...missing,missing[0]]),false);
  console.log("EAGLE FLIGHT RECEIPTS",JSON.stringify({count:tiles.length,missingMiddle:middle.key,sameOuterBounds:true,rimPositive:true}));
});
