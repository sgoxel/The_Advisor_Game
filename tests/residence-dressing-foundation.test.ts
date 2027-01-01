import test from "node:test";
import assert from "node:assert/strict";
import {createMemoryBackend,FoundationCache,foundationStorageKey} from "../src/foundation-cache.ts";
import {planResidenceThemedDressing,hydrateResidenceDressingDescriptors,type ResidenceDressingInput} from "../src/residence-themed-dressing.ts";
import {readResidenceDressingFoundation,residenceDressingFoundationKey} from "../src/residence-dressing-foundation.ts";
function input(seed:string,owner="home/11"):ResidenceDressingInput{
 const room={key:owner+"/room/0",storey:0,bounds:{x0:-3,x1:3,y0:0,y1:3,z0:0,z1:6},zones:["living","wash"] as const},o={roomKey:room.key,storey:0};
 return {seed,interiorId:owner,room,supports:[{...o,key:"floor",kind:"floor",y:0,contact:room.bounds}],
  anchors:[{...o,key:"seat",supportKey:"floor",zone:"living",allowed:["low-stool","travel-trunk"],x:-2,y:0,z:3,direction:0},
   {...o,key:"chest",supportKey:"floor",zone:"living",allowed:["travel-trunk"],x:2,y:0,z:4,direction:2}],
  exclusions:[{kind:"passage",bounds:{x0:-.45,x1:.45,y0:0,y1:3,z0:0,z1:6}}],limit:2};
}
test("two SEED inputs use shared descriptor cache for three exact revisits; independent owner change only misses once",async()=>{
 const backend=createMemoryBackend(),cache=new FoundationCache(backend);let calls=0;
 const generate=(i:ResidenceDressingInput)=>{calls++;return planResidenceThemedDressing(i)};
 const a=input("ADVISOR-0126-KERRAN"),b=input("ADVISOR-0126-ALDERWICK");
 for(const i of [a,b]){
  const expected=planResidenceThemedDressing(i);assert.equal(expected.length,2);
  const cold=await readResidenceDressingFoundation(cache,i,{generate});assert.equal(cold.source,"generated");assert.deepEqual(cold.rows,expected);
  for(let repeat=0;repeat<3;repeat++){
   const warm=await readResidenceDressingFoundation(new FoundationCache(backend),i,{generate});assert.equal(warm.source,"persisted");assert.deepEqual(warm.rows,expected);
  }
 }
 assert.equal(calls,2);
 const changed={...a,anchors:[{...a.anchors[0],x:-1.8},a.anchors[1]]};
 const r=await readResidenceDressingFoundation(cache,changed,{generate});assert.equal(r.source,"generated");assert.notDeepEqual(r.rows,planResidenceThemedDressing(a));
 assert.equal((await readResidenceDressingFoundation(cache,b,{generate})).source,"persisted");
 assert.equal((await readResidenceDressingFoundation(cache,a,{generate})).source,"persisted");
 assert.equal((await readResidenceDressingFoundation(cache,changed,{generate})).source,"persisted");assert.equal(calls,3);
 const raw=await backend.read(foundationStorageKey(residenceDressingFoundationKey(a))) as {payload:unknown};
 assert.deepEqual(Object.keys(raw.payload as object).sort(),["input","rows"]);
 assert(!JSON.stringify(raw.payload).includes('"serial"'));
});
test("invalid descriptor, wrong input, version, seed and eviction miss; no partial or stale pose",async()=>{
 const backend=createMemoryBackend(),cache=new FoundationCache(backend),a=input("ADVISOR-0126-KERRAN");let calls=0;
 const generate=(i:ResidenceDressingInput)=>{calls++;return planResidenceThemedDressing(i)};
 await readResidenceDressingFoundation(cache,a,{generate});
 const k=residenceDressingFoundationKey(a),record=await backend.read(foundationStorageKey(k)) as {payload:{input:string;rows:unknown[]}};
 // Content digest matches deliberately malformed records, proving structural
 // validation in addition to integrity rejection.
 await cache.save(k,{input:record.payload.input,rows:[{slotKey:"seat",kind:"simple-shelf"}]});
 assert.equal((await readResidenceDressingFoundation(cache,a,{generate})).source,"generated");
 await cache.save(k,{input:"wrong",rows:[]});
 assert.equal((await readResidenceDressingFoundation(cache,a,{generate})).source,"generated");
 const broken=await backend.read(foundationStorageKey(k)) as {digest:string};
 await backend.write(foundationStorageKey(k),{...broken,digest:"bad"});
 assert.equal((await readResidenceDressingFoundation(cache,a,{generate})).source,"generated");
 assert.equal((await readResidenceDressingFoundation(cache,a,{generate,version:"future"})).source,"generated");
 assert.equal((await readResidenceDressingFoundation(cache,input("OTHER"),{generate})).source,"generated");
 await cache.remove(k);
 assert.equal((await readResidenceDressingFoundation(cache,a,{generate})).source,"generated");
 assert.equal(calls,7);
});
test("hydration rejects wrong/duplicate slot, extra fields, invalid recipe, stale support and invalid input",()=>{
 const i=input("ADVISOR-0126-KERRAN"),expected=planResidenceThemedDressing(i);
 const rows=expected.map(r=>({slotKey:r.slotKey,kind:r.recipe.key}));
 assert.deepEqual(hydrateResidenceDressingDescriptors(i,rows),expected);
 for(const invalid of [[rows[0],rows[0]],[...rows].reverse(),[{...rows[0],owner:{serial:10}}],[{...rows[0],slotKey:"unknown"}],[{...rows[0],kind:"unknown"}],null])
  assert.equal(hydrateResidenceDressingDescriptors(i,invalid),undefined);
 assert.equal(hydrateResidenceDressingDescriptors({...i,supports:[]},rows),undefined);
 assert.equal(hydrateResidenceDressingDescriptors({...i,limit:0},[]),undefined);
});
