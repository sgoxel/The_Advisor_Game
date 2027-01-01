import assert from "node:assert/strict";
import test from "node:test";
import type {Geometry,NightGlowBuilding,NightGlowPane} from "../src/geometry-core.ts";
import {selectPaneGlow,validPaneGlowRanges} from "../src/residence-window-glow-ranges.ts";
import {nativeMasonryBounceWeight} from "../src/residence-native-wall-bounce.ts";
import type {RoomBounce} from "../src/residence-room-bounce.ts";
import {WORLD_SURFACE} from "../src/world-metal.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M} from "../src/planet.ts";
const geom=(n:number):Geometry=>({positions:new Float32Array(n*3),normals:new Float32Array(n*3),colors:new Uint8Array(n*4),indices:Uint32Array.from({length:n},(_,i)=>i)});
const panes:NightGlowPane[]=["a","b","c"].map((id,i)=>({id,side:0,left:i,right:i+1,bottom:1,top:2,solid:[i*6,(i+1)*6],spill:[i*48,(i+1)*48]}));
const building:NightGlowBuilding={code:"owner",kind:"residence",x:0,z:0,widthM:5,depthM:5,yawRad:0,geometry:geom(18),interiorGeometry:geom(144),panes};
test("switching a single room pane reuses source vertices and preserves sibling index spans",()=>{
 for(const mode of ["solid","spill"] as const){
  const g=mode==="solid"?building.geometry:building.interiorGeometry!,n=mode==="solid"?6:48;
  assert(validPaneGlowRanges(panes,g,mode));
  assert.equal(selectPaneGlow(building,mode,new Set(["a","b","c"])),g);
  const changed=selectPaneGlow(building,mode,new Set(["a","c"]))!;
  assert.deepEqual([...changed.indices],[...g.indices.slice(0,n),...g.indices.slice(2*n)]);
  assert.equal(changed.positions,g.positions);assert.equal(changed.colors,g.colors);
  assert.equal(selectPaneGlow(building,mode,new Set(["a","c"])),changed);
  assert.equal(selectPaneGlow(building,mode,new Set()),undefined);
  assert.equal(validPaneGlowRanges([panes[0]!,panes[0]!,panes[2]!],g,mode),false);
  assert.equal(validPaneGlowRanges([panes[0]!,panes[2]!],g,mode),false);
 }
});
test("interior plaster receives each active room only; outside and facing-away faces stay unchanged",()=>{
 const b:RoomBounce={origin:[0,0,0],across:[M,0,0],inward:[0,0,M],half:[2,1.5,2],gain:[.6,.45,.3],lamp:[0,1.34,0],otherLamps:[]};
 const other:RoomBounce={...b,origin:[6/M,0,0]},tag=WORLD_SURFACE.interiorPlaster,p=[8/M,0,0] as const;
 assert(nativeMasonryBounceWeight({...b,otherRooms:[other]},p,[-1,0,0],tag)>0);
 assert.equal(nativeMasonryBounceWeight(b,p,[-1,0,0],tag),0);
 assert.equal(nativeMasonryBounceWeight({...b,otherRooms:[other]},p,[1,0,0],tag),0);
 assert.equal(nativeMasonryBounceWeight({...b,otherRooms:[other]},p,[-1,0,0],WORLD_SURFACE.plaster),0);
});
