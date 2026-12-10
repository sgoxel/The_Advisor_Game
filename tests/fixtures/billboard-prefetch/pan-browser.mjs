import assert from "node:assert/strict";
import {mkdir,writeFile,readFile} from "node:fs/promises";
import {chromium} from "playwright";
import {createCampaign} from "../../../src/campaign.ts";
import {sourceToLonLat} from "../../../src/planet.ts";
const [url,out,mode,reference]=process.argv.slice(2);
assert(url&&out&&["candidate","baseline"].includes(mode));
await mkdir(out,{recursive:true});
const b=await chromium.launch({executablePath:process.env.ADVISOR_CHROMIUM_PATH,
 args:["--no-sandbox","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
try{
 const page=await b.newPage({viewport:{width:960,height:660}});
 const errors=[];
 page.on("pageerror",e=>errors.push(e.message));
 await page.route("https://fonts.googleapis.com/**",route=>route.fulfill({contentType:"text/css",body:""}));
 await page.addInitScript(c=>{
   localStorage.setItem("advisor.campaign.v1",JSON.stringify(c));
   Date.now=()=>c.createdAtMs+Math.ceil(218623*1000/24);
   Object.defineProperty(navigator,"hardwareConcurrency",{get:()=>4,configurable:true});
 },createCampaign(1791362909000,"ADVISOR-0126-KERRAN"));
 await page.goto(url+"?renderer=webgl2",{waitUntil:"domcontentloaded"});
 const wait=(fn,arg)=>page.waitForFunction(fn,arg,{timeout:250000,polling:200});
 await wait(()=>window.advisorWorld?.state.ready&&document.getElementById("loading")?.classList.contains("done"));
 assert.equal(await page.evaluate(()=>advisorWorld.renderer.backend),"webgl2");
 const pin={lon:-42.31341*Math.PI/180,lat:-20.67652*Math.PI/180};
 const focus=p=>page.evaluate(({lon,lat})=>advisorWorld.navigation.setFocus(lon,lat),p);
 await page.evaluate(()=>{advisorWorld.setEvidenceTick(12);advisorWorld.setEvidenceRenderScale(1);});
 await focus(pin);
 await page.selectOption("#map-scale","0.2");
 // The scene batches diagnostic is a cumulative rebuild counter, not active tiles.
 const settled=()=>{const s=advisorWorld.state,r=advisorWorld.groundBillboards();
   return s.ready&&s.settled&&s.pending===0&&r?.count>0&&r.draws===1&&r.expected===r.tiles;};
 await wait(settled);
 if(mode==="candidate")await wait(()=>advisorWorld.groundBillboards().warmReady>=3);
 const initial=await page.evaluate(()=>({plants:advisorWorld.groundBillboards(),focus:advisorWorld.state.navigation.focus}));
 assert.equal(initial.plants.draws,1);
 console.log(JSON.stringify({phase:"camera-ready",mode,cards:initial.plants.count,warm:initial.plants.warmReady??0}));
 let target;
 if(mode==="candidate"){
   const tile=initial.plants.preparedNeighbours[0];
   assert(tile&&!initial.plants.presentedSerials.includes(tile.serial));
   target={tile,position:sourceToLonLat(tile.x,tile.z)};
 }else target=JSON.parse(await readFile(reference,"utf8")).target;
 await writeFile(out+"/start.json",JSON.stringify({mode,initial,target},null,2)+"\n");
 await page.screenshot({path:out+"/01-settled.png",timeout:90000});
 const steps=await page.evaluate(async ({from,to,id})=>{
   const frames=[]; let frame=0;
   for(let i=1;i<=24;i++){
     advisorWorld.navigation.setFocus(from.lon+(to.lon-from.lon)*i/24,from.lat+(to.lat-from.lat)*i/24);
     await new Promise(r=>requestAnimationFrame(r));
     const b=advisorWorld.groundBillboards();frames.push({frame:++frame,expected:b.expected,count:b.count,batches:b.batches,
       draw:b.draws,promoted:b.promoted??0,ready:b.tiles,hasTarget:b.presentedSerials?.includes(id)??false});
   }
   return frames;
 },{from:initial.focus,to:target.position,id:target.tile.serial});
 await writeFile(out+"/pan-timeline.json",JSON.stringify({mode,initial,target,steps},null,2)+"\n");
 console.log(JSON.stringify({phase:"pan-complete",mode,worstGap:Math.max(...steps.map(x=>x.expected-x.ready)),
   targetSeen:steps.some(x=>x.hasTarget),promoted:Math.max(...steps.map(x=>x.promoted))}));
 // Await a usable visible scene, not the completion of new low-priority offscreen work.
 try{await wait(()=>{const r=advisorWorld.groundBillboards();return r?.draws===1&&r.expected>0&&r.expected===r.tiles;});}
 catch(error){
   const observed=await page.evaluate(()=>({plants:advisorWorld.groundBillboards(),nav:advisorWorld.state.navigation.focus,
     terrainPending:advisorWorld.state.pending,settled:advisorWorld.state.settled,shadow:advisorWorld.state.handoff}));
   await writeFile(out+"/destination-timeout.json",JSON.stringify({mode,target,observed,errors},null,2)+"\n");
   throw error;
 }
 const final=await page.evaluate(()=>({plants:advisorWorld.groundBillboards(),memory:advisorWorld.state.performance.combinedResourceBytesEstimated}));
 assert.equal(final.plants.draws,1);
 if(mode==="candidate")assert(final.plants.promoted>initial.plants.promoted,"warm results reused on camera movement");
 await page.screenshot({path:out+"/02-pan-end.png",timeout:90000});
 await focus(pin);
 await wait(settled);
 assert.deepEqual(errors,[]);
 await writeFile(out+"/evidence.json",JSON.stringify({mode,initial,target,steps,final,errors},null,2)+"\n");
 console.log(JSON.stringify({mode,target,initialWarm:initial.plants.warmReady??0,promoted:final.plants.promoted??0,worstGap:Math.max(...steps.map(x=>x.expected-x.ready)),draw:final.plants.draws}));
}finally{await b.close();}
