// Ordinary desktop entry with controlled campaign/clock and camera controls.
// Run before and after separately, keeping the exact same viewpoints.
import assert from "node:assert/strict";
import { mkdir,readFile,writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { createCampaign } from "../../../src/campaign.ts";
import { sourceToLonLat } from "../../../src/planet.ts";
import { sourceUnitsPerMetreAt } from "../../../src/physical-scale.ts";
import { LocalRenderFrame } from "../../../src/render-frame.ts";

const [base,out,additional]=process.argv.slice(2);
assert.ok(base&&out,"usage: node .../door-exterior-browser.mjs URL OUTPUT [Kerran home witness JSON]");
const url=new URL(base);assert.equal(url.search,"");
await mkdir(out,{recursive:true});
const inn={name:"kettle",x:-30825.313776469873,z:14947.398455454206,
  dx:-30825.751632405012,dz:14947.204223393548,yaw:-1.6595874013176714};
// Known occupied control from the same Alderwick settlement; this is not a
// claim that the unselected residence in the owner's capture was this home.
const home=additional?JSON.parse(await readFile(additional,"utf8")):
  {name:"lakewell",x:-30832.166712486276,z:14952.220176550894,
    dx:-30831.914153352995,dz:14952.332771091735};
const cases=[inn,home];
const browser=await chromium.launch({executablePath:process.env.ADVISOR_CHROMIUM_PATH,
  args:["--no-sandbox","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
try {
  const page=await browser.newPage({viewport:{width:1260,height:900},deviceScaleFactor:1}),errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("https://fonts.googleapis.com/**",r=>r.fulfill({contentType:"text/css",body:""}));
  await page.addInitScript(c=>{
    localStorage.setItem("advisor.campaign.v1",JSON.stringify(c));
    Date.now=()=>c.createdAtMs+Math.ceil(218623*1000/24);
    Object.defineProperty(navigator,"hardwareConcurrency",{get:()=>4,configurable:true});
  },createCampaign(1791362909000,"ADVISOR-0126-KERRAN"));
  const wait=(fn,args,timeout=90000)=>page.waitForFunction(fn,args,{timeout,polling:250});
  const state=()=>page.evaluate(()=>({ ...advisorWorld.inspectionEvidence(),
    locked:document.pointerLockElement?.id??null,backend:advisorWorld.renderer.backend}));
  await page.goto(url.href,{waitUntil:"domcontentloaded",timeout:90000});
  await wait(()=>window.advisorWorld?.state.ready&&document.getElementById("loading")?.classList.contains("done"),null,200000);
  assert.equal(await page.evaluate(()=>advisorWorld.seed),"ADVISOR-0126-KERRAN");
  async function focus(x,z,h){
    const {lat,lon}=sourceToLonLat(x,z);
    await page.evaluate(({lat,lon,h})=>{
      advisorWorld.setEvidenceTick(12);
      advisorWorld.navigation.setFocus(lon,lat);
      advisorWorld.setHalfHeight(h);
    },{lat,lon,h});
  }
  async function captureFootings(row, x, z, angle){
    await focus(x,z,.18);
    await wait(()=>{const s=advisorWorld.inspectionEvidence();return s.enabled&&s.tiles>=9&&s.indexed===s.tiles;});
    const target=await page.evaluate(()=>[[.53,.44],[.50,.6],[.65,.58],[.29,.6]]
      .map(([x,y])=>[Math.round(innerWidth*x),Math.round(innerHeight*y)])
      .find(([x,y])=>document.elementFromPoint(x,y)?.id==="world"));
    assert.ok(target);
    await page.mouse.move(...target);
    await page.mouse.wheel(0,-94);
    try { await wait(()=>advisorWorld.inspectionEvidence().projection==="perspective",null,4500); }
    catch {
      await page.mouse.click(...target);
      await wait(()=>advisorWorld.inspectionEvidence().projection==="perspective",null,15000);
    }
    const a=await state();assert.equal(a.locked,"world");
    const f=new LocalRenderFrame(a.source.x,a.source.z),aim=f.sourceToRender(row.dx,row.dz);
    const yaw=Math.atan2(aim.x,-aim.z);
    const diff=Math.atan2(Math.sin(yaw-a.pose.yaw),Math.cos(yaw-a.pose.yaw));
    // Apply the same mouse-look handler that drives normal FPS navigation;
    // move no actor or camera directly, and keep normal projection/collision.
    await page.evaluate(change=>{
      let ticks=Math.round(change/.0022);
      while(ticks){
        const dx=Math.max(-90,Math.min(90,ticks));ticks-=dx;
        document.dispatchEvent(new MouseEvent("mousemove",{movementX:dx,movementY:0,bubbles:true}));
      }
    },diff);
    await wait(yaw=>{
      const v=advisorWorld.inspectionEvidence();
      return v.coherent&&Math.abs(Math.sin((v.pose?.yaw??10)-yaw))<.01;
    },yaw);
    const observed=await state();
    await page.screenshot({path:out+"/"+row.name+"-"+angle+".png",timeout:70000});
    await page.keyboard.press("Escape");
    await wait(()=>!document.pointerLockElement&&advisorWorld.inspectionEvidence().projection==="orthographic",null,15000);
    return observed;
  }
  const results=[];
  for(const row of cases){
    await focus(row.x,row.z,.83);
    await wait(()=>advisorWorld.state.settled&&advisorWorld.inspectionEvidence().coherent,null,160000);
    await page.screenshot({path:out+"/"+row.name+"-top-down.png",timeout:70000});
    const {x:mx,z:mz}=sourceUnitsPerMetreAt(row.dz);
    const east=(row.dx-row.x)/mx,south=(row.dz-row.z)/mz,d=Math.hypot(east,south),
      yaw=row.yaw??Math.atan2(east,south),nx=Math.sin(yaw),nz=Math.cos(yaw);
    assert.ok(d>0);
    for(const [angle,side] of [["front",0],["left",-1.8],["right",1.8]]){
      const standoff=row===inn?3.4:2.15;
      const x=row.dx+(nx*standoff+nz*side)*mx,z=row.dz+(nz*standoff-nx*side)*mz;
      results.push({name:row.name,angle,observed:await captureFootings(row,x,z,angle)});
    }
  }
  assert.deepEqual(errors,[]);
  await writeFile(out+"/door-views.json",JSON.stringify({entry:url.href,results},null,2)+"\n");
}finally{await browser.close();}
