import assert from "node:assert/strict";
import test from "node:test";
import {
  localLampCandidates, unownedPoolIndices, STREETLAMP_FPS_RADIUS_M, STREETLAMP_STOCK_RADIUS_M,
  streetlampReceiverOpacity, type StreetlampPoolAnchor,
} from "../src/streetlamp-local.ts";
import { sourceUnitsPerMetreAt } from "../src/physical-scale.ts";
const at=(code:string,metres:number,start:number,end:number):StreetlampPoolAnchor=>({code,x:metres*sourceUnitsPerMetreAt(0).x,z:0,y:100,start,end});

test("the outer footprint radius is scaled by the square root, not doubled",()=>{
  assert.ok(Math.abs((STREETLAMP_FPS_RADIUS_M/STREETLAMP_STOCK_RADIUS_M)**2-2)<1e-12);
});
test("local selection is bounded, seed-stable, and retained lamps have a separate exit radius",()=>{
  const rows=[at("c",8,0,3),at("b",8,3,6),at("a",17,6,9),at("b",8,3,6),at("d",12,9,12)];
  assert.deepEqual(localLampCandidates(rows,{x:0,z:0},new Set()).map(a=>a.code),["b","c"]);
  assert.deepEqual(localLampCandidates([rows[2]],{x:0,z:0},new Set()),[]);
  assert.equal(localLampCandidates([rows[2]],{x:0,z:0},new Set(["a"]))[0].code,"a");
  assert.deepEqual(localLampCandidates(rows,undefined,new Set(["b","c"])),[]);
});
test("replace only currently owned fallback triangles; the unpatched pool restores exactly",()=>{
  const original=new Uint32Array([0,1,2,3,4,5,6,7,8,9,10,11]);
  const a=[at("a",2,0,3),at("b",4,3,9),at("c",8,9,12)];
  assert.deepEqual([...unownedPoolIndices(original,a,new Set(["b"]))],[0,1,2,9,10,11]);
  assert.deepEqual([...unownedPoolIndices(original,a,new Set(["a","c"]))],[3,4,5,6,7,8]);
  assert.equal(unownedPoolIndices(original,a,new Set()),original);
  assert.equal(unownedPoolIndices(original,[at("a",2,1,4)],new Set(["a"])),original);
});

test("the receiver softens the hotspot without flattening the shoulder",()=>{
  assert.equal(streetlampReceiverOpacity(0),.20);
  assert.equal(streetlampReceiverOpacity(.5),1);
  assert.equal(streetlampReceiverOpacity(1),1);
  assert.ok(streetlampReceiverOpacity(.375)>streetlampReceiverOpacity(.25));
});
