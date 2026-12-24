import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium, devices } from "playwright";
import { createCampaign } from "../../../src/campaign.ts";
import { CANONICAL_METRES_PER_SOURCE_UNIT, wrapSourceX } from "../../../src/planet.ts";
import { LocalRenderFrame } from "../../../src/render-frame.ts";

const [base, out, profile = "desktop", renderer] = process.argv.slice(2);
assert.equal(new URL(base).search, "");
const target = new URL(base);
if(renderer) target.searchParams.set("renderer",renderer);
await mkdir(out,{recursive:true});
const mobile = profile === "phone", portrait = {width:412,height:839}, landscape = {width:839,height:412};
const browser = await chromium.launch({executablePath:process.env.ADVISOR_CHROMIUM_PATH,
  args: process.env.ADVISOR_GRAPHICS_NATIVE === "1" ? ["--enable-gpu","--enable-unsafe-webgpu","--use-angle=d3d11","--disable-software-rasterizer"] : ["--no-sandbox","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
const context = await browser.newContext(mobile ? {...devices["Pixel 7"],viewport:portrait} : {viewport:{width:1280,height:720}});
const page = await context.newPage(), errors=[], proof={profile, errors};
const coverageAt = (state, depth) => {
  const {fps,graphics}=state, eye=fps.source, {yaw}=fps.pose;
  const frame=new LocalRenderFrame(eye.x,eye.z);
  const scale=CANONICAL_METRES_PER_SOURCE_UNIT;
  const w=depth*Math.tan(fps.horizontalFovDeg*Math.PI/360);
  return [-.7,0,.7].map(fraction=>{
    const side=w*fraction;
    const point=frame.renderToSource((Math.sin(yaw)*depth+Math.cos(yaw)*side)/scale,
      (-Math.cos(yaw)*depth+Math.sin(yaw)*side)/scale);
    const tile=graphics.coverage.find(t=>Math.abs(wrapSourceX(point.x-t.minX-t.size/2))<=t.size/2 &&
      Math.abs(point.z-t.minZ-t.size/2)<=t.size/2);
    assert(tile, `no prepared coverage at ${depth} m / ${fraction}`);
    return {depth,lateral:side,key:tile.key};
  });
};
try {
  await page.route("https://fonts.googleapis.com/**",r=>r.fulfill({contentType:"text/css",body:""}));
  page.on("pageerror", e=>errors.push(e.message));
  await page.addInitScript(c=>{
    if (!localStorage.getItem("advisor.campaign.v1")) localStorage.setItem("advisor.campaign.v1",JSON.stringify(c));
    Object.defineProperty(navigator,"hardwareConcurrency",{get:()=>4,configurable:true});
    Date.now=()=>c.createdAtMs+Math.ceil(218623*1000/24);
  },createCampaign(1791362909000,"ADVISOR-0126-KERRAN"));
  const until=(fn,arg=null,timeout=150000)=>page.waitForFunction(fn,arg,{timeout,polling:250});
  const boot=()=>until(()=>window.advisorWorld?.state.ready&&document.getElementById("loading")?.classList.contains("done"),null,240000);
  const read=()=>page.evaluate(()=>({graphics:advisorWorld.graphicsEvidence(), fps:advisorWorld.inspectionEvidence(),
    pointer:document.pointerLockElement?.id??null, journal:advisorWorld.campaignJournal()}));
  const click=(id)=>mobile?page.locator(id).tap({timeout:12000}):page.locator(id).click({timeout:12000});
  await page.goto(target.href,{waitUntil:"domcontentloaded",timeout:90000});
  await boot(); console.log("ready",profile);
  assert.equal(await page.evaluate(()=>advisorWorld.seed),"ADVISOR-0126-KERRAN");
  proof.renderer=await page.evaluate(()=>advisorWorld.renderer.backend);
  if(renderer) assert.equal(proof.renderer,renderer);
  await page.evaluate(()=>{
    const rad=2*Math.PI/262144;
    advisorWorld.navigation.setFocus(-30894.50618723351*rad,-14991.21654199756*rad);
    advisorWorld.setHalfHeight(.18);
    advisorWorld.setEvidenceTick(12);
  });
  const start=await read();
  assert.equal(start.fps.projection,"orthographic");
  if(mobile) {
    await page.setViewportSize(landscape);
    if((await read()).fps.mode!=="immersive") await page.locator("#zoom-in").tap({timeout:20000});
  }
  else {
    await until(()=>{const i=advisorWorld.inspectionEvidence();return i.tiles>=9&&i.indexed===i.tiles;});
    const p=await page.evaluate(()=>[
      [innerWidth*.5,innerHeight*.48],[innerWidth*.56,innerHeight*.62],[innerWidth*.65,innerHeight*.63],
    ].find(([x,y])=>document.elementFromPoint(x,y)?.id==="world"));
    assert(p);await page.mouse.move(...p);await page.mouse.wheel(0,-94);
    await until(()=>{const i=advisorWorld.inspectionEvidence();return i.armed||i.mode==="immersive";},null,18000);
    if((await read()).fps.mode!=="immersive")await page.mouse.click(...p);
  }
  const gateTimer=setInterval(async()=>{try{
    const {fps,graphics,pointer}=await read();
    const sample={mode:fps.mode,armed:fps.armed,coherent:fps.coherent,range:fps.farM,tiles:fps.tiles,indexed:fps.indexed,coverage:graphics.coverageComplete,pointer};
    proof.lastEntryGate=sample; console.log("entry gate",JSON.stringify(sample));
  }catch{}},12000);
  try {await until(()=>{const i=advisorWorld.inspectionEvidence();return i.mode==="immersive"&&i.coherent&&advisorWorld.graphicsEvidence().coverageComplete;});}
  finally {clearInterval(gateTimer);}
  const entered=await read();
  assert.equal(entered.fps.farM,1000);
  assert.equal(entered.fps.shadowDistanceM,60);
  assert.equal(entered.graphics.preferences.quality,"auto");
  assert.equal(entered.fps.fovDeg,mobile?2*Math.atan(landscape.height/landscape.width)*180/Math.PI:2*Math.atan(9/16)*180/Math.PI);
  assert.equal(entered.pointer,mobile?null:"world");
  proof.entered=entered;
  proof.default995m=coverageAt(entered,995);
  console.log("1000 m",profile,entered.graphics.coverage.length);
  const openGraphics=async()=>{
    if(mobile)await click("#graphics-settings-button");
    else await page.keyboard.press("KeyP");
    await until(()=>document.querySelector("#graphics-settings").open&&!document.pointerLockElement);
  };
  await openGraphics();
  assert.equal(await page.locator("#graphics-distance").inputValue(),"1000");
  assert.equal(await page.locator("#graphics-quality").inputValue(),"auto");
  assert.equal(await page.locator("#graphics-distance option[value='500']").count(),0);
  await page.locator("#graphics-distance").selectOption("90");
  await page.locator("#graphics-quality").selectOption("low");
  await until(()=>advisorWorld.graphicsEvidence().coverageComplete&&advisorWorld.inspectionEvidence().farM===90);
  const reduced=await read();
  assert.equal(reduced.graphics.ratio,reduced.graphics.nativeRatio*.5);
  assert.notDeepEqual(reduced.graphics.coverage,entered.graphics.coverage);
  assert.deepEqual(reduced.fps.pose.feet,entered.fps.pose.feet);
  proof.reduced=reduced;
  await page.screenshot({path:out+"/graphics-panel.png",timeout:18000}).catch(e=>{proof.screenshotError=String(e);});
  await page.locator("#graphics-distance").selectOption("2000");
  await page.locator("#graphics-quality").selectOption("high");
  await until(()=>advisorWorld.graphicsEvidence().coverageComplete&&advisorWorld.inspectionEvidence().farM===2000);
  const restoredInFps=await read();
  assert.equal(restoredInFps.fps.projection,"perspective");
  assert.deepEqual(restoredInFps.fps.pose.feet,reduced.fps.pose.feet);
  assert.equal(restoredInFps.graphics.ratio,restoredInFps.graphics.nativeRatio);
  assert.notDeepEqual(restoredInFps.graphics.coverage,reduced.graphics.coverage);
  proof.maximum1995m=coverageAt(restoredInFps,1995);
  await click("#graphics-done");
  await until(()=>advisorWorld.inspectionEvidence().mode==="immersive",null,18000);
  const resumed=await read();
  assert.deepEqual(resumed.fps.pose.feet,reduced.fps.pose.feet);
  if (mobile) {
    const dev=await context.newCDPSession(page);
    const send=(type,touchPoints)=>dev.send("Input.dispatchTouchEvent",{type,touchPoints});
    const p=await page.evaluate(()=>[.60,.67,.70].map(f=>({x:Math.round(innerWidth*f),y:Math.round(innerHeight*.54),id:1}))
      .find(({x,y})=>document.elementFromPoint(x,y)?.id==="world"));
    assert(p,"actual look area must be unobstructed");
    await send("touchStart",[p]);
    await send("touchMove",[{...p,x:p.x+30}]);
    await send("touchEnd",[]);
    await dev.detach();
  } else {
    await page.mouse.move(658,365,{steps:2});
    await page.mouse.move(687,365,{steps:3});
  }
  await until(y=>Math.abs(advisorWorld.inspectionEvidence().pose.yaw-y)>.015,resumed.fps.pose.yaw,15000);
  await until(()=>advisorWorld.inspectionEvidence().coherent&&advisorWorld.graphicsEvidence().coverageComplete);
  const turned=await read();
  proof.turned1995m=coverageAt(turned,1995);
  proof.turned={yaw:turned.fps.pose.yaw, range:turned.fps.farM, tiles:turned.graphics.coverage.length};
  assert.equal(turned.fps.farM,2000);
  await page.screenshot({path:out+"/2000m-turned.png",timeout:18000}).catch(e=>{proof.turnScreenshotError=String(e);});
  console.log("90 → 2000 m and turned",profile,JSON.stringify(proof.turned));
  if (process.env.ADVISOR_GRAPHICS_RANGE_ONLY !== "1") {
    await openGraphics();
    await page.locator("#graphics-distance").selectOption("90");
    await page.locator("#graphics-quality").selectOption("low");
    await click("#graphics-done");
    await until(()=>advisorWorld.inspectionEvidence().mode==="immersive",null,18000);
    if(mobile) { await click("#zoom-out"); await page.setViewportSize(portrait); }
    else await page.keyboard.press("Escape");
    await until(()=>advisorWorld.inspectionEvidence().projection==="orthographic", null, 18000);
    await page.reload({waitUntil:"domcontentloaded"});
    await boot();
    const saved=await read();
    assert.deepEqual(saved.graphics.preferences,{distanceM:90,quality:"low"});
    assert.equal(saved.graphics.ratio,saved.graphics.nativeRatio*.5);
    await click("#graphics-settings-button");
    await click("#graphics-reset");
    await click("#graphics-done");
    const reset=await read();
    assert.deepEqual(reset.graphics.preferences,{distanceM:1000,quality:"auto"});
    assert.deepEqual(reset.journal,start.journal);
    await page.evaluate(()=>localStorage.setItem("advisor.graphics.v1", JSON.stringify({distanceM:500,quality:"medium"})));
    await page.reload({waitUntil:"domcontentloaded"});
    await until(()=>window.advisorWorld?.graphicsEvidence, null, 180000);
    const legacy=await read();
    assert.deepEqual(legacy.graphics.preferences,{distanceM:1000,quality:"medium"});
    assert.deepEqual(errors,[]);
    Object.assign(proof,{saved,reset,resumed,legacy:legacy.graphics.preferences,passed:true});
  } else {
    assert.deepEqual(turned.journal,start.journal);
    assert.deepEqual(errors,[]);
    proof.passed=true;
    proof.rangeOnly=true;
  }
  console.log("PASS",profile);
} catch(e){ proof.failure=String(e); throw e; }
finally {
  await writeFile(out+"/evidence.json",JSON.stringify(proof,null,2));
  await browser.close();
}
