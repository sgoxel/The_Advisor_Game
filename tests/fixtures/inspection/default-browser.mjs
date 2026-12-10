import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {chromium,devices} from "playwright";
const campaign=JSON.parse(await readFile(new URL("../wolf-normal-entry/production-campaign.json",import.meta.url),"utf8"));
const base=process.argv[2]??"http://127.0.0.1:4424";
const browser=await chromium.launch({executablePath:process.env.ADVISOR_CHROMIUM_PATH,
  args:["--no-sandbox","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
const snapshots=[];
try{
  for(const [mode,options] of [
    ["desktop-without-pointer-lock",{viewport:{width:1000,height:700}}],
    ["mobile-default",devices["Pixel 7"]],
  ]){
    const ctx=await browser.newContext(options);
    try{
      const page=await ctx.newPage(),errors=[];
      await page.route("https://fonts.googleapis.com/**",r=>r.fulfill({contentType:"text/css",body:""}));
      page.on("pageerror",e=>errors.push(e.message));
      await page.addInitScript(({c, mode})=>{
        if (mode === "desktop-without-pointer-lock") Object.defineProperty(HTMLCanvasElement.prototype,"requestPointerLock",{value:undefined,configurable:true});
        localStorage.setItem("advisor.campaign.v1",JSON.stringify(c));
        Object.defineProperty(navigator,"hardwareConcurrency",{get:()=>4,configurable:true});
        Date.now=()=>c.createdAtMs+Math.ceil(218623*1000/24);
      },{c:campaign.campaign,mode});
      const entry = new URL(base);
      assert.equal(entry.search, "");
      await page.goto(entry.href,{waitUntil:"domcontentloaded",timeout:90000});
      await page.waitForFunction(()=>window.advisorWorld?.state.ready&&document.getElementById("loading")?.classList.contains("done"),
        null,{timeout:220000,polling:500});
      await page.evaluate(()=>advisorWorld.setHalfHeight(.18));
      const target=await page.evaluate(()=>{
        for(const [rx,ry] of [[.51,.44],[.55,.51],[.66,.51],[.3,.6],[.73,.7]])
          if(document.elementFromPoint(innerWidth*rx,innerHeight*ry)?.id==="world")return {x:innerWidth*rx,y:innerHeight*ry};
        return null;
      });
      assert(target);
      const beforeFov=await page.evaluate(()=>advisorWorld.inspectionEvidence().fovDeg);
      await page.mouse.move(target.x,target.y);
      await page.mouse.wheel(0,-94);
      await page.waitForTimeout(750);
      const observed=await page.evaluate(()=>({
        ...advisorWorld.inspectionEvidence(),
        pointer:document.pointerLockElement?.id??null,
        fineHover:matchMedia("(pointer:fine) and (hover:hover)").matches
      }));
      assert.equal(observed.fineHover,mode==="desktop-without-pointer-lock");
      assert.equal(observed.enabled,false);
      assert.equal(observed.map.halfHeight,.18);
      assert.equal(observed.projection,"orthographic");
      assert.equal(observed.fovDeg,beforeFov);
      assert.equal(observed.verticalFovDeg,null);
      assert.equal(observed.pointer,null);
      assert.equal(observed.tiles,0);
      assert.deepEqual(errors,[]);
      snapshots.push({variant:mode,...observed});
      console.log(JSON.stringify({variant:mode,...observed}));
    }finally{await ctx.close();}
  }
  assert.equal(snapshots.length,2);
}finally{await browser.close();}
