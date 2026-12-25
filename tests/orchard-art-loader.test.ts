import assert from "node:assert/strict";
import test from "node:test";
import {createHash} from "node:crypto";
import {createDeferredOrchardArt,orchardReadyCandidates} from "../src/orchard-art-loader.ts";
import {orchardArtTriangles,type OrchardArtEmitter} from "../src/orchard-art-metadata.ts";
import {themedArtGeometry} from "../src/themed-art-geometry.ts";
type Row={id:string;group:string;distanceM:number;triangles:number;orchard?:true};
const fruit:Row={id:"exact-rack",group:"orchard/fruit-drying-rack/0",distanceM:3,triangles:176,orchard:true};
const ladder:Row={id:"exact-ladder",group:"orchard/tripod-ladder/0",distanceM:5,triangles:108,orchard:true};
const stock:Row={id:"old-stock",group:"stock",distanceM:9,triangles:120};
const isOrchard=(r:Row)=>r.orchard===true,active=new Set<string>();
function controlled(){
 let loadCount=0,ready=0,failed=0;
 let resolve!:(value:{buildOrchardArt:OrchardArtEmitter})=>void,reject!:(error:Error)=>void;
 const body=new Promise<{buildOrchardArt:OrchardArtEmitter}>((res,rej)=>{resolve=res;reject=rej;});
 const loader=createDeferredOrchardArt(()=>{ready++},()=>{failed++},()=>{loadCount++;return body});
 return {loader,resolve,reject,counts:()=>({loadCount,ready,failed})};
}
test("cold and out-of-budget orchard cannot request its body or displace stock",async()=>{
 const x=controlled(),c=(rows:Row[])=>orchardReadyCandidates(rows,"low",active,x.loader,isOrchard);
 assert.deepEqual(c([stock]),[stock]);
 assert.deepEqual(c([stock,{...fruit,distanceM:65}]),[stock]);
 const crowd=Array.from({length:120},(_,i):Row=>({id:"crowd/"+i,group:"stock",distanceM:1,triangles:12}));
 assert.deepEqual(c([...crowd,ladder]),crowd);
 await Promise.resolve();assert.deepEqual(x.counts(),{loadCount:0,ready:0,failed:0});assert.equal(x.loader.state,"idle");
 x.loader.dispose();
});
test("one budget-selected near request, pending preserves stock, current rows alone eligible on ready/re-entry",async()=>{
 const x=controlled(),c=(rows:Row[])=>orchardReadyCandidates(rows,"auto",active,x.loader,isOrchard);
 assert.deepEqual(c([stock,fruit,ladder]),[stock]);assert.equal(x.loader.state,"loading");
 assert.deepEqual(c([stock,fruit,ladder]),[stock]);const completion=x.loader.ensure();
 assert.deepEqual(c([stock]),[stock]);await Promise.resolve();assert.equal(x.counts().loadCount,1);
 const emitter:OrchardArtEmitter=()=>{};x.resolve({buildOrchardArt:emitter});await completion;
 assert.equal(x.loader.emitter,emitter);assert.equal(x.loader.state,"ready");assert.deepEqual(x.counts(),{loadCount:1,ready:1,failed:0});
 // Source withdrawn while network was in flight: no reintroduced stale IDs.
 assert.deepEqual(c([stock]),[stock]);
 assert.deepEqual(c([stock,ladder]),[stock,ladder]);assert.equal(x.counts().loadCount,1);
 x.loader.dispose();assert.equal(x.loader.emitter,undefined);assert.deepEqual(c([stock,fruit]),[stock]);
});
test("failed and disposed request fail closed, no repeated fetch or stale wake",async()=>{
 const x=controlled();orchardReadyCandidates([stock,fruit],"low",active,x.loader,isOrchard);const p=x.loader.ensure();await Promise.resolve();
 x.reject(Error("offline"));await p;assert.equal(x.loader.state,"failed");
 for(let i=0;i<6;i++)assert.deepEqual(orchardReadyCandidates([stock,ladder],"low",active,x.loader,isOrchard),[stock]);
 assert.deepEqual(x.counts(),{loadCount:1,ready:0,failed:1});
 const y=controlled();orchardReadyCandidates([fruit],"auto",active,y.loader,isOrchard);const q=y.loader.ensure();await Promise.resolve();
 y.loader.dispose();y.resolve({buildOrchardArt:()=>{}});await q;assert.equal(y.loader.state,"disposed");assert.equal(y.loader.emitter,undefined);
 assert.deepEqual(y.counts(),{loadCount:1,ready:0,failed:0});
});
test("actual deferred emitter exactly reproduces released normalized meshes",async()=>{
 const art=[{family:"orchard",kind:"tripod-ladder",variant:0},{family:"orchard",kind:"fruit-drying-rack",variant:0}] as const;
 assert.deepEqual(art.map(orchardArtTriangles),[108,176]);for(const key of art)assert.equal(themedArtGeometry(key),undefined);
 let ready=0;const loader=createDeferredOrchardArt(()=>{ready++},error=>{throw error});
 await loader.ensure();assert.equal(ready,1);assert(loader.emitter);
 const hashes=art.map(key=>createHash("sha256").update(JSON.stringify(themedArtGeometry(key,loader.emitter))).digest("hex"));
 assert.deepEqual(hashes,[
  "5ec3e09a6a5524d19b4aecc3139a38899430a996f178110aead0a9766a47d191",
  "d8dc11cd9edba5f83f78c2afe3c23ba5ca4c3e13fe9073be8a036289841e1324"
 ]);
 assert.throws(()=>themedArtGeometry(art[0],()=>{}),/mismatched exact/);
 // An ordinary stock art still needs no deferred body provider.
 const ordinary={family:"residence",kind:"low-stool",variant:0} as const;
 assert.deepEqual(themedArtGeometry(ordinary),themedArtGeometry(ordinary,loader.emitter));
 loader.dispose();
});
