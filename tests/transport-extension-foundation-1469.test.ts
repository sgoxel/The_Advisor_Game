import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {FoundationCache,createMemoryBackend,foundationStorageKey} from "../src/foundation-cache.ts";
import {createImmutableSeedFoundation} from "../src/immutable-seed-foundation.ts";
import {validateTransportExtensionFoundation,transportExtensionFoundationKey,persistTransportExtensionFoundation,type TransportExtensionFoundation} from "../src/transport-extension-foundation.ts";
const seed="ADVISOR-0126-ALDERWICK";
const stored=JSON.parse(readFileSync(new URL("../src/generated/transport-extensions.json",import.meta.url),"utf8"));
const payload={seed,fingerprint:stored.fingerprint,extensions:stored.extensions} as TransportExtensionFoundation;
test("actual shipped extension graph has consistent roads, borders, harbor nodes and ferries",()=>{
 assert(validateTransportExtensionFoundation(payload,seed));
 assert(payload.extensions.roads.length>0&&payload.extensions.harbors.length>0&&payload.extensions.ferries.length>0);
 assert(!validateTransportExtensionFoundation(payload,"ADVISOR-0126-KERRAN"));
 const cases=[
  (v:any)=>v.extensions.roads[0].centerline[0].x=Infinity,
  (v:any)=>v.extensions.borderCrossings[0].roadCode="missing",
  (v:any)=>v.extensions.harborNodes[0]=null,
  (v:any)=>v.extensions.harbors[0]=null,
  (v:any)=>v.extensions.harbors[0].roadCode="missing",
  (v:any)=>v.extensions.ferries[0].toHarborCode="missing",
  (v:any)=>v.extensions.roads.push(v.extensions.roads[0]),
  (v:any)=>v.fingerprint="wrong",
 ];
 for(const change of cases){const v=structuredClone(payload);change(v);assert.equal(validateTransportExtensionFoundation(v,seed),false);}
});
test("separate versioned family, real payload roundtrip, corrupt record and storage failures",async()=>{
 const backend=createMemoryBackend(),cache=new FoundationCache({...backend,durable:true});
 assert(await persistTransportExtensionFoundation(payload,cache));
 const k=transportExtensionFoundationKey(seed);assert.deepEqual(await cache.load(k),payload);
 for(const key of [transportExtensionFoundationKey("OTHER"),transportExtensionFoundationKey(seed,"old"),transportExtensionFoundationKey(seed,undefined,"old"),transportExtensionFoundationKey(seed,undefined,undefined,"old")])assert.equal(await cache.load(key),undefined);
 const id=foundationStorageKey(k),raw=structuredClone(await backend.read(id)) as {payload:any};raw.payload.extensions.roads[0].fromX+=1;await backend.write(id,raw);assert.equal(await cache.load(k),undefined);
 assert.equal(await persistTransportExtensionFoundation(payload,new FoundationCache({...createMemoryBackend(),durable:true,write:async()=>{throw Error("quota")}})),false);
});
test("shared slot never admits late, wrong-fingerprint or already-consumed payloads",async()=>{
 const slot=createImmutableSeedFoundation("test","v1",validateTransportExtensionFoundation);
 const backend=createMemoryBackend(),cache=new FoundationCache({...backend,durable:true});assert(await slot.persist(payload,cache));await slot.hydrate(cache,seed);
 assert.equal(slot.take(seed,"wrong-fingerprint"),undefined);assert.equal(slot.take(seed,payload.fingerprint),undefined);
 const second=createImmutableSeedFoundation("test","v1",validateTransportExtensionFoundation);await second.hydrate(cache,seed);assert.deepEqual(second.take(seed,payload.fingerprint),payload);assert.equal(second.take(seed,payload.fingerprint),undefined);
 let release!:(v:unknown)=>void;const pending=new Promise(resolve=>{release=resolve;});const slow=new FoundationCache({...backend,durable:true,read:()=>pending});
 const late=createImmutableSeedFoundation("test","v1",validateTransportExtensionFoundation);await late.hydrate(slow,seed,1);release(await backend.read(foundationStorageKey(slot.key(seed))));await pending;await Promise.resolve();assert.equal(late.take(seed,payload.fingerprint),undefined);
});
