import assert from "node:assert/strict";
import {readFile,mkdir,writeFile} from "node:fs/promises";
import {chromium} from "playwright";
import {LocalRenderFrame} from "../../../src/render-frame.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE} from "../../../src/planet.ts";
const entry=new URL(process.argv[2]??"http://127.0.0.1:4487/");
assert.equal(entry.search,"");
const out=process.argv[3];if(out)await mkdir(out,{recursive:true});
const campaign=JSON.parse(await readFile(new URL("../wolf-normal-entry/production-campaign.json",import.meta.url),"utf8")).campaign;
const routes=[
  ["pavement-road",[-48947.46873618701,11612.119915845878],[-48947.43545924153,11611.874623417745]],
  ["road-road",[-48947.123100691104,11611.916998710494],[-48946.95464378686,11611.939851968787]],
  ["road-grass",[-48947.357,11611.942],[-48947.357,11612.257]],
];
const b=await chromium.launch({executablePath:process.env.ADVISOR_CHROMIUM_PATH,args:[
  "--no-sandbox","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
try{
  const page=await b.newPage({viewport:{width:1000,height:700}}),errors=[],results=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.route("https://fonts.googleapis.com/**",r=>r.fulfill({contentType:"text/css",body:""}));
  await page.addInitScript(c=>{
    localStorage.setItem("advisor.campaign.v1",JSON.stringify(c));
    Object.defineProperty(navigator,"hardwareConcurrency",{get:()=>4,configurable:true});
    Date.now=()=>c.createdAtMs+Math.ceil(218623*1000/24);
  },campaign);
  await page.goto(entry.href,{waitUntil:"domcontentloaded",timeout:90000});
  const wait=(fn,arg=null,timeout=120000)=>page.waitForFunction(fn,arg,{timeout,polling:200});
  await wait(()=>window.advisorWorld?.state.ready&&document.getElementById("loading")?.classList.contains("done"));
  const state=()=>page.evaluate(()=>({...advisorWorld.inspectionEvidence(),
    pointer:document.pointerLockElement?.id??null,backend:advisorWorld.renderer.backend}));
  const journal=await page.evaluate(()=>advisorWorld.campaignJournal());
  // Run a route alone to match controlled witness evidence against a fresh
  // ordinary game. The default also exercises repeated map re-entry.
  const selected=process.env.ADVISOR_JOIN_ROUTE;
  const cases=routes.filter(row=>!selected||row[0]===selected);
  assert.ok(cases.length>0,"unknown ground route selection");
  for(const [name,a,z] of cases){
    await page.evaluate(([x,z])=>{
      const factor=Math.PI*2/262144;
      advisorWorld.navigation.setFocus(x*factor,-z*factor);
      advisorWorld.setHalfHeight(.18);
      advisorWorld.setEvidenceTick(12);
    },a);
    await wait(([x,z])=>{const e=advisorWorld.inspectionEvidence();return e.coherent&&
      e.tiles>=9&&e.indexed===e.tiles&&Math.hypot(e.map.x-x,e.map.z-z)<.00001;},a);
    const target=await page.evaluate(()=>{
      const picks=[[510,332],[520,390],[560,465],[360,480],[680,460],[760,488]];
      return picks.find(([x,y])=>document.elementFromPoint(x,y)?.id==="world");
    });
    assert.ok(target);
    console.log("ground route map",JSON.stringify({name,target,before:await state()}));
    await page.mouse.move(...target);
    await page.mouse.wheel(0,-94);
    let locked=false;
    for(let attempt=0;attempt<6;attempt++){
      try{
        await wait(()=>advisorWorld.inspectionEvidence().projection==="perspective"&&
          document.pointerLockElement?.id==="world",null,4800);
        locked=true;break;
      }catch{
        const s=await state(),hint=await page.locator("#inspection-hint").textContent();
        console.log("ground route entry attempt",JSON.stringify({name,attempt,hint,s}));
        if(s.armed)await page.mouse.click(...target);
        else if(s.mode==="map")await page.mouse.wheel(0,-94);
      }
    }
    assert.ok(locked,`failed to enter ground fixture at ${name}`);
    // Chrome can emit an asynchronous pointer-lock recenter event. Do not
    // steer the diagnostic route before normal game input has settled.
    await wait(()=>advisorWorld.inspectionEvidence().coherent,null,80000);
    await page.waitForTimeout(800);
    const pre=await state();assert.equal(pre.pointer,"world");
    assert.ok(Math.hypot(pre.pose.feet.x,pre.pose.feet.z)<1e-7,"must begin at the controlled footing, not a fallback");
    const f=new LocalRenderFrame(...a),dest=f.sourceToRender(...z),x=dest.x*SCALE,y=dest.z*SCALE,
      length=Math.hypot(x,y),desired=Math.atan2(x,-y),delta=Math.atan2(Math.sin(desired-pre.pose.yaw),Math.cos(desired-pre.pose.yaw));
    // Exercise the same relative-motion handler as mouse look, then use actual
    // locked document keyboard input for both legs. No pose or collision stub.
    await page.evaluate(change=>{
      let ticks=Math.round(change/.0022);
      while(ticks){
        const dx=Math.max(-90,Math.min(90,ticks));ticks-=dx;
        document.dispatchEvent(new MouseEvent("mousemove",{movementX:dx,movementY:0,bubbles:true}));
      }
    },delta);
    await page.waitForTimeout(400);
    const aimed=await state(),angle=v=>Math.abs(Math.atan2(Math.sin(v-desired),Math.cos(v-desired)));
    assert.ok(angle(aimed.pose.yaw)<.008,"fixture heading must settle before judging lateral physics");
    console.log("ground route heading",JSON.stringify({name,actual:aimed.pose.yaw,desired}));
    for(const [key,goal,direction] of [["KeyW",length-.12,"out"],["KeyS",.20,"back"]]){
      await page.keyboard.down(key);
      try {
        await wait(({x,y,length,goal,direction})=>{
          const {feet}=advisorWorld.inspectionEvidence().pose;
          const progress=(feet.x*x+feet.z*y)/length;
          return direction==="out"?progress>=goal:progress<=goal;
        },{x,y,length,goal,direction},35000);
      } catch(error) {
        console.error("ground live stall",JSON.stringify({name,direction,goal,at:await state(),errors}));
        throw error;
      } finally { await page.keyboard.up(key); }
      const s=await state(),pos=s.pose.feet,cross=Math.abs(pos.x*y-pos.z*x)/length;
      assert.ok(angle(s.pose.yaw)<.008,"the test heading must remain stable through the crossing");
      assert.ok(cross<.10,`the ground swap must not throw the capsule off the crossing: ${name} / ${direction} / ${cross} m`);
      assert.equal(s.pointer,"world");
      results.push({name,direction,source:s.source,progressM:(pos.x*x+pos.z*y)/length,lateralM:cross,backend:s.backend});
      if(out&&direction==="out")await page.screenshot({path:`${out}/${name}.png`,timeout:50000});
    }
    await page.keyboard.press("Escape");
    await wait(()=>!document.pointerLockElement&&advisorWorld.inspectionEvidence().projection==="orthographic",null,15000);
    console.log(JSON.stringify(results.slice(-2)));
  }
  assert.deepEqual(await page.evaluate(()=>advisorWorld.campaignJournal()),journal);
  assert.deepEqual(errors,[]);
  if(out)await writeFile(out+"/evidence.json",JSON.stringify({entry:entry.href,results,errors},null,2));
}finally{await b.close();}
