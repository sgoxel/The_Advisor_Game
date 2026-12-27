import assert from "node:assert/strict";
import test from "node:test";
import {tileAt,tileForPosition,WORLD_SEED,type Tile} from "../src/world-core.ts";
import {createBillboardWarmQueue,nextBillboardWork,BILLBOARD_WARM_LIMIT,type BillboardInput,type BillboardWarmContext} from "../src/grass-preview-warm.ts";
import type {GroundBillboardRequest,GroundBillboardReply,GroundBillboardResult} from "../src/ground-billboard-worker.ts";
const fixture=tileForPosition(-48508.49072508867,11652.718504769502,17);
const empty={positions:new Float32Array([0,0,0,1,0,0,0,0,1]),indices:new Uint32Array([0,1,2]),colors:new Uint8Array(12)};
const root={x:fixture.minX+.5,z:fixture.minZ+.5,y:0,kind:"grass" as const,variant:0,radiusM:.15,heightM:.15,rgb:[90,110,55] as const};
const result:GroundBillboardResult={roots:[root],sampled:0};
const center=(t:Tile)=>({x:t.minX+1,z:t.minZ+1});
function roster(radius:number){
 const rows=new Map<string,BillboardInput>(),by=new Map<string,BillboardInput>();let serial=0;
 for(let z=-radius;z<=radius;z++)for(let x=-radius;x<=radius;x++){
  const tile=tileAt(17,fixture.x+x,fixture.z+z),q={tile,serial:++serial,terrain:empty};rows.set(tile.key,q);by.set(`${tile.x}/${tile.z}`,q);
 }
 let live=true,spare=true,room=true;const requests:number[]=[];
 const context:BillboardWarmContext={current:t=>rows.get(t.key),neighbor:(_l,x,z)=>by.get(`${x}/${z}`),live:()=>live,spare:()=>spare,fits:n=>{requests.push(n);return room;}};
 const at=(x=0,z=0)=>by.get(`${fixture.x+x}/${fixture.z+z}`)!;
 const replace=(q:BillboardInput)=>{rows.set(q.tile.key,q);by.set(`${q.tile.x}/${q.tile.z}`,q);};
 return {context,at,replace,rows,requests,hide:()=>{live=false;},show:()=>{live=true;},pressure:(v:boolean)=>{room=!v;},busy:(v:boolean)=>{spare=!v;}};
}
function reply(job:GroundBillboardRequest,value:GroundBillboardResult|null=result):GroundBillboardReply{return {id:job.id,seed:WORLD_SEED,key:job.tile.key,serial:job.serial,result:value};}

test("active worker lease never asks forest or optional work while visible roots wait",()=>{
 const calls:string[]=[],first={type:"visible"},second={type:"forest"},third={type:"warm"};
 const take=(a:boolean,b:boolean)=>nextBillboardWork(()=>{calls.push("visible");return a?first:undefined;},()=>{calls.push("forest");return b?second:undefined;},()=>{calls.push("warm");return third;});
 assert.equal(take(true,true),first);assert.deepEqual(calls,["visible"]);calls.length=0;
 assert.equal(take(false,true),second);assert.deepEqual(calls,["visible","forest"]);calls.length=0;
 assert.equal(take(false,false),third);assert.deepEqual(calls,["visible","forest","warm"]);
});

test("actual canonical current terrain is warmed once in pan direction and reused only when visible",async t=>{
 const r=roster(1),q=createBillboardWarmQueue(WORLD_SEED),visible=[r.at()],east=r.at(1,0);
 // The actual finest native tile receipt, produced by the current world
 // composition path. Other surrounding rows are unit-test queue fixtures.
 const [{buildTile},{rebuildNaturalSurface},{refineTileSurfacePresentation},{appendWildernessGeometry},{convertTileGeometryToEnu}]=await Promise.all([
  import("../src/geometry-core.ts"),import("../src/natural-surface-mesh.ts"),import("../src/surface-refinement.ts"),import("../src/wilderness-geometry.ts"),import("../src/render-frame.ts"),
 ]);
 const native=rebuildNaturalSurface(east.tile,{positions:new Float32Array(),normals:new Float32Array(),indices:new Uint32Array(),colors:new Uint8Array()});
 let built=buildTile(east.tile,{skipBaseTerrain:native.replaced});if(native.replaced)built.terrain=native.geometry;
 built=refineTileSurfacePresentation(east.tile,built,native.replaced,native.waterBoundary4);appendWildernessGeometry(east.tile,built);convertTileGeometryToEnu(east.tile,built);
 const {positions,indices,colors}=built.terrain;assert(positions.length&&indices.length);
 const installed={...east,terrain:{positions,indices,colors}};r.replace(installed);
 const p=center(visible[0].tile);q.setDemand(r.context,visible,p);q.setDemand(r.context,visible,{x:p.x+.15,z:p.z});
 r.busy(true);assert.equal(q.next(1,()=>false),undefined);r.busy(false);r.pressure(true);assert.equal(q.next(1,()=>false),undefined);r.pressure(false);
 const work=q.next(1,()=>false);assert(work);assert.equal(work.tile.key,installed.tile.key);assert.equal(work.serial,installed.serial);assert.equal(work.terrain,installed.terrain);assert(work.speculative);
 assert.equal(q.next(2,()=>false),undefined);assert.equal(q.bytes(),1371200);assert.equal(q.promote(installed),undefined,"never draw a merely nearby warmed receipt");
 assert(q.accept(work,reply(work)));assert.equal(q.evidence().cached,1);assert.equal(q.bytes(),512);assert.equal(q.promote(installed),undefined);
 q.setDemand(r.context,[...visible,installed],{x:p.x+.3,z:p.z});assert.equal(q.promote(installed),result);assert.equal(q.promote(installed),undefined);assert.equal(q.bytes(),0);assert.equal(q.evidence().hits,1);assert.equal(q.evidence().dispatched,1);
 t.diagnostic(JSON.stringify({tile:installed.tile.key,serial:installed.serial,terrainBytes:positions.byteLength+indices.byteLength+colors.byteLength}));
});

test("reversal, hidden, withdrawal, changed serial and invalid worker reply never resurrect speculative roots",()=>{
 const r=roster(1),q=createBillboardWarmQueue(WORLD_SEED),v=[r.at()],p=center(v[0].tile);
 q.setDemand(r.context,v,p);q.setDemand(r.context,v,{x:p.x+.2,z:p.z});const east=q.next(1,()=>false)!;assert(east);
 q.setDemand(r.context,v,{x:p.x-.2,z:p.z});assert.equal(q.accept(east,reply(east)),false);assert.equal(q.bytes(),0);
 let west=q.next(2,()=>false)!;assert(west);assert(west.tile.x<fixture.x);r.hide();assert.equal(q.accept(west,reply(west)),false);r.show();q.setDemand(r.context,v,p);
 let work=q.next(3,()=>false)!;assert(work);const old=r.context.current(work.tile)!;r.replace({...old,serial:1000});q.setDemand(r.context,v,p);
 assert.equal(q.accept(work,reply(work)),false);assert.equal(q.bytes(),0);
 work=q.next(4,()=>false)!;assert(work);assert.equal(q.accept(work,{...reply(work),seed:"foreign"}),false);
 work=q.next(5,()=>false)!;assert(work);q.setDemand(undefined,[],p);q.setDemand(r.context,v,p);assert.equal(q.accept(work,reply(work)),false);assert.equal(q.evidence().cached,0);
});

test("offscreen cache has at most sixteen position-dependent receipts and releases on pressure/withdrawal",()=>{
 const r=roster(3),q=createBillboardWarmQueue(WORLD_SEED),v=[...r.rows.values()].filter(x=>Math.abs(x.tile.x-fixture.x)<=2&&Math.abs(x.tile.z-fixture.z)<=2),p=center(fixture);
 q.setDemand(r.context,v,p);
 for(let i=1;i<=BILLBOARD_WARM_LIMIT;i++){const work=q.next(i,()=>false)!;assert(work);assert(q.accept(work,reply(work)));}
 assert.equal(q.next(17,()=>false),undefined);assert.equal(q.evidence().cached,16);assert.equal(q.bytes(),16*512);
 q.clear();assert.equal(q.bytes(),0);r.pressure(true);assert.equal(q.next(18,()=>false),undefined);r.pressure(false);
 const work=q.next(19,()=>false)!;assert(work);q.setDemand(undefined,[],p);assert.equal(q.bytes(),1371200,"running clone reservation retained until reply");assert(!q.accept(work,reply(work)));assert.equal(q.bytes(),0);
});
