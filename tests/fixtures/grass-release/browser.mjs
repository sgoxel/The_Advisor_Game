import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import {chromium} from "playwright";
import {createCampaign} from "../../../src/campaign.ts";
import {lonLatToSource,sourceToLonLat} from "../../../src/planet.ts";
const [base,out,backend="webgl2",expected=""]=process.argv.slice(2);
assert(base&&out&&["webgl2","webgpu"].includes(backend));
await mkdir(out,{recursive:true});
const gpuFlags=["--enable-unsafe-webgpu","--ignore-gpu-blocklist","--enable-gpu","--enable-features=Vulkan","--use-vulkan=swiftshader","--use-webgpu-adapter=swiftshader","--enable-dawn-features=allow_unsafe_apis","--disable-dawn-features=use_dxc","--enable-webgpu-developer-features","--disable-vulkan-surface"];
const b=await chromium.launch({executablePath:process.env.ADVISOR_CHROMIUM_PATH,
 args:["--no-sandbox","--use-angle=swiftshader","--enable-unsafe-swiftshader",...(backend==="webgpu"?gpuFlags:[])]});
try{
 const page=await b.newPage({viewport:{width:1200,height:900},deviceScaleFactor:1});
 const errors=[],bundleChecks=[];
 page.on("pageerror",e=>errors.push(e.message));
 page.on("response",r=>{
  if(/\/assets\/game-[\w-]+\.js(?:\?|$)/.test(r.url())&&r.ok())bundleChecks.push(r.text().then(js=>({url:r.url(),matches:!expected||js.includes(expected)})));
 });
 await page.route("https://fonts.googleapis.com/**",r=>r.fulfill({body:"",contentType:"text/css"}));
 await page.addInitScript(c=>{
  localStorage.setItem("advisor.campaign.v1",JSON.stringify(c));
  Date.now=()=>c.createdAtMs+Math.ceil(218623*1000/24);
  Object.defineProperty(navigator,"hardwareConcurrency",{get:()=>4,configurable:true});
 },createCampaign(1791362909000,"ADVISOR-0126-KERRAN"));
 const url=new URL(base);url.searchParams.set("renderer",backend);
 if(expected)url.searchParams.set("release-proof",expected.slice(0,7));
 await page.goto(url.href,{waitUntil:"domcontentloaded"});
 const until=(fn,arg)=>page.waitForFunction(fn,arg,{timeout:260000,polling:250});
 await until(()=>window.advisorWorld?.state.ready&&document.getElementById("loading")?.classList.contains("done"));
 assert.equal(await page.evaluate(()=>advisorWorld.renderer.backend),backend);
 assert.equal(await page.evaluate(()=>advisorWorld.seed),"ADVISOR-0126-KERRAN");
 if(expected)assert((await Promise.all(bundleChecks)).some(r=>r.matches),"requested deployed source was actually loaded");
 const focus={lon:-42.31341*Math.PI/180,lat:-20.67652*Math.PI/180};
 await page.evaluate(({lon,lat})=>{advisorWorld.setEvidenceRenderScale(1);advisorWorld.setEvidenceTick(12);advisorWorld.navigation.setFocus(lon,lat);},focus);
 await page.selectOption("#map-scale","0.2");
 const ready=()=>{const p=advisorWorld.groundBillboards();return p?.draws===1&&p.tiles===p.expected&&p.count>14_000&&!p.pending&&!p.failed;};
 await until(ready);
 const before=await page.evaluate(()=>advisorWorld.groundBillboards());
 assert.equal(before.grassWidthMultiplier,2);assert.equal(before.grassTiltDegrees,9);
 assert.equal(before.cardCap,15000);assert(before.grassCount>14_000);
 assert.equal(before.stagingBytes,before.count*188);
 assert.ok(before.wideGrassCount>=before.grassCount*.98);
 await page.screenshot({path:out+"/meadow.png",timeout:90000});
 const point=lonLatToSource(focus.lon,focus.lat);
 const positions=Array.from({length:12},(_,i)=>sourceToLonLat(point.x+(i+1)*.32,point.z));
 const path=await page.evaluate(async points=>{
  const samples=[];
  for(const {lon,lat} of points){
   const start=performance.now();
   advisorWorld.navigation.setFocus(lon,lat);
   await new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)));
   samples.push({elapsedMs:performance.now()-start,plants:advisorWorld.groundBillboards(),ledger:advisorWorld.state.performance.combinedResourceBytesEstimated});
  }
  return samples;
 },positions);
 const maximum=Math.max(before.count,...path.map(p=>p.plants?.count??0));
 assert(maximum<=15000);
 assert(path.every(p=>(p.plants?.draws??0)<=1));
 await page.evaluate(({lon,lat})=>advisorWorld.navigation.setFocus(lon,lat),focus);
 await until(ready);
 const after=await page.evaluate(()=>advisorWorld.groundBillboards());
 assert.equal(after.count,before.count);
 assert.deepEqual(errors,[]);
 const evidence={backend,expected,bundleChecks:await Promise.all(bundleChecks),before,after,path,maximum,errors};
 await writeFile(out+"/evidence.json",JSON.stringify(evidence,null,2)+"\n");
 console.log(JSON.stringify({backend,maximum,before,after,errors}));
}finally{await b.close();}
