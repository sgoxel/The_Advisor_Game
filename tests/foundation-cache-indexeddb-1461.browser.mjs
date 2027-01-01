/** #1461: real Chromium IndexedDB ledger/rollback and binary record contract.
 * Run node tests/foundation-cache-indexeddb-1461.browser.mjs; optional
 * CHROMIUM_EXECUTABLE points to an installed compatible Chromium executable.
 * This is a functional storage test, not a hardware performance benchmark.
 */
import {chromium} from 'playwright';
import {createServer} from 'vite';
const server=await createServer({server:{host:'127.0.0.1',port:0},configFile:false});
await server.listen();
const origin='http://127.0.0.1:'+server.httpServer.address().port;
let browser;
try{
browser=await chromium.launch({...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
const page=await browser.newPage();const errs=[];page.on('pageerror',e=>errs.push(e.message));
await page.route(origin+'/idb-probe.html',r=>r.fulfill({status:200,contentType:'text/html',body:'<!doctype html><title>IndexedDB test</title>'}));
await page.goto(origin+'/idb-probe.html');
const result=await page.evaluate(async()=>{
const {FoundationCache,createIndexedDbBackend,foundationStorageKey,foundationDigest,foundationBytes}=await import('/src/foundation-cache.ts');
const {readNaturalSurfaceFoundation}=await import('/src/natural-surface-foundation.ts');
const checks=[];const check=(v,n)=>{if(!v)throw Error(n);checks.push(n);};
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const open=(name,version)=>new Promise((resolve,reject)=>{const r=indexedDB.open(name,version);r.onupgradeneeded=()=>r.result.createObjectStore('foundations');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
const transaction=(db,stores,fn)=>new Promise((resolve,reject)=>{const t=db.transaction(stores,'readwrite');fn(t);t.oncomplete=()=>resolve();t.onabort=()=>reject(t.error)});
const key=(family)=>({seed:'ADVISOR-0126-ALDERWICK',family,version:'v1'});
const legacy={hello:'world'},lk=key('legacy'),storage=foundationStorageKey(lk);
const old={key:storage,...lk,digest:foundationDigest(legacy),bytes:foundationBytes(legacy),savedAt:1,payload:legacy};
const name='real-ledger-v2-'+Date.now(); let db=await open(name,1);
await transaction(db,'foundations',t=>t.objectStore('foundations').put(old,storage));db.close();
const be=createIndexedDbBackend(name),be2=createIndexedDbBackend(name);
const ca=new FoundationCache(be,{maxBytes:100,now:()=>20}),cb=new FoundationCache(be2,{maxBytes:100,now:()=>30});
check(eq(await ca.load(lk),legacy),'v1 payload preserved');
check(eq(await be.read(storage),old),'v1 record exact');
check(eq(await ca.stats(),{durable:true,entries:1,bytes:old.bytes}),'v1 migration ledger');
const a=key('A'),b=key('B'),c=key('C'),x='a'.repeat(35),y='b'.repeat(35);
check((await Promise.all([ca.save(a,x),cb.save(b,y)])).every(Boolean),'two writers success');
let stat=await ca.stats();check(stat.bytes<=100&&stat.entries===3,'distinct concurrent bound and no lost entries');
check((await Promise.all([ca.save(a,'x'.repeat(40)),cb.save(a,'z'.repeat(41))])).every(Boolean),'same key concurrent success');
stat=await ca.stats();let records=await Promise.all((await be.list()).map(k=>be.read(k)));
check(stat.bytes===records.reduce((s,r)=>s+r.bytes,0)&&stat.entries===records.length,'same key ledger exact');
check(await cb.save(c,'q'.repeat(55)),'overflow commits');stat=await ca.stats();
check(stat.bytes<=100&&!(await ca.load(lk)),'oldest record evicted');
const before=await be.list(),beforeStat=await ca.stats();
check(!await ca.save(key('oversize'),'o'.repeat(200)),'oversize rejected');
check(eq(before,await be.list())&&eq(beforeStat,await ca.stats()),'oversize no deletion');
const bad={...old,key:'bad',bytes:90,payload:{uncloneable:()=>1}};
check(!await be.putBounded('bad',bad,100),'actual clone abort');
check(eq(before,await be.list())&&eq(beforeStat,await ca.stats()),'clone abort rollback all evictions');
db=await open(name,2);await transaction(db,'foundations-quota-v2',t=>t.objectStore('foundations-quota-v2').put({bytes:0,entries:0,check:'bad'},'\u0000summary'));db.close();
check(await ca.save(key('repair'),'safe'),'corrupt summary repaired');
stat=await ca.stats();records=await Promise.all((await be.list()).map(k=>be.read(k)));
check(stat.bytes===records.reduce((s,r)=>s+r.bytes,0)&&stat.entries===records.length,'repair ledger exact');
const repair=key('repair'),rk=foundationStorageKey(repair);
db=await open(name,2);await transaction(db,'foundations-quota-v2',t=>t.objectStore('foundations-quota-v2').put({key:rk,bytes:0,savedAt:0,check:'bad'},'\u0001'+rk));db.close();
check(await ca.save(repair,'updated'),'specific corrupt row repaired');
check(await ca.load(repair)==='updated','repaired row readable');
await ca.remove(repair);check(!(await ca.load(repair)),'remove commits');
const rawBe=createIndexedDbBackend(name+'-raw'),rawCa=new FoundationCache(rawBe),tile={key:'native/tile',minX:1.125,minZ:-3.75,size:1024};
let calls=0;const gen=()=>{calls++;return {geometry:{positions:new Float32Array([-0,0,0,1,2.25,0,0,3,1]),normals:new Float32Array([0,1,0,0,1,0,0,1,0]),colors:new Uint8Array(12).fill(25),indices:new Uint32Array([0,1,2]),uvs:new Float32Array([0,0,1,0,0,1])},replaced:true,leaves:2,samples:4,surfaceVertices:3,cpuScratchBytesEstimated:88}};
for(const seed of ['ADVISOR-0126-ALDERWICK','ADVISOR-0126-KERRAN']){let expected;
for(let i=0;i<4;i++){const r=await readNaturalSurfaceFoundation(new FoundationCache(createIndexedDbBackend(name+'-raw')),seed,tile,undefined,gen),arr=Object.values(r.receipt.geometry),bytes=arr.map(a=>Array.from(new Uint8Array(a.buffer)));
check(r.source===(i?'persisted':'generated'),seed+' pass '+(i+1)+' source');if(!i)expected=bytes;else check(eq(bytes,expected),seed+' pass '+(i+1)+' raw bytes');structuredClone(r.receipt,{transfer:arr.map(a=>a.buffer)});check(arr.every(a=>!a.byteLength),seed+' transferable '+(i+1));}}
check(calls===2,'2 raw generations across 8 requests');
const blockedName=name+'-blocked';const blocker=await open(blockedName,1);const blocked=createIndexedDbBackend(blockedName);
check(await blocked.read('missing')===undefined,'blocked upgrade safe miss');blocker.close();
return {checks,stats:await rawCa.stats(),userAgent:navigator.userAgent};
});
console.log(JSON.stringify({result,errs},null,2));
if(errs.length)process.exitCode=1;
}finally{await browser?.close();await server.close();}
