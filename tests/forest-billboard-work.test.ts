import assert from "node:assert/strict";
import {test} from "node:test";
import {createForestBillboardQueue,createForestBillboardWorkerCache,FOREST_BILLBOARD_WORK_LIMITS,
  type ForestBillboardDemand,type ForestBillboardReply,type ForestBillboardWork} from "../src/forest-billboard-work.ts";
import {nativeForestDressingHalo} from "../src/forest-dressing-halo.ts";
import type {ForestDressingReceipt} from "../src/forest-themed-dressing.ts";
import type {GroundBillboardReply,GroundBillboardRequest} from "../src/ground-billboard-worker.ts";
import {tileForPosition,WORLD_SEED} from "../src/world.ts";

const focus={x:-81955,z:-26239},tile=tileForPosition(focus.x,focus.z);
const installed=nativeForestDressingHalo(tile)!.tiles.map((tile,i)=>({tile,serial:i+10}));
const demand:ForestBillboardDemand={installed,targets:[installed[0]]};
const row:ForestDressingReceipt={owner:tile.key,id:"fixture",anchorKey:"fixture",theme:"forest",model:"forest-fern",
  variant:0,x:focus.x,z:focus.z,y:12,yaw:0};
const reply=(q:ForestBillboardWork):ForestBillboardReply=>({kind:"forest",key:q.tile.key,id:q.id,serial:q.serial,
  stamp:q.stamp,seed:WORLD_SEED,status:"ready",rows:[row]});

test("forest admission requires all nine installed generations and the close owner, and holds only one job",()=>{
  const q=createForestBillboardQueue(WORLD_SEED);
  q.setDemand({...demand,installed:installed.slice(0,8)},focus);assert.equal(q.next(1),undefined);
  q.setDemand({...demand,installed:[...installed,{...installed[0]}]},focus);assert.equal(q.next(1),undefined);
  q.setDemand(demand,{x:focus.x+20,z:focus.z});assert.equal(q.next(1),undefined);
  q.setDemand(demand,focus);
  const a=q.next(1);assert.ok(a);assert.equal(a.halo.length,9);
  assert.equal(q.next(2),undefined);assert.equal(q.rows(tile.key,10),undefined);
  assert.equal(q.accept(a,{...reply(a),stamp:"other neighbour"}),false);
  const b=q.next(2);assert.ok(b);
  assert.equal(q.accept(b,reply(b)),true);
  assert.deepEqual(q.rows(tile.key,10),[row]);assert.equal(q.rows(tile.key,9),undefined);
  const newer={...demand,installed:installed.map((r,i)=>i===8?{...r,serial:r.serial+100}:r)};
  q.setDemand(newer,focus);assert.equal(q.rows(tile.key,10),undefined);
  const c=q.next(3);assert.ok(c);assert.notEqual(c.stamp,b.stamp);
  q.setDemand(undefined);q.setDemand(newer,focus);
  assert.equal(q.accept(c,reply(c)),false,"a withdrawn request cannot publish even after re-entering");
  assert.equal(q.rows(tile.key,10),undefined);
});

test("behind-camera fallback checks a native target, reuses exact grass roots and yields after one capture",()=>{
  const q=createForestBillboardQueue(WORLD_SEED),cache=createForestBillboardWorkerCache(WORLD_SEED);
  q.setDemand(demand,focus);
  const a=q.next(1);assert.ok(a);
  let captures=0,planned=0,trees=0;
  const ready=cache.run(a,{targetHasTree:()=>false,capture(){captures++;return undefined;},plan(){planned++;return [];}});
  assert.equal(ready.status,"ready");assert.equal(captures+planned,0);
  const memo=createForestBillboardWorkerCache(WORLD_SEED),sourceRoot={kind:"shrub" as const,x:focus.x,z:focus.z,radiusM:.8,heightM:.5};
  memo.remember(WORLD_SEED,installed[0],[sourceRoot]);
  const authority={
    targetHasTree(){trees++;return true;},
    capture(owner:typeof tile,serial:number){
      captures++;assert.notEqual(owner.key,tile.key,"current pre-camera roots must not be regenerated");
      return {seed:WORLD_SEED,tileKey:owner.key,serial,roots:[]};
    },
    plan(_owner:typeof tile,source:Parameters<Parameters<typeof memo.run>[1]["plan"]>[1]){
      planned++;
      assert.deepEqual(source.billboards(tile,10)?.roots,[sourceRoot]);
      assert.equal(source.billboards(tile,999),undefined);
      assert.equal(installed.filter(p=>source.currentSerial(p.tile)===p.serial).length,9);
      return [row];
    },
  };
  const malformed=memo.run({...a,halo:[...a.halo].reverse()},authority);
  assert.equal(malformed.status,"unavailable");assert.equal(captures+trees,0);
  for(let i=1;i<=8;i++){
    const r=memo.run({...a,id:i},authority);
    assert.equal(captures,i);assert.equal(trees,1);
    assert.equal(r.status,i<8?"more":"ready");
  }
  assert.equal(planned,1);assert.equal(memo.evidence().snapshots,9);
  for(let i=0;i<50;i++)memo.remember(WORLD_SEED,{tile,serial:i+100},[sourceRoot]);
  assert.equal(memo.evidence().snapshots,FOREST_BILLBOARD_WORK_LIMITS.snapshots);
});

test("real billboard message entry retains ordinary grass and emits exact dense forest after optional halo steps",async()=>{
  const incoming: (GroundBillboardReply|ForestBillboardReply)[]=[];
  const scope={postMessage:(r:GroundBillboardReply|ForestBillboardReply)=>{incoming.push(r);},
    onmessage:undefined as undefined|((e:{data:GroundBillboardRequest|ForestBillboardWork})=>Promise<void>)};
  const oldSelf=Object.getOwnPropertyDescriptor(globalThis,"self");
  Object.defineProperty(globalThis,"self",{value:scope,configurable:true});
  try{
    await import("../src/ground-billboard-worker.ts");
    const ground:GroundBillboardRequest={id:1,tile,serial:10,terrain:{
      positions:Float32Array.of(-1,0,-1,1,0,-1,-1,0,1),
      indices:Uint32Array.of(0,1,2),colors:Uint8Array.of(35,85,35,255,35,85,35,255,35,85,35,255),
    }};
    await scope.onmessage!({data:ground});
    const grass=incoming.at(-1);assert.ok(grass&&!("kind" in grass));
    assert.ok(grass.result?.roots.some(p=>p.kind==="grass"));
    assert.ok(grass.result?.roots.some(p=>p.kind==="shrub"));
    const queue=createForestBillboardQueue(WORLD_SEED);
    queue.setDemand(demand,focus);
    for(let i=2;i<=9;i++){
      const f=queue.next(i);assert.ok(f);
      await scope.onmessage!({data:f});
      const native=incoming.at(-1);assert.ok(native&&"kind" in native);
      assert.equal(native.status,i<9?"more":"ready","eight remaining owner snapshots, one at a time");
      assert.equal(queue.accept(f,native),true);
    }
    const rows=queue.rows(tile.key,10);assert.ok(rows);assert.equal(rows.length,6);
    assert.ok(rows.every(p=>p.owner===tile.key&&p.theme==="forest"));
    await scope.onmessage!({data:{...ground,id:11}});
    const regular=incoming.at(-1);assert.ok(regular&&!("kind" in regular));
    assert.deepEqual(regular,{...grass,id:11});
  }finally{
    if(oldSelf)Object.defineProperty(globalThis,"self",oldSelf);else Reflect.deleteProperty(globalThis,"self");
  }
});
