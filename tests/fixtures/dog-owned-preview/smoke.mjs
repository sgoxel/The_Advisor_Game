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
  const b=await capture("step","out","hero",1,.125);
  const c=await capture("sniff","sniff","hero",-1);
  const d=await capture("return","back","hero");
  const h=await capture("home","returned","hero",-1);
  const close=await capture("close","out","close");
  const wide=await capture("wide","out","wide"), far=await evalDog("out","far"), revisit=await evalDog("out","hero");
  assert.equal(a.device,"webgl2");assert.equal(a.nativeTiles,9);assert.equal(a.surveyBytes,a.warmSurveyBytes);assert.ok(a.surveyBytes>0&&a.surveyBytes<9*256*1024); assert.ok(a.laneM>5.5&&a.laneM<5.6);
  assert.equal(a.visible.length,1);assert.equal(a.drawBatches,1);
  assert.ok(close.triangles<a.triangles&&close.triangles>0);
  assert.equal(a.state.action,"outbound");assert.equal(b.state.action,"outbound");assert.notEqual(a.visible[0].pose,b.visible[0].pose);
  assert.equal(c.state.action,"sniff");assert.equal(d.state.action,"returning");assert.equal(h.state.action,"home");
  const yawGap=Math.abs(a.visible[0].yaw-d.visible[0].yaw); assert.ok(Math.abs(180-yawGap)<.08,yawGap);
  assert.equal(wide.visible.length,0);assert.equal(wide.drawBatches,0);assert.equal(far.visible.length,0);
  assert.deepEqual(wide.state,a.state);assert.deepEqual(close.state,a.state);assert.deepEqual(revisit,a);
  const sameStep=await evalDog("out","hero",1,.125);
  assert.deepEqual(sameStep,b);
  const fractions=await p.evaluate(()=>Array.from({length:16},(_,i)=>window.showOwnedDog("out","hero",1,i/16)));
  const travel=fractions.map(row=>row.visible[0].travelM);
  const maxSampleStepM=Math.max(...travel.slice(1).map((v,i)=>v-travel[i]));
  assert.ok(maxSampleStepM>.06&&maxSampleStepM<.08);
  assert.ok(new Set(fractions.map(row=>row.visible[0].pose)).size>=6);
  console.log(JSON.stringify({maxSampleStepM,distinctPoses:new Set(fractions.map(row=>row.visible[0].pose)).size}));
  const contactFrames=[a,b,c,d,h,close,...fractions];
  let soleSamples=0,maxSupportErrorM=0,maxBaseErrorM=0,raisedSamples=0;
  for(const frame of contactFrames){
    assert.equal(frame.contact.length,4);
    for(const paw of frame.contact){
      assert.equal(paw.sole.length,5);
      for(const sole of paw.sole){
        assert.notEqual(sole.baseGapM,null,JSON.stringify(sole));
        assert.notEqual(sole.renderedGapM,null,JSON.stringify(sole));
        const rise=Math.max(0,sole.structureAboveBaseM??0,sole.detailAboveBaseM??0,sole.closeDetailAboveBaseM??0);
        if(rise>0)raisedSamples++;
        const error=Math.abs(sole.renderedGapM-rise-paw.modelLiftM);
        maxSupportErrorM=Math.max(maxSupportErrorM,error);
        maxBaseErrorM=Math.max(maxBaseErrorM,Math.abs(sole.baseGapM-paw.modelLiftM));
        soleSamples++;
      }
    }
  }
  assert.equal(soleSamples,440);
  assert.ok(maxBaseErrorM<.006, `Base terrain support error ${maxBaseErrorM} m`);
  console.log(JSON.stringify({soleSamples,maxSupportErrorM,maxBaseErrorM,raisedSamples}));
  assert.equal(raisedSamples,soleSamples,"native raised path, not bare-ground fallback");
  assert.ok(maxSupportErrorM<.006, `Visible support error ${maxSupportErrorM} m`);
  await p.reload({waitUntil:"domcontentloaded"});
  await p.waitForFunction(()=>typeof window.showOwnedDog==="function",{},{timeout:120000});
  assert.deepEqual(await evalDog("out","hero"),a);
  assert.deepEqual(errors,[]);
  assert.ok(assets.size>=9,JSON.stringify([...assets]));
  console.log(JSON.stringify({pass:true,assets:[...assets],wideAndDistanceOmitDraw:true,reloadSame:true}));
}finally{await browser.close();}
