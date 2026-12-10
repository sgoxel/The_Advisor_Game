import assert from "node:assert/strict";
import {test} from "node:test";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {resolveConiferCrowAtlas} from "../src/conifer-crow-atlas.ts";
import {createCrowReceiptTracker,crowReceiptBytes} from "../src/conifer-crow-receipt.ts";
import {crowAtlasProof} from "../src/conifer-crow-atlas.generated.ts";
import {crowProofReady,crowProofInputHash} from "../tools/crow-proof-inputs.mjs";

test("atlas admits only proved four real owners and the exact reference SEED",()=>{
 assert.equal(resolveConiferCrowAtlas("ADVISOR-0126-KERRAN",true),null);
 assert.equal(resolveConiferCrowAtlas(crowAtlasProof.seed,false),null);
 assert.deepEqual(resolveConiferCrowAtlas(crowAtlasProof.seed,true)?.routes.map(r=>r.id),crowAtlasProof.rows.map(r=>r.id));
 assert.ok(crowProofReady());
 assert.equal(crowProofInputHash(),readFileSync("crow-proof-inputs.sha256","utf8").trim());
});
test("missing or altered reply fails closed and out-of-order success cannot replace a newer rejection",async()=>{
 const key="tile/test",p=new Float32Array([0,0,-0,1,0,0,0,0,1]),i=new Uint32Array([0,1,2]);
 const base={kind:"detail",tile:{key,size:2,level:17,minX:2,minZ:4},natural:{replaced:false,leaves:0,samples:0},data:{terrain:{positions:p,indices:i}}};
 const digest=(b:Uint8Array)=>createHash("sha256").update(b).digest("hex");
 const checked=digest(crowReceiptBytes(base)!);
 let finish:(s:string)=>void=()=>{};
 const tracker=createCrowReceiptTracker({[key]:checked},()=>new Promise<string>(r=>{finish=r;}));
 assert.equal(tracker.allows(key),false);
 tracker.observe(key,base,true);
 await Promise.resolve();tracker.observe(key,{...base,kind:"coverage"},true);
 finish(checked);await new Promise(r=>setImmediate(r));assert.equal(tracker.allows(key),false);
 const changed={...base,data:{terrain:{positions:new Float32Array([0,.01,0,1,0,0,0,0,1]),indices:i}}};
 assert.notEqual(digest(crowReceiptBytes(changed)!),checked);
 const stat=createCrowReceiptTracker({[key]:checked},async b=>digest(b));
 stat.observe(key,changed,true);await new Promise(r=>setImmediate(r));assert.equal(stat.allows(key),false);
 stat.observe(key,base,true);await new Promise(r=>setImmediate(r));assert.equal(stat.allows(key),true);
 assert.equal(stat.allows("tile/missing"),false);
});
