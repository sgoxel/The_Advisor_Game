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
    assert.equal(state.fovDeg,124);
    assert.ok(Math.abs(state.verticalFovDeg-124)<1e-4,"the actual perspective projection doubles the original 62° vertical angle");
    assert.ok(Math.abs(state.eyeM-state.pose.feet.y-1.68)<1e-7);
    return state;
  }
  const entered=await enter();
  assert.deepEqual(entered.map,starting.map);
  await until(()=>advisorWorld.inspectionEvidence().coherent,null,85000);
  const settled=await read();
  assert.ok(Math.abs(settled.direction.y-Math.sin(settled.pose.pitch))<.025,"painted perspective matches the physical camera tilt");
  assert.ok(settled.direction.y<0&&settled.direction.y>-.3,"entry shows horizon and ground without a recenter jerk");
  if(out)await page.screenshot({path:out+"/01-inspection.png",timeout:60000});
  await page.mouse.move(target.x+24,target.y+10,{steps:2});
  await page.mouse.move(target.x+62,target.y+26,{steps:2});
  await until(before=>Math.abs(advisorWorld.inspectionEvidence().pose?.yaw-before)>.025,entered.pose.yaw,7000);
  const focused=await read();
  await page.evaluate(()=>{
    const field=document.createElement("input");
    field.id="controlled-inspection-field";document.body.append(field);field.focus();
  });
  await page.keyboard.down("KeyW");
  await page.waitForTimeout(380);
  await page.keyboard.up("KeyW");
  assert.deepEqual((await read()).pose.feet,focused.pose.feet,"text focus must not move the inspection camera");
  await page.evaluate(()=>{
    document.getElementById("controlled-inspection-field").remove();
    document.getElementById("world").focus();
  });
  const movement={};
  for(const [key,forward,strafe] of [["KeyW",1,0],["KeyS",-1,0],["KeyA",0,-1],["KeyD",0,1]]){
    const before=(await read()).pose, yaw=before.yaw;
    await page.keyboard.down(key);
    await until(p=>{const a=advisorWorld.inspectionEvidence().pose?.feet;return a&&Math.hypot(a.x-p.x,a.z-p.z)>.09;},before.feet,20000);
    await page.keyboard.up(key);
    const moved=(await read()).pose.feet,dx=moved.x-before.feet.x,dz=moved.z-before.feet.z,
      forwardM=dx*Math.sin(yaw)-dz*Math.cos(yaw),strafeM=dx*Math.cos(yaw)+dz*Math.sin(yaw);
    assert.ok(forwardM*forward+strafeM*strafe>.075,key+" must move in its own camera-relative direction");
    assert.ok(Math.abs(forwardM*strafe)+Math.abs(strafeM*forward)<.04);
    movement[key]={forwardM,strafeM};
  }
  const after=await read();
  assert.deepEqual(after.map,starting.map,"FPS does not move saved map state while active");
  await page.mouse.wheel(0,94);
  await until(()=>!document.pointerLockElement&&advisorWorld.inspectionEvidence().projection==="orthographic");
  const back=await read();
  assert.equal(back.fovDeg,starting.fovDeg,"wheel-out restores the pre-FPS map lens");
  assert.ok(Math.hypot(back.map.x-after.source.x,back.map.z-after.source.z)<.0001);
  await page.mouse.wheel(0,94);
  await until(()=>advisorWorld.inspectionEvidence().map.halfHeight>.18);
  await page.evaluate(()=>advisorWorld.setHalfHeight(.18));
  await until(()=>{const s=advisorWorld.inspectionEvidence();return s.tiles>=9&&s.indexed===s.tiles;});
  const mapBeforeEsc=await read();
  const second=await enter();
  await page.keyboard.down("KeyD");
  await until(p=>{const a=advisorWorld.inspectionEvidence().pose?.feet;return a&&Math.hypot(a.x-p.x,a.z-p.z)>.09;},second.pose.feet,20000);
  await page.keyboard.up("KeyD");
  await page.keyboard.press("Escape");
  await until(()=>!document.pointerLockElement&&advisorWorld.inspectionEvidence().projection==="orthographic");
  const esc=await read();
  assert.equal(esc.fovDeg,mapBeforeEsc.fovDeg,"Escape restores the pre-FPS map lens");
  assert.deepEqual(esc.map,mapBeforeEsc.map);
  assert.deepEqual(esc.campaign,starting.campaign);
  assert.deepEqual(errors,[]);
  const result={entry:entry.href,backend:await page.evaluate(()=>advisorWorld.renderer.backend),starting,entered,settled,movement,after,back,esc,errors};
  if(out)await writeFile(out+"/evidence.json",JSON.stringify(result,null,2)+"\n");
  console.log(JSON.stringify(result));
}finally{await browser.close();}
