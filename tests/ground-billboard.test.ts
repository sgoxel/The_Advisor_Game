import {BILLBOARD_CARD_CAP,BILLBOARD_STAGING_BYTES_PER_CARD,selectBillboardCards} from "../src/ground-billboard-data.ts";
import {test} from "node:test";
import assert from "node:assert/strict";
import {billboardRisingAxis,paletteBillboardRoots} from "../src/ground-billboard-data.ts";
import type {Tile} from "../src/world.ts";
test("composed vertex-color sampling blends the sprite base without changing its seed root",()=>{
 const tile={minX:-1,minZ:-1,size:2} as Tile,
 root={x:.25,z:.25,y:0,variant:12,kind:"grass",radiusM:.4,heightM:.6,rgb:[40,90,30] as const} as const,
 g={positions:new Float32Array([0,0,0,1,0,0,0,0,1]),indices:new Uint32Array([0,1,2]),
 colors:new Uint8Array([92,128,40,255,120,144,50,255,116,136,42,255])};
 const a=paletteBillboardRoots([root],tile,g);
 assert.equal(a.sampled,1);
 assert.deepEqual(a.roots[0],{...root,rgb:[106,134,43]});
 assert.deepEqual(root.rgb,[40,90,30]);
});
test("rising axis follows plane direction without going flat or singular overhead",()=>{
 for(const raw of [[0,1,0],[0,0,1],[0,0,-1],[.9,.3,.3]] as const){
  const a=billboardRisingAxis(raw);
  assert.ok(Math.abs(Math.hypot(...a)-1)<1e-9&&a[1]>.1);
  assert.equal(Math.sign(a[2]),Math.sign(raw[2]));
 }
});

test("seeded shrubs retain the local yellow or brown palette instead of a global green",()=>{
 const tile={minX:0,minZ:0,size:2} as Tile;
 const base={x:.4,z:.4,y:0,variant:12,kind:"shrub",radiusM:.4,heightM:.6,rgb:[40,90,30] as const} as const;
 const g={positions:new Float32Array([-1,0,-1,0,0,-1,-1,0,0,0,0,0,1,0,0,0,0,1]),
  indices:new Uint32Array([0,1,2,3,4,5]), colors:new Uint8Array([
   169,145,64,255,169,145,64,255,169,145,64,255,
   99,79,53,255,99,79,53,255,99,79,53,255])};
 const r=paletteBillboardRoots([base,{...base,x:1.4,z:1.3}],tile,g);
 assert.equal(r.sampled,2);
 assert.deepEqual(r.roots.map(p=>p.rgb),[[169,145,64],[99,79,53]]);
});

test("approved extra grass fills only safe surplus, without replacing any shrub or base root",()=>{
 const roots=Array.from({length:19_000},(_,i)=>({
  kind:(i<302||i===12_001?"shrub":"grass") as "shrub"|"grass",
  wideGrassSafe:i!==12_000,i
 }));
 const chosen=selectBillboardCards(roots);
 assert.equal(chosen.length,14_925);
 assert.deepEqual(chosen.slice(0,12_000),roots.slice(0,12_000));
 assert(chosen.slice(12_000).every(r=>r.kind==="grass"&&r.wideGrassSafe));
 assert.equal(new Set(chosen.map(r=>r.i)).size,chosen.length);
 assert.equal(chosen.filter(r=>r.kind==="shrub").length,302);
});
test("dense grass stays under the unsigned short cap and stages bounded arrays",()=>{
 const roots=Array.from({length:50_000},()=>({kind:"grass" as const,wideGrassSafe:true}));
 assert.equal(selectBillboardCards(roots).length,BILLBOARD_CARD_CAP);
 assert.equal(BILLBOARD_CARD_CAP,15_000);
 assert(BILLBOARD_CARD_CAP*4-1<=65535);
 assert.equal((14925-12000)*BILLBOARD_STAGING_BYTES_PER_CARD,549900);
 assert.equal(selectBillboardCards(roots.slice(0,9000)).length,9000);
});
