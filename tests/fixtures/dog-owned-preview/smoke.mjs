import assert from "node:assert/strict";
import {mkdir} from "node:fs/promises";
import {join} from "node:path";
import {chromium} from "@playwright/test";

const base=process.env.DOG_PREVIEW_URL??"http://127.0.0.1:5173";
const folder=process.env.DOG_PREVIEW_OUTPUT??"test-results/dog-owned-preview";
await mkdir(folder,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
  args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
try{
  const p=await browser.newPage({viewport:{width:1120,height:720}}), errors=[], assets=new Set();
  p.on("pageerror",e=>{errors.push(e.message);console.error(e.message);});
  p.on("response",r=>{if(r.ok()&&r.url().includes(".glb")) assets.add(new URL(r.url()).pathname);});
  await p.goto(base+"/tests/fixtures/dog-owned-preview/",{waitUntil:"domcontentloaded"});
  await p.waitForFunction(()=>typeof window.showOwnedDog==="function",{},{timeout:120000});
  const evalDog=(...args)=>p.evaluate(args=>window.showOwnedDog(...args),args);
  const capture=async (name,...args)=>{
    const facts=await evalDog(...args);
    await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    await p.screenshot({path:join(folder,name+".png")});
    console.log(JSON.stringify({name,...facts}));return facts;
  };
  const a=await capture("hero","out","hero");
  const b=await capture("step","step","hero");
  const c=await capture("sniff","sniff","hero",-1);
  const d=await capture("return","back","hero");
  const h=await capture("home","returned","hero",-1);
  const close=await capture("close","out","close");
  const wide=await capture("wide","out","wide"), far=await evalDog("out","far"), revisit=await evalDog("out","hero");
  assert.equal(a.device,"webgl2");assert.equal(a.nativeTiles,9); assert.ok(a.laneM>5.5&&a.laneM<5.6);
  assert.equal(a.visible.length,1);assert.equal(a.drawBatches,1);
  assert.ok(close.triangles<a.triangles&&close.triangles>0);
  assert.equal(a.state.action,"outbound");assert.equal(b.state.action,"outbound");assert.notEqual(a.visible[0].pose,b.visible[0].pose);
  assert.equal(c.state.action,"sniff");assert.equal(d.state.action,"returning");assert.equal(h.state.action,"home");
  const yawGap=Math.abs(a.visible[0].yaw-d.visible[0].yaw); assert.ok(Math.abs(180-yawGap)<.08,yawGap);
  assert.equal(wide.visible.length,0);assert.equal(wide.drawBatches,0);assert.equal(far.visible.length,0);
  assert.deepEqual(wide.state,a.state);assert.deepEqual(close.state,a.state);assert.deepEqual(revisit,a);
  for(const frame of [a,b,c,d,h,close]) for(const paw of frame.contact){
    assert.notEqual(paw.actualGapM,null);assert.ok(Math.abs(paw.actualGapM-paw.modelLiftM)<.006,JSON.stringify(paw));
  }
  await p.reload({waitUntil:"domcontentloaded"});
  await p.waitForFunction(()=>typeof window.showOwnedDog==="function",{},{timeout:120000});
  assert.deepEqual(await evalDog("out","hero"),a);
  assert.deepEqual(errors,[]);
  assert.ok(assets.size>=9,JSON.stringify([...assets]));
  console.log(JSON.stringify({pass:true,assets:[...assets],wideAndDistanceOmitDraw:true,reloadSame:true}));
}finally{await browser.close();}
