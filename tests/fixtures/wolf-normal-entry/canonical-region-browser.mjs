import assert from "node:assert/strict";
import {readFile,writeFile} from "node:fs/promises";
import {chromium as pw} from "playwright";
const ev=n=>new URL("../../../evidence/"+n,import.meta.url);
const campaign=JSON.parse(await readFile(new URL("./production-campaign.json",import.meta.url),"utf8"));
const proof=JSON.parse(await readFile(ev("region-native.json"),"utf8"));
const first=proof.playback[0].tick,later=proof.playback[3].tick;
const radians=2*Math.PI/262144,toSphere=({x,z})=>({lon:x*radians,lat:-z*radians});
const p=toSphere({x:proof.chosen.centre.x+.82,z:proof.chosen.centre.z});
const old=toSphere({x:-48892,z:11612});
const modulePath=process.env.ADVISOR_CHROMIUM_MODULE;
const chromium=modulePath?(await import(modulePath)).default:null;
const browser=await pw.launch({executablePath:process.env.ADVISOR_CHROMIUM_PATH??(chromium?await chromium.executablePath():undefined),
  args:[...(chromium?.args??[]),"--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
try{
 const page=await browser.newPage({viewport:{width:900,height:570}});
 await page.route("https://fonts.googleapis.com/**",r=>r.fulfill({contentType:"text/css",body:""}));
 const errors=[];
 page.on("pageerror",e=>{errors.push(e.message);console.error(e.message)});
 await page.addInitScript(({campaign,tick})=>{
   localStorage.setItem("advisor.campaign.v1",JSON.stringify(campaign));
   Object.defineProperty(navigator,"hardwareConcurrency",{get:()=>4,configurable:true});
   Date.now=()=>campaign.createdAtMs+Math.ceil(tick*1000/24);
 },{campaign:campaign.campaign,tick:first});
 await page.goto((process.argv[2]??"http://127.0.0.1:4407")+"/?renderer=webgl2",{waitUntil:"domcontentloaded",timeout:90000});
 await page.waitForFunction(()=>window.advisorWorld?.state?.ready&&window.advisorWorld.wolfScene(),null,{timeout:170000,polling:600});
 const read=()=>page.evaluate(()=>({wolf:advisorWorld.wolfScene(),renderer:advisorWorld.renderer.backend,
   seed:advisorWorld.seed,tick:advisorWorld.state.simulation.tick,focus:advisorWorld.state.navigation.focus,
   terrain:advisorWorld.state.coverage.complete}));
 assert.deepEqual(await page.evaluate(()=>[advisorWorld.renderer.backend,advisorWorld.seed]),["webgl2",campaign.seed]);
 const move=(p,m)=>page.evaluate(({p,m,s})=>{advisorWorld.navigation.setFocus(p.lon,p.lat);advisorWorld.setHalfHeight(m/s)},
   {p,m,s:campaign.scale});
 const pin=t=>page.evaluate(h=>advisorWorld.setEvidenceTick(h),((campaign.clockOffset+t)%86400)/3600);
 assert.equal((await read()).wolf.mode,"production");
 console.log(JSON.stringify(await read()));
 await page.evaluate(()=>advisorWorld.setEvidenceRenderScale(.62));
 await move(campaign.alderwick.position,135);
 try{await page.waitForFunction(()=>advisorWorld.wolfScene().controller.registered===1,null,{timeout:160000,polling:500})}
 catch(error){console.log(JSON.stringify(await read()));throw error}
 const prepared=await read();
 console.log(JSON.stringify(prepared));
 assert.deepEqual(prepared.wolf.owner.cell,proof.chosen.cell);
 assert.equal(prepared.wolf.owner.landmark,proof.chosen.id);
 assert.equal(prepared.wolf.owner.region,proof.region.id);
 assert.equal(prepared.wolf.authority.state,"registered");
 assert.equal(prepared.wolf.authority.dispatched,2);
 assert.equal(prepared.wolf.transport.dispatched,12);
 assert.equal(prepared.wolf.draws,0);
 assert.ok(prepared.wolf.authority.nominateWorkerMs>0&&prepared.wolf.authority.certifyWorkerMs>0);
 assert.ok(prepared.wolf.authority.maxReducerMs<100&&prepared.wolf.transport.maxNativeReducerMs<100);
 const settle=async(q,m,t,count)=>{
   await move(q,m);
   await page.waitForFunction(({q,t,count})=>{
     const a=advisorWorld,s=a.state,w=a.wolfScene(),g=s.navigation.focus;
     return s.ready&&s.coverage.complete&&!s.surface.lodBlending&&
       Math.hypot(q.lon-g.lon,q.lat-g.lat)<1e-8&&s.simulation.tick===t&&w.draws===count;
   },{q,t,count},{timeout:120000,polling:550});
   const got=await read();console.log(JSON.stringify({tick:got.tick,draws:got.wolf.draws,fg:got.wolf.foregroundReused}));return got;
 };
 await pin(first);
 const near=await settle(p,15,first,3);
 assert.equal(near.wolf.animals[0].action,"rest");
 await page.screenshot({path:ev("01-production-owner-rest.png").pathname,timeout:60000});
 const noOwner=await settle(old,15,first,0);
 await settle(campaign.alderwick.position,135,first,0);
 await pin(later);await settle(campaign.alderwick.position,135,later,0);
 const returned=await settle(p,15,later,3);
 assert.equal(returned.wolf.animals[0].action,"return");
 await page.screenshot({path:ev("02-production-owner-patrol-return.png").pathname,timeout:60000});
 assert.deepEqual(returned.wolf.animals.map(a=>a.code),near.wolf.animals.map(a=>a.code));
 await settle(campaign.alderwick.position,135,later,0);
 const same=await settle(p,15,later,3);
 assert.deepEqual(same.wolf.animals,returned.wolf.animals);
 assert.equal(same.wolf.transport.dispatched,prepared.wolf.transport.dispatched);
 assert.equal(same.wolf.authority.dispatched,prepared.wolf.authority.dispatched);
 assert.ok(returned.wolf.foregroundReused>0);
 assert.deepEqual(errors,[]);
 await writeFile(ev("production-region-webgl2.json"),JSON.stringify({prepared,near,noOwner,returned,same,errors},null,2)+"\n");
}finally{await browser.close()}
