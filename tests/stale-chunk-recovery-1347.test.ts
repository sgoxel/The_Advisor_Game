import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { canonicalGamePage, canonicalGameEntry, isDynamicImportFailure, missingChunk, recoverStaleChunk, finishStaleChunkRecovery, STALE_CHUNK_ATTEMPT_KEY, type StaleChunkInput } from "../src/stale-chunk-recovery.ts";
const page = "https://sgoxel.github.io/The_Advisor_Game/", old = page + "assets/main-AMOcUshE.js", entry = page + "assets/game-OldHash1.js", next = page + "assets/game-NewHash2.js";
const raw = new TypeError("Failed to fetch dynamically imported module: " + old);
const html = (src = next) => `<html><head><script type="module" crossorigin src="${src}"></script></head></html>`;
const memory = (initial: Record<string,string> = {}) => { const values = new Map(Object.entries(initial)); return { values, getItem: (key:string) => values.get(key) ?? null, setItem: (key:string,value:string) => {values.set(key,value);}, removeItem: (key:string) => {values.delete(key);} }; };
function fixture(overrides: Partial<StaleChunkInput> = {}, index = html(), oldStatus = 404, nextStatus = 200) {
 const store = memory({"advisor.campaign.v1":"saved campaign sentinel","advisor.selection.v1":"saved selection sentinel"}), requests: {url:string;init:RequestInit}[] = [];
 const request = async (url:string, init:RequestInit) => { requests.push({url,init}); if(url===old)return new Response(null,{status:oldStatus}); if(url===page)return new Response(index,{headers:{"content-type":"text/html; charset=utf-8"}}); if(url===next)return new Response(null,{status:nextStatus,headers:{"content-type":"application/javascript"}}); throw Error("unexpected URL"); };
 return { store, requests, input: { raw, pageUrl:page, runningEntry:entry, entrySources:[entry], build:"a".repeat(40), online:true, store, request, ...overrides } satisfies StaleChunkInput };
}

test("confirmed stale 404 and changed reachable entry authorizes exactly one canonical reload without touching saves", async () => {
 const f=fixture(); assert.deepEqual(await recoverStaleChunk(f.input),{action:"reload",canonical:page});
 assert.deepEqual(f.requests.map(r=>[r.url,r.init.method]),[[old,"HEAD"],[page,"GET"],[next,"HEAD"]]);
 for(const r of f.requests){assert.equal(r.init.cache,"no-store");assert.equal(r.init.credentials,"same-origin");assert.equal(r.init.redirect,"error");assert.equal(r.init.mode,"same-origin");}
 const marker=JSON.parse(f.store.getItem(STALE_CHUNK_ATTEMPT_KEY)!);assert.equal(marker.failedBuild,"a".repeat(40));assert.equal(marker.failedEntry,new URL(entry).pathname);assert.equal(marker.nextEntry,new URL(next).pathname);
 assert.equal(f.store.getItem("advisor.campaign.v1"),"saved campaign sentinel");assert.equal(f.store.getItem("advisor.selection.v1"),"saved selection sentinel");
 assert.deepEqual(await recoverStaleChunk(f.input),{action:"report",reason:"retry-used"});assert.equal(f.requests.length,3,"no repeated probe or reload");
 assert.deepEqual(await recoverStaleChunk({...f.input,build:"b".repeat(40)}),{action:"report",reason:"retry-used"},"one auto attempt per tab even across rapidly changing builds");
});

test("same release, non-404, or unavailable next entry cannot trigger recovery", async()=>{
 const same=fixture({},html(entry));assert.deepEqual(await recoverStaleChunk(same.input),{action:"report",reason:"unconfirmed"});assert.equal(same.requests.length,2);assert.equal(same.store.getItem(STALE_CHUNK_ATTEMPT_KEY),null);
 const transient=fixture({},html(),503);assert.deepEqual(await recoverStaleChunk(transient.input),{action:"report",reason:"unconfirmed"});assert.equal(transient.requests.length,1);
 const incomplete=fixture({},html(),404,404);assert.deepEqual(await recoverStaleChunk(incomplete.input),{action:"report",reason:"unconfirmed"});assert.equal(incomplete.store.getItem(STALE_CHUNK_ATTEMPT_KEY),null);
 const wrongRunning=fixture({runningEntry:next});assert.deepEqual(await recoverStaleChunk(wrongRunning.input),{action:"report",reason:"unconfirmed"});assert.equal(wrongRunning.requests.length,0);
});

test("offline, denied storage and unreachable network report without changing saved state",async()=>{
 const offline=fixture({online:false});assert.deepEqual(await recoverStaleChunk(offline.input),{action:"report",reason:"offline"});assert.equal(offline.requests.length,0);
 const denied=fixture({store:undefined});assert.deepEqual(await recoverStaleChunk(denied.input),{action:"report",reason:"storage"});assert.equal(denied.requests.length,0);
 const readonly=fixture({store:{getItem:()=>null,setItem:()=>{}}});assert.deepEqual(await recoverStaleChunk(readonly.input),{action:"report",reason:"storage"});
 const network=fixture({request:async()=>{throw new TypeError("Failed to fetch");}});assert.deepEqual(await recoverStaleChunk(network.input),{action:"report",reason:"network"});assert.equal(network.store.getItem(STALE_CHUNK_ATTEMPT_KEY),null);
 let calls=0;const timeout=fixture({timeoutMs:5,request:async()=>{calls++;await new Promise(resolve=>setTimeout(resolve,30));return new Response(null,{status:404});}});assert.deepEqual(await recoverStaleChunk(timeout.input),{action:"report",reason:"network"});await new Promise(resolve=>setTimeout(resolve,40));assert.equal(calls,1,"no further fetch after timeout");
});

test("healthy readiness, visibility resume and generic failures make no stale-recovery requests",async()=>{
 const f=fixture({isReady:()=>true});assert.deepEqual(await recoverStaleChunk(f.input),{action:"ignore"});assert.equal(f.requests.length,0);
 for(const error of [new Error("GPU device lost"),new Error("Failed to fetch"),new Error("seed generation failed"),new Event("visibilitychange")]){
  assert(!isDynamicImportFailure(error));const g=fixture({raw:error});assert.deepEqual(await recoverStaleChunk(g.input),{action:"ignore"});assert.equal(g.requests.length,0);
 }
 const safari=fixture({raw:new TypeError("Importing a module script failed")});assert.deepEqual(await recoverStaleChunk(safari.input),{action:"report",reason:"unconfirmed"});assert.equal(safari.requests.length,0);
 const src=readFileSync(new URL("../src/bootstrap.ts",import.meta.url),"utf8");assert(!/addEventListener\(["'](?:visibilitychange|pageshow|focus)["']/.test(src));assert.match(src,/if \(recovering \|\| worldIsReady\(\)\) return;/);assert.match(src,/runningEntry: import\.meta\.url/);assert.match(src,/button\.id = "retry-game-startup"/);
 const start=src.slice(src.indexOf("async function start()"));assert(!start.includes("recoverStaleChunk("),"normal start has no recovery network work");
});

test("only canonical game entry and same-origin hashed failing resource are accepted",async()=>{
 const canonical=canonicalGamePage(page)!;assert.equal(canonicalGameEntry(html("./assets/game-NewHash2.js"),canonical)?.href,next);assert.equal(canonicalGamePage(page+"?a=b#c")?.href,page);assert.equal(canonicalGamePage(page+"index.html")?.href,page);
 for(const url of ["https://evil.invalid/assets/main-AMOcUshE.js",page+"assets/main-AMOcUshE.js?bad=1",page+"src/main.ts",page+"assets/../main-AMOcUshE.js"]){const g=fixture({raw:new TypeError("Failed to fetch dynamically imported module: "+url)});assert(!missingChunk(g.input.raw,canonical));assert.deepEqual(await recoverStaleChunk(g.input),{action:"report",reason:"unconfirmed"});assert.equal(g.requests.length,0);}
 const external=fixture({},html("https://evil.invalid/assets/game-NewHash2.js"));assert.deepEqual(await recoverStaleChunk(external.input),{action:"report",reason:"unconfirmed"});assert.equal(external.requests.length,2);
 assert.equal(canonicalGameEntry(html(next)+html(entry),canonical),undefined);
});


test("only genuine readiness clears the specific marker and allows an independent later release",async()=>{
 const f=fixture();assert.equal((await recoverStaleChunk(f.input)).action,"reload");const marker=f.store.getItem(STALE_CHUNK_ATTEMPT_KEY);
 finishStaleChunkRecovery(false,f.store);assert.equal(f.store.getItem(STALE_CHUNK_ATTEMPT_KEY),marker);
 assert.deepEqual(await recoverStaleChunk({...f.input,build:"b".repeat(40)}),{action:"report",reason:"retry-used"});
 finishStaleChunkRecovery(true,f.store);assert.equal(f.store.getItem(STALE_CHUNK_ATTEMPT_KEY),null);assert.equal(f.store.getItem("advisor.campaign.v1"),"saved campaign sentinel");assert.equal(f.store.getItem("advisor.selection.v1"),"saved selection sentinel");
 assert.equal((await recoverStaleChunk({...f.input,build:"b".repeat(40)})).action,"reload");assert.equal(f.requests.length,6);
 const src=readFileSync(new URL("../src/main.ts",import.meta.url),"utf8");assert.match(src,/if \(!staleRecoveryReadyConfirmed && genuineInitialReady\) \{[\s\S]*?finishStaleChunkRecovery\(true, window.sessionStorage\)/);
 const fallback=src.slice(src.indexOf("} else if (!initialWorldComplete && readinessHeldSince !== null"),src.indexOf("const detailLabel = terrainDetailLabel"));assert(!fallback.includes("finishStaleChunkRecovery"));
});
