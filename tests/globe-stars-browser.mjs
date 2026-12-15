import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import {chromium,devices} from "playwright";
import {Quat,Vec3} from "playcanvas";
import {createCampaign} from "../src/campaign.ts";

const [url,out,backend="webgl2",device="desktop"]=process.argv.slice(2);
const mobile=device==="phone";
assert.equal(new URL(url).search,"");
await mkdir(out,{recursive:true});
const browser=await chromium.launch({
 executablePath:process.env.ADVISOR_CHROMIUM_PATH,
 args:["--no-sandbox","--use-angle=swiftshader","--enable-unsafe-swiftshader",
  ...(backend==="webgpu"?["--enable-unsafe-webgpu","--ignore-gpu-blocklist","--enable-features=Vulkan","--use-vulkan=swiftshader","--use-webgpu-adapter=swiftshader","--enable-dawn-features=allow_unsafe_apis"]:[])],
});
const context=await browser.newContext(mobile?{...devices["Pixel 7"],viewport:{width:412,height:839},
 deviceScaleFactor:1}:{viewport:{width:1920,height:1080}});
const page=await context.newPage(), errors=[], receipts={backend,device,errors};
const sample=()=>page.evaluate(()=>{
 const w=window.advisorWorld;
 return {stars:w.globeStarEvidence(),fps:w.nightStarEvidence(),focus:w.state.navigation.focus,
 yaw:w.state.view.yaw, picking:w.navigation.surfaceAtScreen(innerWidth/2,innerHeight/2)};
});
const rays=[[0,0],[-.55,.45],[.5,-.63]];
const ray=(s,u,v)=>s.forward.map((c,i)=>c+u*s.right[i]+v*s.up[i]);
const Q=(q)=>new Quat(...q);
const worldRays=(s)=>rays.map(([u,v])=>Q(s.globe).transformVector(new Vec3(...ray(s,u,v))).normalize());
const impact=(a,b)=>Math.acos(Math.max(-1,Math.min(1,a.dot(b))))*180/Math.PI;
const shot=async(name)=>{
 await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 await page.screenshot({path:out+"/"+name+".png",timeout:45000});
};
const until=(fn,arg=null,timeout=180000)=>page.waitForFunction(fn,arg,{timeout,polling:180});
try {
 await page.route("https://fonts.googleapis.com/**",r=>r.fulfill({contentType:"text/css",body:""}));
 page.on("pageerror",e=>errors.push(e.message));
 await page.addInitScript(({campaign,backend})=>{
  if(backend==="webgl2")Object.defineProperty(navigator,"gpu",{value:undefined,configurable:true});
  if(!localStorage.getItem("advisor.campaign.v1"))localStorage.setItem("advisor.campaign.v1",JSON.stringify(campaign));
  Object.defineProperty(navigator,"hardwareConcurrency",{get:()=>4,configurable:true});
  Date.now=()=>campaign.createdAtMs+Math.ceil(218623*1000/24);
 },{campaign:createCampaign(1791362909000,"ADVISOR-0126-KERRAN"),backend});
 const request=[];page.on("request",r=>{if(/nasa-stars.*webp/.test(r.url()))request.push(r.url());});
 await page.goto(url,{waitUntil:"domcontentloaded",timeout:90000});
 await until(()=>window.advisorWorld?.state.ready&&document.getElementById("loading").classList.contains("done"),null,240000);
 assert.equal(await page.evaluate(()=>window.advisorRenderer.backend),backend);
 const fps=await sample();receipts.first=fps;assert.equal(fps.stars.draws,0);
 const select=(name)=>mobile?page.locator(name).tap():page.locator(name).click();
 if(mobile){
  // Phone-width HUD intentionally hides the desktop dock. Exit FPS through
  // the touch zoom-out control, then use the ordinary map-scale selector.
  await select("#zoom-out");
  await until(()=>advisorWorld.inspectionEvidence().projection==="orthographic");
  const scale=page.locator("#map-scale");
  const maximum=await scale.locator("option").evaluateAll(opts=>Math.max(...opts.map(o=>Number(o.value))));
  await scale.selectOption(String(maximum));
 }else await select("#dock-realm");
 await until(()=>document.body.classList.contains("globe-mode")&&advisorWorld.state.globe.complete&&advisorWorld.globeStarEvidence().draws===1);
 if(mobile){await page.setViewportSize({width:1080,height:1920});await until(()=>document.body.classList.contains("globe-mode")&&advisorWorld.globeStarEvidence().draws===1);}
 const before=await sample();receipts.before=before;
 await shot("globe-initial");
 if(!mobile){
  await page.mouse.move(960,550);await page.mouse.down();
  await page.mouse.move(1040,590,{steps:10});await page.mouse.up();
 }else{
  const c=await context.newCDPSession(page);
  const touch=(type,points)=>c.send("Input.dispatchTouchEvent",{type,touchPoints:points});
  await touch("touchStart",[{x:540,y:1000,id:1}]);
  await touch("touchMove",[{x:615,y:1065,id:1}]);
  await touch("touchEnd",[]);await c.detach();
 }
 await until(old=>Math.abs(advisorWorld.state.navigation.focus.lon-old)>.005,before.focus.lon);
 const dragged=await sample();receipts.dragged=dragged;
 // Dragging the Globe changes the underlying spherical rotation but not world
 // camera axes. Undoing each globe pose must recover identical world rays.
 const errorsDeg=worldRays(before.stars).map((p,i)=>impact(p,worldRays(dragged.stars)[i]));
 assert(Math.max(...errorsDeg)<1,JSON.stringify(errorsDeg));
 receipts.syncDegrees=errorsDeg;
 assert(dragged.picking&&before.picking);
 assert(Math.abs(dragged.picking.lon-before.picking.lon)>.005);
 await shot("globe-dragged");
 await select("#rotate");
 await until(yaw=>Math.abs(advisorWorld.state.view.yaw-yaw)>.05,dragged.yaw);
 await shot("globe-turned");
 await select("#compass");
 await until(()=>Math.abs(advisorWorld.state.view.yaw)<.001);
 // The reset restores north without resetting the dragged geographic focus.
 const reset=await sample();receipts.reset=reset;
 await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 assert.deepEqual((await sample()).stars,reset.stars);
 // A new campaign can begin with a non-north yaw. Compare the exact
 // physical camera change while preserving the dragged geographic focus.
 assert.deepEqual(reset.focus,dragged.focus);
 const yawDelta=new Quat().setFromAxisAngle(Vec3.UP,(reset.yaw-dragged.yaw)*180/Math.PI);
 const resetRays=worldRays(reset.stars);
 const resetYawError=worldRays(dragged.stars).map((p,i)=>impact(yawDelta.transformVector(p),resetRays[i]));
 receipts.resetDegrees=resetYawError;
 assert(Math.max(...resetYawError)<1,JSON.stringify(resetYawError));
 await shot("globe-north-reset");
 await page.evaluate(()=>{advisorWorld.setHalfHeight(advisorWorld.handoff.localHalfHeight*.9);});
 await until(()=>!document.body.classList.contains("globe-mode")&&advisorWorld.state.handoff.projectionTransition<.001);
 assert.equal((await sample()).stars.draws,0);
 assert.equal(request.length,1,"FPS/Globe combined must fetch one existing star picture");
 assert.deepEqual(errors,[]);
 receipts.sharedTextureRequests=request.length;
 receipts.passed=true;
}catch(e){receipts.error=String(e);throw e;}
finally{await writeFile(out+"/evidence.json",JSON.stringify(receipts,null,2));await browser.close();}
