import test from "node:test";
import assert from "node:assert/strict";
import {FoundationCache,createMemoryBackend} from "../src/foundation-cache.ts";
import {readNaturalSurfaceFoundation,naturalSurfaceCodec,naturalSurfacePilotVersion} from "../src/natural-surface-foundation.ts";
type Receipt=ReturnType<Parameters<typeof readNaturalSurfaceFoundation>[4]>;
const tile={key:"native/tile",minX:1.125,minZ:-3.75,size:2};
const sample=():Receipt=>({geometry:{positions:new Float32Array([-0,0,0,1,2.25,0,0,3,1]),
 normals:new Float32Array([0,1,0,0,1,0,0,1,0]),colors:new Uint8Array(12).fill(25),indices:new Uint32Array([0,1,2]),
 uvs:new Float32Array([0,0,1,0,0,1]),forestCoarseTint:new Uint8Array(12).fill(19)},replaced:true,
 leaves:2,samples:4,surfaceVertices:3,cpuScratchBytesEstimated:88,waterBoundary4:false});
const arrays=(r:Receipt)=>Object.values(r.geometry).map(a=>Array.from(new Uint8Array(a.buffer,a.byteOffset,a.byteLength)));
test("raw typed native receipt exact bytes and fresh independent transfer ownership for two SEEDs, 3 revisits",async()=>{
 const backend=createMemoryBackend(),cache=new FoundationCache(backend);let calls=0;
 for(const seed of ["ADVISOR-0126-ALDERWICK","ADVISOR-0126-KERRAN"]){
  const expected=arrays(sample()),generate=()=>{calls++;return sample()};
  const cold=await readNaturalSurfaceFoundation(cache,seed,tile,undefined,generate);assert.equal(cold.source,"generated");
  assert.deepEqual(arrays(cold.receipt),expected);
  const transferred=structuredClone(cold.receipt,{transfer:Object.values(cold.receipt.geometry).map(a=>a.buffer as ArrayBuffer)});
  assert.deepEqual(arrays(transferred),expected);
  for(let i=0;i<3;i++){
   const warm=await readNaturalSurfaceFoundation(new FoundationCache(backend),seed,tile,undefined,generate);assert.equal(warm.source,"persisted");
   assert.deepEqual(arrays(warm.receipt),expected);assert.equal(warm.receipt.waterBoundary4,false);
   const channels=Object.values(warm.receipt.geometry);
   assert.equal(new Set(channels.map(a=>a.buffer)).size,channels.length);
   structuredClone(warm.receipt,{transfer:channels.map(a=>a.buffer as ArrayBuffer)});
  }
 }
 assert.equal(calls,2);
});
test("changed exact coordinate, swamp, SEED, version and binary corruption regenerate only mismatched record",async()=>{
 const backend=createMemoryBackend(),cache=new FoundationCache(backend);let calls=0;
 const generate=()=>{calls++;return sample()};
 const seed="A",read=(t=tile,swamp:Parameters<typeof readNaturalSurfaceFoundation>[3]=undefined,version=undefined as string|undefined)=>readNaturalSurfaceFoundation(cache,seed,t,swamp,generate,version);
 await read();
 assert.equal((await read({...tile,minX:1.1250001})).source,"generated");
 const swamp={seed,key:tile.key,minX:tile.minX,minZ:tile.minZ,size:tile.size,samples:[],wetProbeCount:0,meanWetness:0};
 assert.equal((await read(tile,swamp)).source,"generated");
 assert.equal((await read(tile,undefined,"v-next")).source,"generated");
 assert.equal((await read()).source,"persisted");assert.equal(calls,4);
 const key=(await backend.list())[0],record=await backend.read(key) as {payload:Parameters<typeof naturalSurfaceCodec.measure>[0]};
 record.payload.receipt.geometry.positions[0]=7; // digest mismatch - raw byte change
 assert.equal((await read()).source,"generated");assert.equal(calls,5);
 assert.equal((await read({...tile,minX:1.1250001})).source,"persisted");
});
test("malformed binary channels, indices, counts, extra fields never become a cache hit",async()=>{
 for(const mutate of [
  (r:Receipt)=>{r.geometry.positions[0]=NaN},
  (r:Receipt)=>{r.geometry.indices[0]=99},
  (r:Receipt)=>{r.geometry.colors=new Uint8Array(11)},
  (r:Receipt)=>{r.geometry.uvs=new Float32Array(5)},
  (r:Receipt)=>{r.geometry.forestCoarseTint=new Uint8Array(3)},
  (r:Receipt)=>{r.surfaceVertices=99},
  (r:Receipt)=>{Object.assign(r.geometry,{unexpected:new Uint8Array(1)})},
 ]){
  const backend=createMemoryBackend(),cache=new FoundationCache(backend);
  const r=sample();mutate(r);
  await readNaturalSurfaceFoundation(cache,"A",tile,undefined,()=>r);assert.equal((await backend.list()).length,0);
  assert.equal((await readNaturalSurfaceFoundation(cache,"A",tile,undefined,sample)).source,"generated");
 }
});
test("nonreplacement returns original tri-state and is not persisted by this first replacement pilot",async()=>{
 const cache=new FoundationCache(createMemoryBackend());
 for(const waterBoundary4 of [undefined,false,true]){
  const result=await readNaturalSurfaceFoundation(cache,"A",tile,undefined,()=>({geometry:{positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()},replaced:false,leaves:0,samples:0,surfaceVertices:0,cpuScratchBytesEstimated:0,waterBoundary4}));
  assert.equal(result.source,"generated");assert.equal(result.receipt.waterBoundary4,waterBoundary4);
 }
 assert.equal((await cache.stats()).entries,0);
});

test("only 1024 native detail family admits verified recipe hash; missing or wrong values fail closed",()=>{
 const revision="a".repeat(64);
 assert.equal(naturalSurfacePilotVersion({size:1024},revision),"native-natural-surface-v1/1024/"+revision);
 for(const size of [2,16,256,512,2048])assert.equal(naturalSurfacePilotVersion({size},revision),undefined);
 for(const invalid of ["","missing","a".repeat(63),"g".repeat(64)])assert.equal(naturalSurfacePilotVersion({size:1024},invalid),undefined);
 assert.notEqual(naturalSurfacePilotVersion({size:1024},revision),naturalSurfacePilotVersion({size:1024},"b".repeat(64)));
});
