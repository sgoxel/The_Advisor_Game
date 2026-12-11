import assert from "node:assert/strict";
import {readFile,mkdir,writeFile} from "node:fs/promises";
import {chromium,devices} from "playwright";
const campaign=JSON.parse(await readFile(new URL("../wolf-normal-entry/production-campaign.json",import.meta.url),"utf8"));
const entry=new URL(process.argv[2]??"http://127.0.0.1:4424/"),out=process.argv[3];
assert.equal(entry.search,"","exercise the ordinary URL");
if(out)await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.ADVISOR_CHROMIUM_PATH,
  args:["--no-sandbox","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
const targets=[
  {id:37,x:-48948.06200933019,z:11616.464628623502,doorX:-48948.0850471808,doorZ:11616.758484661723,yaw:-.0752369005033609},
  {id:8,x:-48946.51104877317,z:11617.09821120928,doorX:-48946.83880083345,doorZ:11617.00929315849,yaw:-1.8458109919833414}
];
const touch=process.env.ADVISOR_DOOR_TOUCH==="1";
const portrait={width:393,height:720},landscape={width:720,height:393};
const rad=Math.PI*2/262144;
const village="ADVISOR-0126-ALDERWICK/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/0/VILLAGE/0";
try{
  const page=await browser.newPage(touch?{...devices["Pixel 7"],viewport:portrait}:{viewport:{width:1000,height:700}}),errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("https://fonts.googleapis.com/**",r=>r.fulfill({contentType:"text/css",body:""}));
  await page.addInitScript(c=>{
    localStorage.setItem("advisor.campaign.v1",JSON.stringify(c));
    Object.defineProperty(navigator,"hardwareConcurrency",{get:()=>4,configurable:true});
    Date.now=()=>c.createdAtMs+Math.ceil(218623*1000/24);
  },campaign.campaign);
  const until=(fn,arg=null,timeout=125000,polling=120)=>page.waitForFunction(fn,arg,{timeout,polling});
  const read=()=>page.evaluate(()=>({...advisorWorld.inspectionEvidence(),pointer:document.pointerLockElement?.id??null,
    journal:advisorWorld.campaignJournal()}));
  await page.goto(entry.href,{waitUntil:"domcontentloaded",timeout:90000});
  await until(()=>window.advisorWorld?.state.ready&&document.getElementById("loading")?.classList.contains("done"),null,220000);
  assert.equal(await page.evaluate(()=>advisorWorld.seed),campaign.seed);
  const initial=await read();
  await page.evaluate(()=>advisorWorld.setEvidenceTick(11.25)); // locally early morning, while the owners are home.
  async function focus(target){
    await page.evaluate(({x,z,rad})=>{advisorWorld.navigation.setFocus(x*rad,-z*rad);advisorWorld.setHalfHeight(.18);},
      {x:target.x,z:target.z,rad});
    if(!touch)await until(()=>{const s=advisorWorld.inspectionEvidence();return s.tiles>=9&&s.indexed===s.tiles;});
    return read();
  }
  async function enter(){
    if(touch){
      await page.setViewportSize(landscape);
      await until(()=>{const s=advisorWorld.inspectionEvidence();return s.mode==="immersive"&&s.coherent;});
      const state=await read();
      assert.equal(state.pointer,null);
      assert(await page.locator("#inspection-touch").isVisible());
      return state;
    }
    const mouse=await page.evaluate(()=>{
      for(const [x,y] of [[510,332],[520,390],[560,465],[360,480],[680,460],[760,488]])
        if(document.elementFromPoint(x,y)?.id==="world")return {x,y};
      return null;
    });
    assert(mouse);
    await page.mouse.move(mouse.x,mouse.y);
    await page.mouse.wheel(0,-94);
    await until(()=>{const s=advisorWorld.inspectionEvidence();return s.mode==="immersive"||s.armed&&s.mode==="map";},null,14000);
    if((await read()).mode!=="immersive"){
      await until(()=>{const s=advisorWorld.inspectionEvidence();return s.tiles>=9&&s.indexed===s.tiles;});
      await page.mouse.click(mouse.x,mouse.y);
    }
    try{await until(()=>advisorWorld.inspectionEvidence().projection==="perspective"&&document.pointerLockElement?.id==="world",null,15000);}
    catch(e){console.error(JSON.stringify(await read()),await page.locator("#inspection-hint").textContent());throw e;}
    await until(()=>advisorWorld.inspectionEvidence().coherent,null,85000);
    return read();
  }

  const results=[];
  for(const house of targets){
    const before=await focus(house), code=village+"/RESIDENT/"+house.id;
    await until(code=>!!advisorWorld.residentNow(code),code,15000);
    const owner=await page.evaluate(code=>advisorWorld.residentNow(code),code);
    if(out)await page.screenshot({path:out+"/home-"+house.id+"-map.png",timeout:60000});
    const start=await enter();
    assert(start.entryDoor?.code.endsWith("/RESIDENCE/"+house.id));
    assert.ok(Math.abs(start.entryDoor.x-house.doorX)<1e-7&&Math.abs(start.entryDoor.z-house.doorZ)<1e-7);
    const mX=(start.source.x-house.doorX)*campaign.scale*Math.cos(house.z*rad),
      mZ=(start.source.z-house.doorZ)*campaign.scale,
      offset=Math.hypot(mX,mZ), facing=-(mX*Math.sin(start.pose.yaw)-mZ*Math.cos(start.pose.yaw))/offset;
    assert.ok(offset>=1.99&&offset<=3.36&&facing>.9999);
    assert.ok((mX*Math.sin(house.yaw)+mZ*Math.cos(house.yaw))/offset>.9999,
      "the camera must be outside the actual front wall, not merely looking in the right direction");
    assert.ok(start.pose.grounded&&start.pose.pitch<0&&start.eyeM>start.pose.feet.y+1.67);
    assert.deepEqual(start.map,before.map,"house focus is not rewritten while inspecting");
    assert.deepEqual(await page.evaluate(code=>advisorWorld.residentNow(code),code),owner);
    if(out)await page.screenshot({path:out+"/home-"+house.id+"-door.png",timeout:60000});
    if(touch)await page.setViewportSize(portrait);else await page.keyboard.press("Escape");
    await until(()=>!document.pointerLockElement&&advisorWorld.inspectionEvidence().projection==="orthographic");
    const after=await read();
    if(touch){
      assert.ok(Math.hypot(after.map.x-start.source.x,after.map.z-start.source.z)<.0001);
      assert(!(await page.locator("#inspection-touch").isVisible()));
    }else assert.deepEqual(after.map,before.map);
    results.push({house,owner,offset,facing,entry:start});
  }
  assert(results.some(({house,owner})=>owner.indoors&&/\/RESIDENCE\//.test(owner.route)&&owner.route.includes("/RESIDENCE/"+house.id)),
    "at least one doorstep capture must be at an occupied residence");
  const outside={x:-48948.08691717729,z:11616.999252869924};
  const map=await focus(outside), normal=await enter();
  assert.equal(normal.entryDoor,null);
  assert.ok(Math.hypot(normal.source.x-outside.x,normal.source.z-outside.z)<.001);
  assert.ok(Math.abs(normal.pose.yaw-map.map.yaw)<1e-12);
  if(touch)await page.setViewportSize(portrait);else await page.mouse.wheel(0,94);
  await until(()=>!document.pointerLockElement&&advisorWorld.inspectionEvidence().projection==="orthographic");
  const returned=await read();
  assert.ok(Math.hypot(returned.map.x-normal.source.x,returned.map.z-normal.source.z)<.0001);
  assert.deepEqual(returned.journal,initial.journal);
  assert.deepEqual(errors,[]);
  const result={entry:entry.href,touch,backend:await page.evaluate(()=>advisorWorld.renderer.backend),results,normal,returned,errors};
  if(out)await writeFile(out+"/door-entry-evidence.json",JSON.stringify(result,null,2)+"\n");
  console.log(JSON.stringify(result));
}finally{await browser.close();}
