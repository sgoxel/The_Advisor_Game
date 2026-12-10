import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import {chromium} from "playwright";
import {createCampaign} from "../../../src/campaign.ts";

const [base,out,backend="webgl2"]=process.argv.slice(2);
assert(base&&out&&["webgl2","webgpu"].includes(backend));
const gpuFlags=["--enable-unsafe-webgpu","--ignore-gpu-blocklist","--enable-gpu",
  "--enable-features=Vulkan","--use-vulkan=swiftshader","--use-webgpu-adapter=swiftshader",
  "--enable-dawn-features=allow_unsafe_apis","--disable-dawn-features=use_dxc",
  "--enable-webgpu-developer-features","--use-gpu-in-tests","--enable-accelerated-2d-canvas","--disable-vulkan-surface"];
const browser=await chromium.launch({executablePath:process.env.ADVISOR_CHROMIUM_PATH,
  args:["--no-sandbox","--use-angle=swiftshader","--enable-unsafe-swiftshader",...(backend==="webgpu"?gpuFlags:[])]});
try {
  const page=await browser.newPage({viewport:{width:960,height:660}});
  await page.route("https://fonts.googleapis.com/**",route=>route.fulfill({contentType:"text/css",body:""}));
  const errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.addInitScript(campaign=>{
    localStorage.setItem("advisor.campaign.v1",JSON.stringify(campaign));
    Date.now=()=>campaign.createdAtMs+Math.ceil(218623*1000/24);
    Object.defineProperty(navigator,"hardwareConcurrency",{get:()=>4,configurable:true});
    const originalNow=performance.now.bind(performance);
    window.__windFixtureSeconds=null;
    Object.defineProperty(performance,"now",{configurable:true,
      value:()=>window.__windFixtureSeconds===null?originalNow():window.__windFixtureSeconds*1000});
  },createCampaign(1791362909000,"ADVISOR-0126-KERRAN"));
  const address=new URL(base);
  address.searchParams.set("renderer",backend);
  await page.goto(address.href,{waitUntil:"domcontentloaded",timeout:90000});
  const until=(fn,arg=null,timeout=200000)=>page.waitForFunction(fn,arg,{timeout,polling:250});
  await until(()=>Boolean(window.advisorWorld?.navigation));
  assert.equal(await page.evaluate(()=>advisorWorld.seed),"ADVISOR-0126-KERRAN");
  assert.equal(await page.evaluate(()=>advisorWorld.renderer.backend),backend,"no claim is made if the requested renderer falls back");
  // Do not change terrain generation before the ordinary startup surface commits.
  await until(()=>advisorWorld.state.ready&&document.getElementById("loading")?.classList.contains("done"));
  console.log(JSON.stringify({phase:"startup-ready",backend}));
  await page.evaluate(()=>{
    const rad=Math.PI/180;
    // Previously rendered Kerran meadow; the reported 73.96864° E pin is not this witness.
    advisorWorld.navigation.setFocus(-42.31341*rad,-20.67652*rad);
    advisorWorld.setHalfHeight(25.5/(2*15.270299374405344));
    advisorWorld.setEvidenceTick(12);
    advisorWorld.setEvidenceRenderScale(1);
  });
  const ready=()=>{const w=advisorWorld,s=w.groundBillboards();return w.state.ready&&document.getElementById("loading")?.classList.contains("done")
    &&s&&s.count>0&&s.draws===1&&s.tiles===s.expected&&!s.pending&&!s.failed;};
  const observe=()=>{const w=advisorWorld, s=w.groundBillboards();return {
    ready:w.state.ready, error:w.state.error, scale:w.state.scaleLabel,
    handoff:w.state.handoff, loading:document.getElementById("loading")?.className,
    view:w.inspectionEvidence?.().map, cards:s,
  };};
  const diagnostics=setInterval(async()=>{
    try{const x=await page.evaluate(observe);console.log(JSON.stringify({phase:"settling",...x}).slice(0,2400));}
    catch(error){console.log(String(error));}
  },15000);
  try{await until(ready);}
  catch(error){console.error(JSON.stringify({state:await page.evaluate(observe),errors}));throw error;}
  finally{clearInterval(diagnostics);}
  console.log(JSON.stringify({phase:"cards-ready",backend}));
  // The worker receipt count can advance one frame before drawing the new batch.
  // The scene's batches field is cumulative; it must only stay unchanged during captures.
  await page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok))));
  const initial=await page.evaluate(()=>advisorWorld.groundBillboards());
  assert(initial.count>14000&&initial.count<=15000);
  assert.equal(initial.grassWidthMultiplier,2);
  assert.equal(initial.grassTiltDegrees,9);
  const sample=async (seconds,name)=>{
    await page.evaluate(t=>{window.__windFixtureSeconds=t;},seconds);
    await page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok))));
    await page.screenshot({path:out+"/"+name+".png",timeout:90000});
    return page.evaluate(()=>advisorWorld.groundBillboards());
  };
  await mkdir(out,{recursive:true});
  const before=await sample(599.99,"01-before");
  const after=await sample(600.01,"02-after");
  const far=await sample(601.01,"03-later");
  for (const state of [before,after,far]){
    assert.equal(state.count,initial.count);assert.equal(state.batches,initial.batches);
    assert.equal(state.draws,1);assert.deepEqual(state.right,initial.right);assert.deepEqual(state.up,initial.up);
  }
  assert.deepEqual(errors,[]);
  await writeFile(out+"/evidence.json",JSON.stringify({backend,initial,before,after,far,errors},null,2)+"\n");
  console.log(JSON.stringify({backend,count:initial.count,draws:initial.draws,batches:initial.batches,errors}));
}finally{await browser.close();}
