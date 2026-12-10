import assert from "node:assert/strict";
import {mkdir,readFile,writeFile} from "node:fs/promises";
import {chromium,devices} from "playwright";

const file=await readFile(new URL("../wolf-normal-entry/production-campaign.json",import.meta.url),"utf8");
const base=process.argv[2]??"http://127.0.0.1:4482";
const out=process.argv[3]??"/tmp/advisor-mobile-proof";
await mkdir(out,{recursive:true});
assert.equal(new URL(base).search,"");
const browser=await chromium.launch({executablePath:process.env.ADVISOR_CHROMIUM_PATH,
  args:["--no-sandbox","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
const portrait={width:412,height:839},landscape={width:839,height:412};
const cold=process.env.ADVISOR_COLD_LANDSCAPE==="1";
const ctx=await browser.newContext({...devices["Pixel 7"],viewport:cold?landscape:portrait});
try{
  const page=await ctx.newPage(),errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("https://fonts.googleapis.com/**",r=>r.fulfill({contentType:"text/css",body:""}));
  await page.addInitScript(({campaign})=>{
    localStorage.setItem("advisor.campaign.v1",JSON.stringify(campaign));
    Object.defineProperty(navigator,"hardwareConcurrency",{get:()=>4,configurable:true});
    Date.now=()=>campaign.createdAtMs+Math.ceil(218623*1000/24);
    Object.defineProperty(HTMLCanvasElement.prototype,"requestPointerLock",{configurable:true,value(){
      window.__touchLockAttempts=(window.__touchLockAttempts??0)+1;
      throw new Error("Touch must not request pointer lock");
    }});
  },JSON.parse(file));
  console.log(cold?"cold landscape boot":"portrait boot");
  await page.goto(base,{waitUntil:"domcontentloaded",timeout:90000});
  const until=(fn,arg=null,timeout=160000)=>page.waitForFunction(fn,arg,{timeout,polling:200});
  await until(()=>window.advisorWorld?.state.ready&&document.getElementById("loading")?.classList.contains("done"));
  console.log("terrain ready");
  if(!cold)await page.evaluate(()=>{
    const q=Math.PI*2/262144;
    advisorWorld.navigation.setFocus(-48948.08691717729*q,-11616.999252869924*q);
    advisorWorld.setHalfHeight(.18);
    advisorWorld.setEvidenceTick(12);
  });
  const read=()=>page.evaluate(()=>({
    ...advisorWorld.inspectionEvidence(),attempts:window.__touchLockAttempts??0,
    pointer:document.pointerLockElement?.id??null,landscape:matchMedia("(orientation:landscape)").matches,
    journal:advisorWorld.campaignJournal(),
  }));
  const before=await read();
  assert.equal(before.landscape,cold);
  if(!cold){assert.equal(before.projection,"orthographic");await page.setViewportSize(landscape);}
  try{await until(()=>advisorWorld.inspectionEvidence().mode==="immersive"&&advisorWorld.inspectionEvidence().coherent);}
  catch(e){ console.error("entry",JSON.stringify(await read()),await page.locator("#inspection-hint").textContent(),errors);throw e; }
  const start=await read();
  assert.equal(start.pointer,null);
  assert.equal(start.landscape,true);
  assert.equal(start.projection,"perspective");
  assert.equal(start.attempts,0);
  assert.ok(await page.locator("#inspection-touch").isVisible());
  console.log("landscape FPS ready");
  assert.equal(await page.locator(".telemetry").isVisible(),false);
  if(cold){
    await page.locator("#header-help").tap({timeout:15000});
    assert.equal(await page.locator("#help-sheet").isVisible(),true);
    assert.equal(await page.locator("#inspection-touch").isVisible(),false);
    await page.locator("#help-close").tap({timeout:15000});
    assert.equal(await page.locator("#inspection-touch").isVisible(),true);
    await page.screenshot({path:out+"/cold-landscape-fps.png",timeout:60000});
    await writeFile(out+"/cold-evidence.json",JSON.stringify({start,errors},null,2));
    assert.deepEqual(errors,[]);
    console.log("PASS automatic cold landscape FPS and modal hit-target rules");
  }else{
  await page.screenshot({path:out+"/01-landscape-fps.png",timeout:60000});
  const dev=await ctx.newCDPSession(page);
  const touch=(type,touchPoints)=>dev.send("Input.dispatchTouchEvent",{type,touchPoints});
  const c=await page.locator('[data-touch-control="move"]').boundingBox();
  const point={id:1,x:Math.round(c.x+c.width/2),y:Math.round(c.y+c.height*.21)};
  const aim=await page.evaluate(()=>{
    for(const [rx,ry] of [[.68,.48],[.60,.42],[.76,.56],[.66,.60],[.58,.51]])
      if(document.elementFromPoint(innerWidth*rx,innerHeight*ry)?.id==="world")return {x:Math.floor(innerWidth*rx),y:Math.floor(innerHeight*ry)};
    return null;
  });
  assert(aim,"visible right-half canvas accepts look");
  const right={id:2,...aim};
  await touch("touchStart",[point]);
  await touch("touchStart",[point,right]);
  await touch("touchMove",[point,{...right,x:right.x+28,y:right.y+9}]);
  await until(b=>advisorWorld.inspectionEvidence().movementSeconds>b.movementSeconds+.12&&
    Math.abs(advisorWorld.inspectionEvidence().pose.yaw-b.pose.yaw)>.01,start,20000);
  const moved=await read();
  await touch("touchCancel",[]);
  const released=await read();
  await page.waitForTimeout(650);
  const still=await read();
  assert.ok(Math.hypot(still.pose.feet.x-released.pose.feet.x,still.pose.feet.z-released.pose.feet.z)<.12,"no stuck walking");
  assert.ok(Math.hypot(moved.pose.feet.x-start.pose.feet.x,moved.pose.feet.z-start.pose.feet.z)>.15);
  assert.notEqual(start.pose.pitch,moved.pose.pitch);
  for(const action of ["crouch","jump","sprint"]){
    const box=await page.locator(`[data-touch-control="${action}"]`).boundingBox();
    const button={id:4,x:Math.round(box.x+box.width/2),y:Math.round(box.y+box.height/2)};
    const beforeAction=await read();
    await touch("touchStart",action==="sprint"?[button,point]:[button]);
    if(action==="crouch")await until(()=>!!advisorWorld.inspectionEvidence().pose?.crouched,null,10000);
    if(action==="jump")await until(y=>advisorWorld.inspectionEvidence().pose.feet.y>y+.16,beforeAction.pose.feet.y,10000);
    if(action==="sprint")await until(s=>advisorWorld.inspectionEvidence().movementSeconds>s+.10,beforeAction.movementSeconds,10000);
    const during=await read();
    if(action==="sprint"){
      const distance=Math.hypot(during.pose.feet.x-beforeAction.pose.feet.x,during.pose.feet.z-beforeAction.pose.feet.z);
      assert.ok(distance/(during.movementSeconds-beforeAction.movementSeconds)>3.5,"sprint faster than walking");
    }
    await touch("touchEnd",[]);
    await until(()=>{const p=advisorWorld.inspectionEvidence().pose;return p.grounded&&!p.crouched},null,10000);
  }
  const walkingPlace=await read();
  await page.setViewportSize(portrait);
  await until(()=>advisorWorld.inspectionEvidence().projection==="orthographic");
  const after=await read();
  assert.equal(after.landscape,false);
  assert.equal(after.attempts,0);
  assert.ok(!(await page.locator("#inspection-touch").isVisible()));
  assert.notDeepEqual(after.map,start.map,"map centers on walked position");
  assert.ok(Math.hypot(after.map.x-walkingPlace.source.x,after.map.z-walkingPlace.source.z)<1e-5,
    "portrait map returns to the last actual FPS foot point");
  assert.deepEqual(after.journal,before.journal);
  assert.deepEqual(errors,[]);
  await writeFile(out+"/evidence.json",JSON.stringify({before,start,moved,released,still,walkingPlace,after,errors},null,2));
  await page.screenshot({path:out+"/02-portrait-return.png",timeout:60000});
  console.log("PASS ordinary Android Chromium portrait → landscape → portrait");
  }
}finally{await ctx.close();await browser.close();}
