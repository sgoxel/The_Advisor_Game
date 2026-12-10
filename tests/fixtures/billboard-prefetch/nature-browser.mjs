import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import {chromium} from "playwright";
import {createCampaign} from "../../../src/campaign.ts";
const [url,out]=process.argv.slice(2);
assert(url&&out);await mkdir(out,{recursive:true});
const b=await chromium.launch({executablePath:process.env.ADVISOR_CHROMIUM_PATH,
 args:["--no-sandbox","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
try{
 const p=await b.newPage({viewport:{width:960,height:660}}),errors=[];
 p.on("pageerror",e=>errors.push(e.message));
 await p.route("https://fonts.googleapis.com/**",r=>r.fulfill({contentType:"text/css",body:""}));
 await p.addInitScript(c=>{
   localStorage.setItem("advisor.campaign.v1",JSON.stringify(c));
   Date.now=()=>c.createdAtMs+Math.ceil(218623*1000/24);
   Object.defineProperty(navigator,"hardwareConcurrency",{get:()=>4,configurable:true});
 },createCampaign(1791362909000,"ADVISOR-0126-KERRAN"));
 const w=(fn,arg=null,ms=250000)=>p.waitForFunction(fn,arg,{timeout:ms,polling:200});
 const state=()=>p.evaluate(()=>({plant:advisorWorld.groundBillboards(),scene:advisorWorld.state.performance.combinedResourceBytesEstimated,
   limit:advisorWorld.state.performance.memoryCeilingBytes,focus:advisorWorld.state.navigation.focus}));
 await p.goto(url+"?renderer=webgl2",{waitUntil:"domcontentloaded"});
 await w(()=>window.advisorWorld?.state.ready&&document.querySelector("#loading")?.classList.contains("done"));
 assert.equal(await p.evaluate(()=>advisorWorld.renderer.backend),"webgl2");
 await p.evaluate(()=>{advisorWorld.setEvidenceTick(12);advisorWorld.setEvidenceRenderScale(1);
   advisorWorld.navigation.setFocus(-42.31341*Math.PI/180,-20.67652*Math.PI/180);});
 await p.selectOption("#map-scale","0.2");
 const done=()=>{const r=advisorWorld.groundBillboards();return r?.count>0&&r.draws===1&&r.tiles===r.expected;};
 await w(done);
 await p.locator("#dock-layers").click();
 const nature=p.locator("#nature");
 await nature.waitFor({state:"visible"});
 assert.equal(await nature.isChecked(),true);
 const before=await state();
 await nature.uncheck();
 await w(()=>{const s=advisorWorld.groundBillboards();return s?.draws===0&&s.count===0&&s.warmReady===0;},null,10000);
 const off=await state();
 await p.waitForTimeout(3000);
 const offLater=await state();
 assert.equal(offLater.plant.warmDispatched,off.plant.warmDispatched);
 assert.equal(offLater.plant.draws,0);
 await writeFile(out+"/nature-off.json",JSON.stringify({before,off,offLater},null,2)+"\n");
 await nature.check();
 await w(done);
 const after=await state();
 assert.equal(after.plant.count,before.plant.count);
 assert.equal(after.plant.sampled,before.plant.sampled);
 assert.equal(after.plant.draws,1);
 assert.deepEqual(after.focus,before.focus);
 for(const s of [before,off,offLater,after])assert(s.scene<=s.limit);
 assert.deepEqual(errors,[]);
 await p.screenshot({path:out+"/nature-restored.png",timeout:90000});
 await writeFile(out+"/evidence.json",JSON.stringify({before,off,offLater,after,errors},null,2)+"\n");
 console.log(JSON.stringify({before:before.plant.count,off:offLater.plant.count,after:after.plant.count,
   maxEstimatedBytes:Math.max(...[before,off,offLater,after].map(s=>s.scene)),draws:after.plant.draws}));
}finally{await b.close();}
