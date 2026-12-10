import assert from "node:assert/strict";
import test from "node:test";
import {billboardAdjacentTiles,billboardNext,BILLBOARD_WARM_LIMIT,shouldDropSpeculativeBillboardJob} from "../src/ground-billboard-prefetch.ts";
import type {Tile} from "../src/world.ts";
import {BILLBOARD_RESULT_MAX_ESTIMATE_BYTES,BILLBOARD_WARM_RESERVE_BYTES,billboardWarmReservationFits} from "../src/ground-billboard-worker-budget.ts";

const level=17, n=2**level;
function patch(x:number,z:number){
 const tile={level,x,z,size:2,minX:x*2-n,minZ:z*2-n,key:`${x}/${z}`} as Tile;
 return {tile,serial:z*n+x};
}
test("first ring excludes visible tiles, wraps longitude, never wraps a pole",()=>{
 const visible=[patch(n-1,0),patch(n-2,0)];
 const rows=billboardAdjacentTiles(visible,(_l,x,z)=>patch(x,z),{x:n-1,z:-n+1},{x:1,z:0});
 assert.equal(rows[0].tile.x,0);
 assert(rows.some(r=>r.tile.z===1));
 assert(rows.every(r=>!visible.some(v=>v.serial===r.serial)&&r.tile.z<=1));
 assert.equal(new Set(rows.map(r=>r.serial)).size,rows.length);
});
test("warm radius fixed and direction ranks probable view without choosing distant tile",()=>{
 const visible=Array.from({length:12},(_,i)=>patch(n/2+i,n/2));
 const rows=billboardAdjacentTiles(visible,(_l,x,z)=>patch(x,z),{x:12,z:1},{x:0,z:1});
 assert.equal(rows.length,BILLBOARD_WARM_LIMIT);
 assert.equal(rows[0].tile.z,n/2+1);
});
test("visible jobs preempt candidate selection; complete visible receipts promote without new dispatch",()=>{
 const visible=[{serial:1},{serial:2}],warm=[{serial:3},{serial:4}];
 const ready=new Set([1,3]);
 let admissionCalls=0;
 const next=(v=visible)=>billboardNext(v,warm,s=>ready.has(s),()=>{admissionCalls++;return true;});
 assert.deepEqual(next(),{tile:{serial:2},speculative:false});
 assert.equal(admissionCalls,0);
 ready.add(2);
 assert.equal(billboardNext(visible,warm,s=>ready.has(s),()=>false),undefined);
 assert.deepEqual(next([{serial:3}]),{tile:{serial:4},speculative:true});
 assert.deepEqual(next([{serial:5}]),{tile:{serial:5},speculative:false});
});


test("hard reversal drops an obsolete held background job before new visible work",()=>{
 const held={serial:11,speculative:true};
 assert.equal(shouldDropSpeculativeBillboardJob(held,new Set([31,41]),true),true);
 assert.equal(shouldDropSpeculativeBillboardJob(held,new Set([11,31]),true),false);
 assert.equal(shouldDropSpeculativeBillboardJob(held,new Set([31,41]),false),false);
 assert.equal(shouldDropSpeculativeBillboardJob({...held,speculative:false},new Set([31,41]),true),false);
});

test("reserve the cloned terrain and maximum receipt before permitting optional work",()=>{
 const trimStart=800_000_000, threshold=trimStart*.85;
 assert.equal(BILLBOARD_WARM_RESERVE_BYTES,846_912);
 assert.equal(BILLBOARD_WARM_LIMIT*BILLBOARD_RESULT_MAX_ESTIMATE_BYTES,5_161_984);
 assert.equal(billboardWarmReservationFits(threshold-BILLBOARD_WARM_RESERVE_BYTES-1,trimStart),true);
 assert.equal(billboardWarmReservationFits(threshold-BILLBOARD_WARM_RESERVE_BYTES,trimStart),false);
 assert.equal(billboardWarmReservationFits(threshold-600_000,trimStart),false);
 assert.equal(billboardWarmReservationFits(NaN,trimStart),false);
 assert.equal(billboardWarmReservationFits(0,Infinity),false);
 const ready=new Set([1]), warm=[{serial:3}], visible=[{serial:1},{serial:2}];
 let gatingCalls=0;
 const underPressure=()=>{
   gatingCalls++;
   return billboardWarmReservationFits(threshold-600_000,trimStart);
 };
 assert.deepEqual(billboardNext(visible,warm,id=>ready.has(id),underPressure),{tile:{serial:2},speculative:false});
 assert.equal(gatingCalls,0);
 ready.add(2);
 assert.equal(billboardNext(visible,warm,id=>ready.has(id),underPressure),undefined);
 assert.equal(gatingCalls,1);
});
