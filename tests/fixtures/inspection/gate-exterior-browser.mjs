// Before/after positions for the two rotated Kerran Alderwick gates. Use
// ordinary entry and the same mouse-look input as normal desktop inspection.
import assert from "node:assert/strict";
import { mkdir,writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { createCampaign } from "../../../src/campaign.ts";
import { sourceToLonLat } from "../../../src/planet.ts";
import { sourceUnitsPerMetreAt } from "../../../src/physical-scale.ts";
import { LocalRenderFrame } from "../../../src/render-frame.ts";
const [base,out]=process.argv.slice(2);assert.ok(base&&out);
const url=new URL(base);assert.equal(url.search,"");
const gates=[
  { prefix:"alderwick-sw",x:-30830.219859436856,z:14964.133839779794,yaw:-.4164549356512708 },
  { prefix:"alderwick-se",x:-30817.05084108738,z:14962.445961397949,yaw:.5860930921558183 },
];
await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.ADVISOR_CHROMIUM_PATH,
  args:["--no-sandbox","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
try{
  const page=await browser.newPage({viewport:{width:1260,height:900},deviceScaleFactor:1}),errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("https://fonts.googleapis.com/**",r=>r.fulfill({contentType:"text/css",body:""}));
  await page.addInitScript(c=>{
    localStorage.setItem("advisor.campaign.v1",JSON.stringify(c));
    Date.now=()=>c.createdAtMs+Math.ceil(218623*1000/24);
    Object.defineProperty(navigator,"hardwareConcurrency",{get:()=>4,configurable:true});
  },createCampaign(1791362909000,"ADVISOR-0126-KERRAN"));
  const wait=(fn,args,timeout=95000)=>page.waitForFunction(fn,args,{timeout,polling:250});
  const state=()=>page.evaluate(()=>({...advisorWorld.inspectionEvidence(),locked:document.pointerLockElement?.id??null,
    backend:advisorWorld.renderer.backend}));
  const focus=async (x,z,h)=>{
    const {lat,lon}=sourceToLonLat(x,z);
    await page.evaluate(({lon,lat,h})=>{
      advisorWorld.setEvidenceTick(12);
      advisorWorld.navigation.setFocus(lon,lat);
      advisorWorld.setHalfHeight(h);
    },{lon,lat,h});
  };
  await page.goto(url.href,{waitUntil:"domcontentloaded",timeout:90000});
  await wait(()=>window.advisorWorld?.state.ready&&document.getElementById("loading")?.classList.contains("done"),null,220000);
  assert.equal(await page.evaluate(()=>advisorWorld.seed),"ADVISOR-0126-KERRAN");
  const poses=[];
  for(const g of gates){
    await focus(g.x,g.z,.83);
    await wait(()=>advisorWorld.state.settled&&advisorWorld.inspectionEvidence().coherent,null,160000);
    await page.screenshot({path:out+"/"+g.prefix+"-top-down.png",timeout:60000});
    const m=sourceUnitsPerMetreAt(g.z);
    // Look from outside, rear-inward, and one oblique approach. No gate,
    // collision, camera-pose or legal-route data are overridden.
    for(const [name,sx,sz] of [["approach-left",-3.1,7.2],["approach-right",3.1,7.2],["inside",0,-6.5]]){
      const x=g.x+(sx*Math.cos(g.yaw)+sz*Math.sin(g.yaw))*m.x,
        z=g.z+(-sx*Math.sin(g.yaw)+sz*Math.cos(g.yaw))*m.z;
      await focus(x,z,.18);
      await wait(()=>{const p=advisorWorld.inspectionEvidence();return p.enabled&&p.tiles>=9&&p.indexed===p.tiles;});
      const target=await page.evaluate(()=>[[.53,.44],[.50,.6],[.65,.58],[.29,.6]]
        .map(([x,y])=>[Math.round(innerWidth*x),Math.round(innerHeight*y)])
        .find(([x,y])=>document.elementFromPoint(x,y)?.id==="world"));
      assert.ok(target);
      await page.mouse.move(...target);
      await page.mouse.wheel(0,-94);
      try{await wait(()=>advisorWorld.inspectionEvidence().projection==="perspective",null,4000);}
      catch{
        await page.mouse.click(...target);
        await wait(()=>advisorWorld.inspectionEvidence().projection==="perspective",null,14000);
      }
      const p=await state();assert.equal(p.locked,"world");
      const f=new LocalRenderFrame(p.source.x,p.source.z),toward=f.sourceToRender(g.x,g.z), yaw=Math.atan2(toward.x,-toward.z),
        turn=Math.atan2(Math.sin(yaw-p.pose.yaw),Math.cos(yaw-p.pose.yaw));
      await page.evaluate(turn=>{
        let ticks=Math.round(turn/.0022);
        while(ticks){const dx=Math.max(-90,Math.min(90,ticks));ticks-=dx;
          document.dispatchEvent(new MouseEvent("mousemove",{movementX:dx,movementY:0,bubbles:true}));}
      },turn);
      await wait(y=>{
        const o=advisorWorld.inspectionEvidence();
        return o.coherent&&Math.abs(Math.sin((o.pose?.yaw??1)-y))<.01;
      },yaw);
      poses.push({gate:g.prefix,name,observed:await state()});
      await page.screenshot({path:out+"/"+g.prefix+"-"+name+".png",timeout:70000});
      await page.keyboard.press("Escape");
      await wait(()=>!document.pointerLockElement&&advisorWorld.inspectionEvidence().projection==="orthographic",null,16000);
    }
  }
  assert.deepEqual(errors,[]);
  await writeFile(out+"/gate-views.json",JSON.stringify({entry:url.href,poses},null,2)+"\n");
}finally{await browser.close();}
