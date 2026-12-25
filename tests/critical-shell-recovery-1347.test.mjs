import assert from "node:assert/strict";
import test from "node:test";
import {readFile} from "node:fs/promises";
import vm from "node:vm";
const html=await readFile(new URL("../index.html",import.meta.url),"utf8");
const source=/<script id="advisor-critical-guard">([\s\S]*?)<\/script>/.exec(html)?.[1];assert(source);
const marker="advisor.staleChunkRecovery.v1",base="https://example.test/The_Advisor_Game/";
const listing=(entry,css)=>`<!doctype html><script type="module" crossorigin src="./assets/${entry}"></script><link rel="stylesheet" href="./assets/${css}">`;
const newEntry="game-NEW12345.js",newCss="game-NEW12345.css",mainJs="main-NATIVE123.js",mainCss="main-NATIVE123.css";
const oldEntry="game-OLD12345.js",oldCss="game-OLD12345.css";
function boot({entry=oldEntry,remoteEntry=newEntry,remoteCss=newCss,initialReady=false,offline=false,attempt,denyMain=false}={}){
 const dataset={advisorShell:"pending"};if(initialReady)Object.assign(dataset,{advisorBootstrap:"started",advisorMain:"started",advisorWorldReady:"true"});
 const values={"--advisor-entry-css":initialReady?"1":"","--advisor-main-css":initialReady?"1":""};
 const handlers=new Map(),docHandlers=new Map(),buttons=new Map(),recovery={hidden:true},message={textContent:""},retry={addEventListener:(n,fn)=>buttons.set(n,fn)};
 const add=(map,n,f)=>{let a=map.get(n);if(!a)map.set(n,a=[]);a.push(f);};const emit=(map,n,e={})=>{for(const f of map.get(n)??[])f(e);};
 const document={documentElement:{dataset},readyState:initialReady?"complete":"loading",hidden:false,wasDiscarded:false,
  querySelectorAll:()=>[{src:base+"assets/"+entry}],getElementById:id=>({"advisor-critical-recovery":recovery,"advisor-critical-message":message,"advisor-critical-retry":retry})[id],addEventListener:(n,f)=>add(docHandlers,n,f)};
 const storage=new Map([["saved-unrelated","retained"]]);if(attempt)storage.set(marker,attempt);const store={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
 const requests=[],navigations=[],location={href:base,reload:()=>navigations.push(base),replace:u=>navigations.push(u)};
 const fetch=async(url,o)=>{requests.push([o.method,url]);assert.equal(o.cache,"no-store");assert.equal(o.credentials,"same-origin");assert.equal(o.mode,"same-origin");assert.equal(o.redirect,"error");assert(url.startsWith(base));
   const response=(body,status,type)=>new Response(body,{status,headers:{"content-type":type}});
   if(url===base)return response(listing(remoteEntry,remoteCss),200,"text/html");
   const f=url.slice((base+"assets/").length);
   if(f===remoteEntry)return response(o.method==="GET"?`const x=["./${mainJs}","./${mainCss}"];`:null,200,"text/javascript");
   if(f===remoteCss)return response(null,200,"text/css");
   if(f===mainJs)return response(null,200,"application/javascript");
   if(f===mainCss)return response(null,denyMain?404:200,"text/css");
   if(f===oldEntry||f===oldCss||f==="main-OLD12345.css")return response(null,404,"text/plain");
   throw Error("unexpected core probe "+url);
 };
 vm.runInNewContext(source,{window:{addEventListener:(n,f)=>add(handlers,n,f)},document,location,navigator:{onLine:!offline},sessionStorage:store,
  getComputedStyle:()=>({getPropertyValue:n=>values[n]??""}),fetch,URL,AbortController,setTimeout:(f,ms)=>setTimeout(f,ms===150?0:ms),clearTimeout,console,Error});
 return {dataset,values,document,store,storage,requests,navigations,recovery,message,buttons,fire:(n,e)=>emit(handlers,n,e),doc:(n,e)=>emit(docHandlers,n,e)};
}
const flush=async()=>{for(let i=0;i<5;i++)await new Promise(r=>setTimeout(r,1));};
test("critical fallback is inline and healthy real CSS/entry startup and return make zero probes",async()=>{
 const h=boot();h.doc("DOMContentLoaded");assert.equal(h.dataset.advisorShell,"pending");assert.equal(h.requests.length,0);
 h.values["--advisor-entry-css"]="1";h.dataset.advisorBootstrap="started";h.fire("advisor:bootstrap-started");assert.equal(h.dataset.advisorShell,"ready");
 h.values["--advisor-main-css"]="1";h.dataset.advisorMain="started";h.fire("advisor:main-started");h.dataset.advisorWorldReady="true";h.document.readyState="complete";h.fire("advisor:world-ready");h.fire("load");h.document.hidden=true;h.doc("visibilitychange");h.document.hidden=false;h.doc("visibilitychange");h.fire("pageshow",{persisted:true});await flush();
 assert.equal(h.requests.length,0);assert.deepEqual(h.navigations,[]);assert(h.recovery.hidden);assert.equal(h.store.getItem("saved-unrelated"),"retained");
 assert.match(html,/html\[data-advisor-shell="blocked"\]/);assert.match(html,/id="advisor-critical-recovery"[^>]*hidden/);
});
test("old entry and static CSS failure race confirms actual current core assets, one durable retry",async()=>{
 const h=boot();h.fire("error",{target:{tagName:"LINK",rel:"stylesheet",href:base+"assets/"+oldCss}});h.fire("error",{target:{tagName:"SCRIPT",src:base+"assets/"+oldEntry}});h.document.readyState="complete";h.doc("DOMContentLoaded");h.fire("load");await flush();
 assert.deepEqual(h.navigations,[base]);assert.equal(h.requests.filter(([m,u])=>m==="GET"&&u===base).length,1);assert.equal(JSON.parse(h.store.getItem(marker)).reason,"critical-shell");assert.equal(h.store.getItem("saved-unrelated"),"retained");
 const second=boot({entry:newEntry,attempt:h.store.getItem(marker)});second.document.readyState="complete";second.doc("DOMContentLoaded");second.fire("load");await flush();assert.deepEqual(second.navigations,[]);assert.equal(second.requests.length,0);assert.equal(second.dataset.advisorShell,"blocked");assert.match(second.message.textContent,/automatic retry/);assert.equal(typeof second.buttons.get("click"),"function");
});
test("dynamic main stylesheet preload error is handled by the independent guard before world readiness",async()=>{
 const h=boot();h.values["--advisor-entry-css"]="1";h.dataset.advisorBootstrap="started";h.fire("advisor:bootstrap-started");h.document.readyState="complete";h.doc("DOMContentLoaded");h.fire("advisor:critical-css-error",{detail:"Unable to preload CSS for "+base+"assets/main-OLD12345.css"});await flush();
 assert.deepEqual(h.navigations,[base]);assert.deepEqual(h.requests[0],["HEAD",base+"assets/main-OLD12345.css"]);assert.equal(h.store.getItem("saved-unrelated"),"retained");
});
test("restored genuinely ready document with missing main CSS can repair same release; healthy active play never reloads",async()=>{
 const h=boot({entry:newEntry,remoteEntry:newEntry,initialReady:true});h.fire("load");assert.equal(h.requests.length,0);h.document.hidden=true;h.doc("visibilitychange");h.values["--advisor-main-css"]="";h.document.hidden=false;h.doc("visibilitychange");await flush();
 assert.deepEqual(h.navigations,[base]);assert.equal(JSON.parse(h.store.getItem(marker)).failedEntry,JSON.parse(h.store.getItem(marker)).nextEntry);assert.equal(h.store.getItem("saved-unrelated"),"retained");assert.equal(h.dataset.advisorShell,"blocked");
});
test("offline or unconfirmed replacement CSS keeps honest critical retry overlay, no reload or save changes",async()=>{
 const offline=boot({offline:true});offline.document.readyState="complete";offline.doc("DOMContentLoaded");offline.fire("load");await flush();assert.match(offline.message.textContent,/offline/);assert.equal(offline.requests.length,0);assert.deepEqual(offline.navigations,[]);assert.equal(offline.store.getItem(marker),null);
 const bad=boot({denyMain:true});bad.document.readyState="complete";bad.doc("DOMContentLoaded");bad.fire("load");await flush();assert.equal(bad.dataset.advisorShell,"blocked");assert.match(bad.message.textContent,/could not be confirmed/i);assert.deepEqual(bad.navigations,[]);assert.equal(bad.store.getItem(marker),null);const count=bad.requests.length;bad.fire("pageshow",{persisted:true});await flush();assert.equal(bad.requests.length,count);assert.equal(bad.store.getItem("saved-unrelated"),"retained");bad.buttons.get("click")();assert.deepEqual(bad.navigations,[base]);
});
