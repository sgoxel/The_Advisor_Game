import test from "node:test";
import assert from "node:assert/strict";
import {ALD_ART_OWNER,ALD_ART_ROOM,ALD_ART_RECIPES,aldArtSlot,aldStockGroup,aldArtGroup,aldArtReplacement,type AldSlot,type AldArtKind,type AldArtEmitter} from "../src/ald-original-art-metadata.ts";
import {createDeferredAldOriginalArt,selectAldOriginalCandidates} from "../src/ald-original-art-loader.ts";
import {selectThemedRenderProps} from "../src/themed-render-budget.ts";
import type {ThemedWorldProp} from "../src/themed-world-scene.ts";
const source={id:"residence/"+ALD_ART_OWNER,serial:7,residenceLightRoom:ALD_ART_ROOM};
const row=(kind:AldArtKind):ThemedWorldProp=>{const r=ALD_ART_RECIPES[kind];return {id:ALD_ART_ROOM+"/hall-trial-v2/"+r.slot,art:kind==="silent-lute-display"?{family:"market",kind:"woven-basket",variant:0}:{family:"cafe",kind:"oat-loaf",variant:0},aldOriginal:kind,x:1,y:2,z:3,yaw:0};};
const lute=row("silent-lute-display"),seal=row("blank-wax-seal-display");
const slot=aldArtSlot(source,lute)!;assert(slot);const sealSlot=aldArtSlot(source,seal)!;assert(sealSlot);
const cand=(r:ThemedWorldProp,s?:AldSlot)=>({id:r.id,row:r,ald:s,group:s?aldStockGroup(s):r.art.family+"/"+r.art.kind+"/"+r.art.variant,triangles:r===lute?276:r===seal?46:180,distanceM:4});
const rows=[cand(lute,slot),cand(seal,sealSlot),cand({...lute,id:"east-basket",aldOriginal:undefined}),cand({...seal,id:"east-loaf",aldOriginal:undefined})];
const alt=(p:typeof rows[number])=>({...p,row:aldArtReplacement(p.row,p.ald!),group:aldArtGroup(p.ald!),triangles:ALD_ART_RECIPES[p.ald!.kind].triangles});
const mock:AldArtEmitter=()=>{}; // loader test double only; never rendered as real art.
const selected=(r:readonly typeof rows[number][])=>selectThemedRenderProps(r,"low").selected.map(q=>q.id).sort();
test("Ald native slot marker exact owner/room/id/stock, new centre changes only its measured height",()=>{
 assert(aldArtSlot(source,lute));assert(!aldArtSlot({...source,id:"other"},lute));assert(!aldArtSlot({...source,serial:0},lute));assert(!aldArtSlot(source,{...lute,id:lute.id+"/other"}));assert(!aldArtSlot(source,{...lute,aldOriginal:undefined}));assert.equal(aldArtSlot({...source,residenceLightRoom:"upper"},lute)?.nearRoom,false);
 for(const [stock,s] of [[lute,slot],[seal,sealSlot]] as const){const q=aldArtReplacement(stock,s),r=ALD_ART_RECIPES[s.kind];assert.equal(q.id,stock.id);assert.equal(q.x,stock.x);assert.equal(q.z,stock.z);assert.equal(q.yaw,stock.yaw);assert(Math.abs(q.y-r.sizeM[1]/2-(stock.y-r.stockSize[1]/2))<1e-10);}
});
test("Cold, pending, ready, denied alt batch, partial approval and return preserve stock peers/IDs",async()=>{
 let calls=0,ready=0,resolve!:(value:{buildAldOriginalArt:AldArtEmitter})=>void;
 const loader=createDeferredAldOriginalArt(()=>ready++,()=>assert.fail("unexpected load failure"),()=>{calls++;return new Promise(r=>resolve=r);});
 const run=(r=rows,allowed=(p:typeof rows[number])=>true,was=()=>false)=>selectAldOriginalCandidates(r,"low",new Set(),loader,alt,was,allowed);
 const cold=rows.map(p=>p.ald?{...p,distanceM:20,ald:{...p.ald,nearRoom:false}}:p);assert.equal(run(cold).rows,cold);assert.equal(calls,0);assert.equal(loader.state,"idle");
 assert.equal(run().rows,rows);assert.equal(loader.state,"loading");await Promise.resolve();assert.equal(calls,1);assert.equal(run().rows,rows);resolve({buildAldOriginalArt:mock});await loader.ensure();assert.equal(ready,1);
 const denied=run(rows,()=>false);assert.equal(denied.rows,rows);assert(denied.retry);const one=run(rows,p=>p.id===lute.id);assert.equal(one.rows.filter(q=>q.row.art.family==="ald-gallery").length,1);assert(one.retry);assert.deepEqual(selected(one.rows),selected(rows));assert.equal(one.rows[2],rows[2]);assert.equal(one.rows[3],rows[3]);
 const both=run();assert.equal(both.rows.filter(q=>q.row.art.family==="ald-gallery").length,2);assert.deepEqual(selected(both.rows),selected(rows));assert(!both.retry);assert.equal(calls,1);
 const shared=[...rows,{...rows[2],group:rows[0].group}];assert.equal(run(shared).rows.find(q=>q.id===lute.id)?.row.art.family,"market","never switch a group with a stock peer");
 assert.equal(run([]).rows.length,0,"withdrawn owner renders no original");assert.equal(run(cold).rows,cold,"different current room cannot activate a previously unpresented alternate");assert.equal(calls,1);loader.dispose();assert.equal(loader.state,"disposed");
});
test("Failed and disposed async bodies never remove stock",async()=>{
 let failed=0;const loader=createDeferredAldOriginalArt(()=>assert.fail("must not become ready"),()=>failed++,async()=>{throw Error("simulated failure");});
 const run=()=>selectAldOriginalCandidates(rows,"low",new Set(),loader,alt,()=>false,()=>assert.fail("must not reserve"));assert.equal(run().rows,rows);await loader.ensure();assert.equal(loader.state,"failed");assert.equal(run().rows,rows);assert.equal(failed,1);
 let resolve!:(b:{buildAldOriginalArt:AldArtEmitter})=>void;const delayed=createDeferredAldOriginalArt(()=>assert.fail("disposed body cannot wake"),()=>assert.fail("disposed body cannot fail"),()=>new Promise(r=>resolve=r));const pending=delayed.ensure();await Promise.resolve();delayed.dispose();resolve({buildAldOriginalArt:mock});await pending;assert.equal(delayed.state,"disposed");assert.equal(delayed.emitter,undefined);
});
