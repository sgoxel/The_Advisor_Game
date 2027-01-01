/** Functional compiled-worker native proof: npm run build, then run this script
 * for each SEED. Optional CHROMIUM_EXECUTABLE and NATIVE_1461_OUTPUT.
 * Not a performance or full-game visual benchmark. */
import {chromium} from 'playwright';
import {preview} from 'vite';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const seed=process.argv[2];
if(!['ADVISOR-0126-ALDERWICK','ADVISOR-0126-KERRAN'].includes(seed))throw Error('Expected one of the two actual test SEEDs');
const outputRoot=process.env.NATIVE_1461_OUTPUT??'test-results';fs.mkdirSync(outputRoot,{recursive:true});
const out=fs.mkdtempSync(join(outputRoot,'native-1461-'+seed+'-'));
const fixturePath=join(out,'fixture.json');
execFileSync(process.execPath,['--experimental-strip-types','tests/natural-surface-cache-native-1461.fixture.mjs',seed,fixturePath],{stdio:'inherit',timeout:300000});
const fixture=JSON.parse(fs.readFileSync(fixturePath));
const server=await preview({preview:{host:'127.0.0.1',port:8492,strictPort:true}});
const workers=fs.readdirSync('dist/assets').filter(x=>/^tile-worker-.*\.js$/.test(x));assert.equal(workers.length,1);const workerUrl='/assets/'+workers[0];
const origin='http://127.0.0.1:8492', results=[];
try{
for(let i=0;i<4;i++){
 console.log('pass start',seed,i+1);
 const context=await chromium.launchPersistentContext(out+'/profile',{...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),headless:true,args:['--no-sandbox','--disable-dev-shm-usage'],viewport:{width:800,height:600}});
 try{
 const page=context.pages()[0],errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')console.log('browser error',m.text().slice(0,250));});
 await page.route(origin+'/native-probe.html',r=>r.fulfill({status:200,contentType:'text/html',body:'<!doctype html><title>Native terrain cache probe</title>'}));
 await page.goto(origin+'/native-probe.html');
 const result=await page.evaluate(async({seed,tile,workerUrl})=>{
  const worker=new Worker(workerUrl,{type:'module',name:'advisor-seed:'+seed});
  const packet=await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('native worker timeout')),300000);
   worker.onerror=e=>{clearTimeout(timer);reject(Error(e.message||'worker error'));};
   worker.onmessage=e=>{
    const m=e.data;
    if(m.kind==='worker-seed'){
     if(m.seed!==seed){clearTimeout(timer);reject(Error('worker SEED mismatch'));return;}
     worker.postMessage({kind:'detail',tile});
    }else if(m.tile&&m.jobKey===tile.key){
     clearTimeout(timer);if(m.error)reject(Error(m.error));else resolve(m);
    }
   };
  }).finally(()=>worker.terminate());
  const hashes={};
  for(const [name,g] of Object.entries(packet.data)){
   if(!g?.positions||!g?.indices)continue;
   const channels={};
   for(const [k,v] of Object.entries(g)){
    if(!ArrayBuffer.isView(v))continue;
    const h=await crypto.subtle.digest('SHA-256',new Uint8Array(v.buffer,v.byteOffset,v.byteLength));
    channels[k]={bytes:v.byteLength,sha256:Array.from(new Uint8Array(h),n=>n.toString(16).padStart(2,'0')).join('')};
   }
   hashes[name]=channels;
  }
  return {tile:packet.tile,natural:packet.natural,hashes,precision:packet.precision,kind:packet.kind};
 },{seed,tile:fixture.tile,workerUrl});
 assert.equal(result.natural.replaced,true);assert.equal(result.natural.foundationSource,i?'persisted':'generated');
 if(i){assert.deepEqual(result.hashes,results[0].hashes);assert.deepEqual(result.precision,results[0].precision);assert.equal(result.natural.surfaceVertices,results[0].natural.surfaceVertices);assert.equal(result.natural.leaves,results[0].natural.leaves);assert.equal(result.natural.samples,results[0].natural.samples);assert.equal(result.natural.cpuScratchBytesEstimated,0);}
 assert.deepEqual(errors,[]);
 const record=await page.evaluate(async(seed)=>{
  const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('advisor-world-foundations',2);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  try{return await new Promise((resolve,reject)=>{const tx=db.transaction('foundations','readonly'),r=tx.objectStore('foundations').getAll();r.onsuccess=()=>resolve(r.result.filter(x=>x.seed===seed&&x.family.startsWith('natural-surface/')).map(x=>({key:x.key,digest:x.digest,bytes:x.bytes})));r.onerror=()=>reject(r.error);});}finally{db.close();}
 },seed);
 assert.equal(record.length,1);if(i)assert.deepEqual(record,results[0].record);
 results.push({...result,record,errors});fs.writeFileSync(out+'/receipt.json',JSON.stringify({seed,fixture,results},null,2));
 console.log('pass done',seed,i+1,result.natural.foundationSource,record[0].digest, Object.keys(result.hashes));
 }finally{await context.close();}
}
console.log('PASS',seed,results.length,'receipt:',join(out,'receipt.json'));
}finally{await new Promise(resolve=>server.httpServer.close(resolve));}
