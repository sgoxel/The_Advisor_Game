import assert from "node:assert/strict";
import test from "node:test";
import {StableGrassSlots,uploadGrassRanges} from "../src/grass-preview-slots.ts";

test("a recycled grass X keeps its exact angle and only moves; visible neighbors are untouched",()=>{
  const pool=new StableGrassSlots<{x:number;angle:number}>([{key:"grass",maxRoots:3,planes:2}]);
  const rear={x:-12,angle:85},retained={x:4,angle:70},front={x:13,angle:110};
  const angles=new Map<number,number>(),positions=new Map<number,number>();
  const styleWrites:number[]=[],positionWrites:number[]=[],draws:number[]=[];
  const action={
    initialize(root:typeof rear,card:number,plane:number){styleWrites.push(card);angles.set(card,plane===1?root.angle:0);},
    position(root:typeof rear,first:number,planes:number){for(let i=first;i<first+planes;i++){positionWrites.push(i);positions.set(i,root.x);}},
    draw(i:number,card:number){draws[i]=card;},
  };
  pool.sync([rear,retained],()=>"grass",false,action);
  const [a,b]=pool.cardsFor(rear),near=pool.cardsFor(retained);
  assert.equal(angles.get(b),85);
  styleWrites.length=positionWrites.length=0;
  pool.sync([retained,front],()=>"grass",false,action);
  assert.deepEqual(pool.cardsFor(front),[a,b]);
  assert.deepEqual(pool.cardsFor(retained),near);
  assert.deepEqual(styleWrites,[]);
  assert.deepEqual(positionWrites,[a,b]);
  assert.equal(angles.get(b),85);
  assert.equal(positions.get(a),13);
  assert.equal(positions.get(near[0]),4);
  assert.deepEqual(new Set(draws.slice(0,pool.count)),new Set([...near,a,b]));
  assert.equal(pool.initialized,2);
});

test("dirty uploads coalesce adjacent slots without spanning retained slots",()=>{
  const calls:number[][]=[];
  const bytes=uploadGrassRanges(new Set([8,2,3,6,7]),48,32,(offset,len)=>calls.push([offset,len]));
  assert.deepEqual(calls,[[128,96],[320,144]]);
  assert.equal(bytes,240);
});