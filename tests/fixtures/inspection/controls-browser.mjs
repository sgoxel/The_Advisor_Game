import assert from "node:assert/strict";
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {chromium} from "playwright";
const campaign=JSON.parse(await readFile(new URL("../wolf-normal-entry/production-campaign.json",import.meta.url),"utf8"));
const base=process.argv[2]??"http://127.0.0.1:4424";
const out=process.argv[3];
if(out)await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.ADVISOR_CHROMIUM_PATH,
  args:["--no-sandbox","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
const known={x:-48948.08691717729,z:11616.999252869924};
const errors=[];
const page=await browser.newPage({viewport:{width:1000,height:700}});
try{
  await page.route("https://fonts.googleapis.com/**",r=>r.fulfill({contentType:"text/css",body:""}));
  page.on("pageerror",e=>errors.push(e.message));
  await page.addInitScript(({campaign})=>{
    localStorage.setItem("advisor.campaign.v1",JSON.stringify(campaign));
    Object.defineProperty(navigator,"hardwareConcurrency",{get:()=>4,configurable:true});
    Date.now=()=>campaign.createdAtMs+Math.ceil(218623*1000/24);
  },{campaign:campaign.campaign});
  const entry = new URL(base);
  assert.equal(entry.search, "", "test the ordinary no-query game address");
  await page.goto(entry.href,{waitUntil:"domcontentloaded",timeout:90000});
  await page.waitForFunction(()=>window.advisorWorld?.state.ready&&document.getElementById("loading")?.classList.contains("done"),
    null,{timeout:220000,polling:500});
  assert.equal(await page.evaluate(()=>advisorWorld.seed),"ADVISOR-0126-ALDERWICK");
  await page.evaluate(({x,z})=>{
    const q=Math.PI*2/262144;
    advisorWorld.navigation.setFocus(x*q,-z*q);
    advisorWorld.setHalfHeight(.18);
    advisorWorld.setEvidenceTick(12);
  },known);
  const read=()=>page.evaluate(()=>({
    ...advisorWorld.inspectionEvidence(),
    pointer:document.pointerLockElement?.id??null,
    campaign:advisorWorld.campaignJournal(),
  }));
  const until=(fn,arg=null,timeout=125000)=>page.waitForFunction(fn,arg,{timeout,polling:220});
  try {
    await until(()=>{const s=advisorWorld.inspectionEvidence();return s.enabled&&s.tiles>=9&&s.indexed===s.tiles;});
  } catch(e){console.error(JSON.stringify(await read()),errors);throw e;}
  await until(()=>[[510,332],[520,390],[560,465],[360,480],[680,460],[760,488]]
    .some(([x,y])=>document.elementFromPoint(x,y)?.id==="world"),null,15000);
  const starting=await read();
  assert.equal(starting.projection,"orthographic");
  if(out)await page.screenshot({path:out+"/00-topdown.png",timeout:60000});
  const target=await page.evaluate(()=>{
    for(const [x,y] of [[510,332],[520,390],[560,465],[360,480],[680,460],[760,488]])
      if(document.elementFromPoint(x,y)?.id==="world")return {x,y};
    return null;
  });
  assert(target,"ordinary map must expose a canvas pointer target");
  await page.mouse.move(target.x,target.y);
  console.log("preflight",JSON.stringify({target,starting}));
  async function enter(){
    await page.mouse.move(target.x,target.y);
    await page.mouse.wheel(0,-94);
    try{await until(()=>{
      const s=advisorWorld.inspectionEvidence();return s.projection==="perspective"||s.armed&&s.mode==="map";
    },null,14000);}catch(e){
      console.error("wheel",JSON.stringify(await read()),await page.locator("#inspection-hint").textContent());throw e;
    }
    try{await until(()=>advisorWorld.inspectionEvidence().projection==="perspective",null,2000);}
    catch{
      assert.equal((await read()).armed,true);
      await page.mouse.click(target.x,target.y);
      await until(()=>advisorWorld.inspectionEvidence().projection==="perspective",null,9000);
    }
    const state=await read();
    assert.equal(state.pointer,"world");
    assert.ok(Math.abs(state.eyeM-state.pose.feet.y-1.68)<1e-7);
    return state;
  }
  const entered=await enter();
  assert.deepEqual(entered.map,starting.map);
  await until(()=>advisorWorld.inspectionEvidence().coherent,null,85000);
  const settled=await read();
  const near=(actual,expected,slack=.02)=>assert.ok(Math.abs(actual-expected)<=slack,
    `${actual} differs from ${expected} by more than ${slack}`);
  const motion=async(code)=>{
    const a=await read();
    await page.keyboard.down(code);
    await until(t=>advisorWorld.inspectionEvidence().movementSeconds-t>=.10,a.movementSeconds,15000);
    await page.keyboard.up(code);
    const b=await read(), seconds=b.movementSeconds-a.movementSeconds;
    const distance=Math.hypot(b.pose.feet.x-a.pose.feet.x,b.pose.feet.z-a.pose.feet.z);
    return {seconds,distance,metresPerSecond:distance/seconds};
  };
  const walk=await motion("KeyD");
  near(walk.metresPerSecond,3.2);
  await page.keyboard.down("Shift");
  const sprint=await motion("KeyA");
  await page.keyboard.up("Shift");
  near(sprint.metresPerSecond,5.5);
  const released=await motion("KeyD");
  near(released.metresPerSecond,3.2);

  const standing=await read();
  if(out)await page.screenshot({path:out+"/01-standing.png",timeout:60000});
  await page.keyboard.down("Alt");
  await until(()=>advisorWorld.inspectionEvidence().pose?.crouched===true,null,15000);
  const crouched=await read();
  near(crouched.eyeM-crouched.pose.feet.y,1.06,1e-7);
  near(standing.eyeM-crouched.eyeM,.62,1e-7);
  if(out)await page.screenshot({path:out+"/02-crouched.png",timeout:60000});
  const crouchMotion=await motion("KeyA");
  near(crouchMotion.metresPerSecond,1.65);
  await page.keyboard.up("Alt");
  await until(()=>advisorWorld.inspectionEvidence().pose?.crouched===false,null,15000);
  const stood=await read();
  near(stood.eyeM-stood.pose.feet.y,1.68,1e-7);

  // Record the real animation frames without setting or advancing character state.
  const jumpStart=await read();
  await page.evaluate(()=>{
    const record=window.__inspectionJumpRecord={active:true,samples:[]};
    requestAnimationFrame(function readFrame(){
      const s=advisorWorld.inspectionEvidence();
      if(!record.active||!s.pose||record.samples.length>=600)return;
      record.samples.push({y:s.pose.feet.y,grounded:s.pose.grounded,t:s.motionSeconds});
      requestAnimationFrame(readFrame);
    });
  });
  await page.keyboard.down("Space");
  await until(()=>advisorWorld.inspectionEvidence().pose?.grounded===false,null,10000);
  // Playwright sends repeat=true on the second keydown before keyup.
  await page.keyboard.down("Space");
  await until(t=>advisorWorld.inspectionEvidence().motionSeconds-t>=1.15,jumpStart.motionSeconds,25000);
  await page.keyboard.up("Space");
  const samples=await page.evaluate(()=>{window.__inspectionJumpRecord.active=false;return window.__inspectionJumpRecord.samples;});
  const jumpHeight=Math.max(...samples.map(s=>s.y))-jumpStart.pose.feet.y;
  assert.ok(jumpHeight>.68&&jumpHeight<.84,jumpHeight+" m");
  assert.equal(samples.filter((s,index)=>!s.grounded&&(index===0||samples[index-1].grounded)).length,1);
  assert.equal(samples.at(-1).grounded,true);
  near(samples.at(-1).y,jumpStart.pose.feet.y,1e-6);

  const beforeOverlay=await read();
  await page.evaluate(()=>{
    const field=document.createElement("input");field.id="inspection-controls-text";
    document.body.append(field);field.focus();
  });
  await page.keyboard.press("Shift+KeyD");
  await page.keyboard.press("Alt+KeyA");
  await page.keyboard.press("Space");
  const afterOverlay=await read();
  assert.deepEqual(afterOverlay.pose,beforeOverlay.pose);
  assert.equal(afterOverlay.motionSeconds,beforeOverlay.motionSeconds);
  await page.evaluate(()=>{document.getElementById("inspection-controls-text").remove();document.getElementById("world").focus();});
  await page.mouse.wheel(0,94);
  await until(()=>!document.pointerLockElement&&advisorWorld.inspectionEvidence().projection==="orthographic");
  const map=await read();
  assert.ok(Math.hypot(map.map.x-beforeOverlay.source.x,map.map.z-beforeOverlay.source.z)<.0001);
  await page.keyboard.press("Shift");
  await page.keyboard.press("Alt");
  await page.keyboard.press("Space");
  assert.equal((await read()).pose,null);
  await until(()=>{const s=advisorWorld.inspectionEvidence();return s.indexed>=9&&s.indexed===s.tiles;});
  const reenter=await enter();
  assert.equal(reenter.motionSeconds,0);
  await page.keyboard.press("Escape");
  await until(()=>!document.pointerLockElement&&advisorWorld.inspectionEvidence().projection==="orthographic");
  const escaped=await read();
  assert.deepEqual(escaped.map,map.map);
  const lockLossEntry=await enter();
  await page.evaluate(()=>document.exitPointerLock());
  await until(()=>!document.pointerLockElement&&advisorWorld.inspectionEvidence().projection==="orthographic");
  const lost=await read();
  assert.deepEqual(lost.map,lockLossEntry.map);
  assert.deepEqual(lost.campaign,starting.campaign);
  assert.deepEqual(errors,[]);
  const result={entry:entry.href,backend:await page.evaluate(()=>advisorWorld.renderer.backend),
    walk,sprint,released,crouchMotion,jumpHeight,jumpSamples:samples.length,
    standingEyeM:standing.eyeM-standing.pose.feet.y,crouchEyeM:crouched.eyeM-crouched.pose.feet.y,
    focusedControlsStayedStill:true,wheelReturn:true,escapeReturn:true,lockLossReturn:true,errors};
  if(out)await writeFile(out+"/controls-evidence.json",JSON.stringify(result,null,2)+"\n");
  console.log(JSON.stringify(result));
}finally{await browser.close();}
