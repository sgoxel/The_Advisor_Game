import test from "node:test";
import assert from "node:assert/strict";
import {FoundationCache,createMemoryBackend,foundationStorageKey} from "../src/foundation-cache.ts";
import {macroRoadFoundationKey,validateMacroRoadFoundation,persistMacroRoadFoundation,hydrateMacroRoadFoundation,takeHydratedMacroRoadFoundation,type MacroRoadFoundation} from "../src/macro-road-foundation-cache.ts";

const fixture=(seed:string):MacroRoadFoundation=>{
  const node=(id:string,x:number)=>({id,code:seed+"/"+id,kind:"village" as const,x,z:0,continent:0,country:0,canonicalPosition:{lon:x/100,lat:0,elevation:0}});
  const from=node("a",0),to=node("b",1);
  return {seed,fingerprint:"1234567890abcdef",network:{edges:[{id:"ab",from,to,points:[{x:0,z:0,position:{lon:0,lat:0}},{x:1,z:0,position:{lon:.01,lat:0}}],kind:"link",fallback:false}],connections:[{from:"a",to:"b",legs:[{edgeId:"ab",reverse:false}]}],junctions:[],telemetry:{version:"macro-roads-v2",physicalEdges:1,connections:1,junctions:0}} as MacroRoadFoundation["network"]};
};
const backend=createMemoryBackend(),cache=new FoundationCache({...backend,durable:true});
test("two SEED records and exact version/fingerprint boundaries",async()=>{
  const a=fixture("ALPHA"),b=fixture("BETA");
  assert(validateMacroRoadFoundation(a,"ALPHA")&&validateMacroRoadFoundation(b,"BETA"));
  assert(!validateMacroRoadFoundation(a,"BETA"));
  assert(await persistMacroRoadFoundation(a,cache)&&await persistMacroRoadFoundation(b,cache));
  assert.deepEqual(await cache.load(macroRoadFoundationKey("ALPHA")),a);
  assert.deepEqual(await cache.load(macroRoadFoundationKey("BETA")),b);
  assert.equal(await cache.load(macroRoadFoundationKey("ALPHA","obsolete")),undefined);
  assert.equal(await cache.load(macroRoadFoundationKey("ALPHA",undefined,"obsolete")),undefined);
  assert.equal(await cache.load(macroRoadFoundationKey("ALPHA",undefined,undefined,"old-build")),undefined);
  const key=macroRoadFoundationKey("BETA"),storageKey=foundationStorageKey(key);
  const raw=structuredClone(await backend.read(storageKey)) as {payload:MacroRoadFoundation};
  raw.payload.network.edges[0].from.x+=1;await backend.write(storageKey,raw);
  assert.equal(await cache.load(key),undefined);
  await hydrateMacroRoadFoundation(cache,"ALPHA");
  assert.deepEqual(takeHydratedMacroRoadFoundation("ALPHA",a.fingerprint,a.network.telemetry.version),a.network);
  assert.equal(takeHydratedMacroRoadFoundation("ALPHA",a.fingerprint,a.network.telemetry.version),undefined);
});
test("bad topology and nonfinite/cross-seed geometry fail closed",()=>{
  const a=fixture("ALPHA");
  for(const change of [
    (v:MacroRoadFoundation)=>v.network.connections[0].legs[0].edgeId="unknown",
    (v:MacroRoadFoundation)=>v.network.connections[0].legs[0].reverse=true,
    (v:MacroRoadFoundation)=>v.network.edges[0].from.code="BETA/a",
    (v:MacroRoadFoundation)=>v.network.edges[0].from.x=Infinity,
    (v:MacroRoadFoundation)=>v.network.edges.push(v.network.edges[0]),
  ]){const v=structuredClone(a);change(v);assert(!validateMacroRoadFoundation(v,"ALPHA"));}
});

test("unavailable backend cannot publish a generated record",async()=>{
  assert.equal(await persistMacroRoadFoundation(fixture("ALPHA"),new FoundationCache(createMemoryBackend())),false);
  const failing=new FoundationCache({...createMemoryBackend(),durable:true,write:async()=>{throw Error("quota")}});
  assert.equal(await persistMacroRoadFoundation(fixture("ALPHA"),failing),false);
});
