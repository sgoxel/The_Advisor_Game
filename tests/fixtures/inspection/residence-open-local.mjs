import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import {chromium,devices} from "playwright";
import {createCampaign} from "../../../src/campaign.ts";
import {sourceToLonLat} from "../../../src/planet.ts";
import {sourceUnitsPerMetreAt} from "../../../src/physical-scale.ts";
const [base,out,mode]=process.argv.slice(2);
const crate=mode==="millwell-crate";
const debug=mode==="briar-debug",early=mode==="briar-early",touch=mode==="briar-touch"||debug,deny=mode==="briar-denied",briar=mode==="briar"||early||touch||deny;
const actor="ADVISOR-0126-KERRAN/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/0/VILLAGE/0/RESIDENT/"+(deny||debug?52:briar?27:1);
assert(base&&out);
const u=new URL(base); assert.equal(u.hostname,"127.0.0.1");
assert.equal(u.search,"","test the ordinary local URL without parameters");
await mkdir(out,{recursive:true});
const seed="ADVISOR-0126-KERRAN",campaign=createCampaign(1791362909000,seed);
const focus=briar?sourceToLonLat(-30830.681277710733,14955.112046167415):sourceToLonLat(-30818.430299504722,14953.6824095376);
const briarYaw=1.1927970789189137;
const briarMetric=sourceUnitsPerMetreAt(14955.112046167415);
const browser=await chromium.launch({executablePath:process.env.ADVISOR_CHROMIUM_PATH,args:["--enable-webgl","--ignore-gpu-blocklist",...(crate?["--use-angle=swiftshader","--enable-unsafe-swiftshader"]:[])]});
const report={stage:"boot",seed,errors:[],console:[]};
const context=await browser.newContext(touch?{...devices["Pixel 7"],viewport:{width:412,height:839}}:
  {viewport:{width:1200,height:800},deviceScaleFactor:1});
const page=await context.newPage();
const device=touch?await context.newCDPSession(page):null;
try{
 page.on("pageerror",e=>report.errors.push(e.message));
 page.on("console",e=>{if(["error","warning"].includes(e.type())&&report.console.length<30)report.console.push(e.text().slice(0,600));});
 await page.route("https://fonts.googleapis.com/**",r=>r.fulfill({contentType:"text/css",body:""}));
 await page.addInitScript(({c,touch,actor})=>{
  localStorage.setItem("advisor.campaign.v1",JSON.stringify(c));
  localStorage.setItem("advisor.protagonist.v1",actor);
  Object.defineProperty(navigator,"hardwareConcurrency",{get:()=>4,configurable:true});
  Date.now=()=>c.createdAtMs+Math.ceil(218623*1000/24);
  if(touch)Object.defineProperty(HTMLCanvasElement.prototype,"requestPointerLock",{configurable:true,value(){
    window.__touchLockAttempts=(window.__touchLockAttempts??0)+1;
    throw new Error("Touch must not need pointer lock");
  }});
 },{c:campaign,touch,actor});
 if(crate)await page.addInitScript(()=>Object.defineProperty(navigator,'gpu',{value:undefined,configurable:true}));
 const until=(fn,arg=null,timeout=90000)=>page.waitForFunction(fn,arg,{timeout,polling:250});
 await page.goto(u.href,{waitUntil:"domcontentloaded",timeout:50000});
 await until(()=>window.advisorWorld?.state.ready&&document.getElementById("loading")?.classList.contains("done"),null,210000);
 report.stage="focused";
 report.backend=await page.evaluate(()=>advisorWorld.renderer.backend);
 assert(["webgl2","webgpu"].includes(report.backend),"native renderer required");
 assert.equal(await page.evaluate(()=>advisorWorld.seed),seed);
 await page.evaluate(p=>{advisorWorld.setEvidenceTick(12);advisorWorld.navigation.setFocus(p.lon,p.lat);advisorWorld.setHalfHeight(.18);},focus);
 report.stage="grounded-entry";
 if(touch){
   // Touch only requests local FPS tiles after the ordinary zoom-in action.
   await page.locator("#zoom-in").tap({timeout:16000});
 }else{
 await until(()=>{const s=advisorWorld.inspectionEvidence();return s.tiles>=9&&s.indexed===s.tiles;});
 const m=await page.evaluate(()=>[[610,380],[610,465],[690,500],[540,520],[780,515]].map(([x,y])=>({x,y})).find(p=>document.elementFromPoint(p.x,p.y)?.id==="world"));
 assert(m,"ordinary canvas must be visible");
 report.stage="grounded-entry";
 await page.mouse.move(m.x,m.y);await page.mouse.wheel(0,-94);
 await until(()=>{const s=advisorWorld.inspectionEvidence(); return s.projection==="perspective"||s.armed;},null,20000);
 if(await page.evaluate(()=>advisorWorld.inspectionEvidence().projection!=="perspective")){
   if(briar||crate){
     report.entryAfterZoom=await page.evaluate(()=>advisorWorld.inspectionEvidence().entryCheck);
     await until(()=>{const c=advisorWorld.inspectionEvidence().entryCheck;
       return c?.kind==="unavailable"||(c?.kind==="door"&&c.total>0&&c.missing===0);
     },null,crate?120000:35000);
     report.entryBeforeClick=await page.evaluate(()=>advisorWorld.inspectionEvidence().entryCheck);
     assert.equal(report.entryBeforeClick.kind,"door","the target house must provide its actual door");
   }
   await page.mouse.click(m.x,m.y);
   report.entryAfterClick=await page.evaluate(()=>advisorWorld.inspectionEvidence().entryCheck);
 }
 }
 await until(nativeBriar=>{const s=advisorWorld.inspectionEvidence(),c=s.entryCheck?.candidates;
   return (s.coherent&&s.projection==="perspective"&&s.pose?.grounded)||(nativeBriar&&c?.length&&!c.some(x=>x.accepted));
 },briar,75000);
 if(briar){
   report.entryDecision=await page.evaluate(()=>advisorWorld.inspectionEvidence());
   assert.equal(report.entryDecision.projection,"perspective","the ordinary entry rejected all tested exterior stances");
 }
 const debugPanel=page.locator("#toggle-region-panel"),debugLogTab=page.locator("#region-tab-debug-log");
 const debugSwitch=page.locator("#debug-mode-switch"),debugOutput=page.locator("#debug-log-output");
 if(debug){
   report.stage="debug-off";
   assert.equal(await page.locator("#residence-door-action").isVisible(),false);
   assert.equal((await page.evaluate(()=>advisorWorld.residencePrewarmEvidence())).opened,null);
   await debugPanel.tap();await debugLogTab.tap();
   assert.equal(await debugSwitch.isChecked(),false);
   assert.equal(await debugOutput.isVisible(),false);
   await debugSwitch.tap();
   assert.equal(await debugSwitch.isChecked(),true);
   assert.equal(await debugOutput.isVisible(),true);
   assert.match(await debugOutput.inputValue(),/Loading started/);
   await page.screenshot({path:out+"/debug-mode-popup.png",timeout:35000});
   await debugPanel.tap();
 }
 if(deny){
   report.stage="foreign-home-denied";
   const before=await page.evaluate(()=>advisorWorld.inspectionEvidence());
   assert.equal(before.entryDoor.code.replace(/^.*\/RESIDENCE\//,""),"27");
   await page.keyboard.press("KeyE");
   await until(()=>advisorWorld.residencePrewarmEvidence()?.cameraAccess?.reason==="not-owner",null,5000);
   report.denied=await page.evaluate(()=>advisorWorld.residencePrewarmEvidence());
   assert.equal(report.denied.opened,null);
   assert.equal(report.denied.intentPending,false);
   assert.equal(await page.locator("#residence-door-action").isVisible(),false);
   await page.keyboard.down("KeyW");
   try{await page.waitForTimeout(1100);}
   finally{await page.keyboard.up("KeyW");}
   const after=await page.evaluate(()=>advisorWorld.inspectionEvidence());
   report.deniedWalk={before:before.source,after:after.source,grounded:after.pose?.grounded};
   const dx=before.source.x-before.entryDoor.x,dz=before.source.z-before.entryDoor.z;
   assert((after.source.x-before.entryDoor.x)*dx+(after.source.z-before.entryDoor.z)*dz>0,"closed leaf holds actor outside");
   assert.deepEqual(report.errors,[]);
 }else{
 if(early){
   report.stage="early-door-request";
   report.beforeEarly=await page.evaluate(()=>advisorWorld.residencePrewarmEvidence());
   assert.equal(report.beforeEarly.opened,null);
   await page.keyboard.press("KeyE");
   report.afterEarly=await page.evaluate(()=>advisorWorld.residencePrewarmEvidence());
   assert(report.afterEarly.intentPending,"a single early key must latch the pending intent");
   assert.equal(report.afterEarly.opened,null,"leaf stays shut until the two admitted uploads");
 }
 report.stage="shell-draw";
 await until(()=>Boolean(advisorWorld.residencePrewarmEvidence()?.draw),null,35000);
 report.proof=await page.evaluate(()=>advisorWorld.residencePrewarmEvidence());
 report.native=await page.evaluate(()=>advisorWorld.inspectionEvidence());
 assert.equal(report.proof.draw.id,report.proof.last.id);
 assert(Number.isInteger(report.proof.draw.serial)&&report.proof.draw.bytes>0);
 if(!briar&&!crate)await page.screenshot({path:out+"/door-exterior.png",timeout:35000});
 report.stage="door-action";
 if(!early){
   assert.equal(report.proof.opened,null);
   if(touch){
     const button=page.locator("#residence-door-action");
     await button.waitFor({state:"visible",timeout:15000});
     assert.equal(await button.textContent(),"Open door");
     await page.screenshot({path:out+"/briar-touch-door.png",timeout:35000});
     await button.tap({timeout:15000});
   }else await page.keyboard.press("KeyE");
 }
 await until(()=>Boolean(advisorWorld.residencePrewarmEvidence()?.opened),null,15000);
 report.opened=await page.evaluate(()=>advisorWorld.residencePrewarmEvidence().opened);
 assert.equal(report.opened.id,report.proof.draw.id);
 const access=await page.evaluate(()=>advisorWorld.residencePrewarmEvidence().cameraAccess);
 if(debug)assert.deepEqual(access,{ok:false,reason:"not-owner"},"debug opening does not grant Simulation ownership");
 else {assert.equal(access?.scope,"camera-only");assert.equal(access?.actor,actor);}
 report.access=access;
 assert.equal(report.opened.serial,report.proof.draw.serial);
 assert(report.opened.clippedRoadTriangles>0,"real active structure mesh must contain the clipped overlay");
 if(!briar&&!crate)await page.screenshot({path:out+"/door-open.png",timeout:35000});
 if(briar){
   assert.equal(report.proof.last.storeys,2);
   assert.equal(report.proof.last.stairs,1);
   const door=report.native.entryDoor;
   assert(door&&Math.hypot(door.x+30830.356305075882,door.z-14955.232889148767)<1e-5);
   const sin=Math.sin(briarYaw),cos=Math.cos(briarYaw);
   const sample=()=>page.evaluate(({door,sin,cos,metric})=>{
     const s=advisorWorld.inspectionEvidence(),p=s.source;
     if(!p||!s.pose)return null;
     const east=(p.x-door.x)/metric.x, south=(p.z-door.z)/metric.z;
     return {x:east*cos-south*sin,z:-east*sin-south*cos,y:s.pose.feet.y,grounded:s.pose.grounded,stage:s.projection};
   },{door,sin,cos,metric:briarMetric});
   const start=await sample(),y=start.y;
   report.stairPath=[{label:"outside",...start}];
   const pad=touch?await page.locator('[data-touch-control="move"]').boundingBox():null;
   if(touch)assert(pad,"mobile move stick visible");
   const touchStep=async(key,ms)=>{
     const [dx,dy]={KeyW:[0,-1],KeyS:[0,1],KeyA:[-1,0],KeyD:[1,0]}[key];
     const r=.40*Math.min(pad.width,pad.height);
     const p={id:1,x:Math.round(pad.x+pad.width*.5+r*dx),y:Math.round(pad.y+pad.height*.5+r*dy)};
     await device.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[p]});
     try{await page.waitForTimeout(ms);}
     finally{await device.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});}
   };
   async function go(label,axis,target,tolerance,positive,negative){
     report.stage=label;
     for(let i=0;i<70;i++){
       const p=await sample();
       assert(p,"FPS pose became unavailable");
       report.latestLocal=p;
       if(Math.abs(p[axis]-target)<=tolerance){report.stairPath.push({label,...p});return p;}
       const delta=target-p[axis],key=delta>0?positive:negative;
       const ms=Math.abs(delta)>.65?125:35;
       if(touch)await touchStep(key,ms);
       else{
         await page.keyboard.down(key);
         try {await page.waitForTimeout(ms);}
         finally {await page.keyboard.up(key);}
       }
     }
     throw Error(label+" did not reach "+target+": "+JSON.stringify(report.latestLocal));
   }
   await go("step through actual doorway","z",.43,.055,"KeyW","KeyS");
   // The stock recessed jamb still catches a lateral body sweep at .60 m.
   // Pass the actual frame before turning toward the stair; leave collisions on.
   await go("clear the door jamb","z",.82,.055,"KeyW","KeyS");
   await go("align at stair foot","x",3.02,.08,"KeyD","KeyA");
   const upper=await go("climb to upper landing","z",5.05,.13,"KeyW","KeyS");
   assert(Math.abs(upper.y-y-2.8)<.06&&upper.grounded,"upper landing max stair height");
   await page.screenshot({path:out+"/briar-upper-landing.png",timeout:35000});
   await go("return to lower landing","z",.82,.055,"KeyW","KeyS");
   await go("return to entrance axis","x",0,.10,"KeyD","KeyA");
   await until(ground=>{const s=advisorWorld.inspectionEvidence();return s.pose?.grounded&&Math.abs(s.pose.feet.y-ground)<.06;},y,3000);
   report.stairPath.push({label:"ground floor after descent",...await sample()});
   if(debug){
     await debugPanel.tap();await debugLogTab.tap();await debugSwitch.tap();
     assert.equal(await debugSwitch.isChecked(),false);
     assert.equal(await debugOutput.isVisible(),false);
     await debugPanel.tap();
     assert((await page.evaluate(()=>advisorWorld.residencePrewarmEvidence())).opened,"egress stays possible");
   }
   const exit=await go("walk out through actual doorway","z",-1.0,.12,"KeyW","KeyS");
   assert(Math.abs(exit.y-y)<.10&&exit.grounded,"outside on original ground");
   if(debug){
     await until(()=>advisorWorld.residencePrewarmEvidence().opened===null,null,5000);
     assert.equal(await page.locator("#residence-door-action").isVisible(),false);
     report.debugRelocked=true;
   }else assert.equal((await page.evaluate(()=>advisorWorld.residencePrewarmEvidence().opened))?.serial,report.opened.serial);
   if(touch){
     report.touch=await page.evaluate(()=>({attempts:window.__touchLockAttempts??0,locked:Boolean(document.pointerLockElement),
       w:innerWidth,h:innerHeight}));
     assert.equal(report.touch.attempts,0);
     assert.equal(report.touch.locked,false);
     assert(report.touch.h>report.touch.w,"actual portrait viewport");
   }
   report.stage=debug?"debug-contact-and-safe-egress":touch?"briar-touch-up-down-out":"briar-up-down-out";
   assert.deepEqual(report.errors,[]);
 }else{
 report.stage="threshold-walk";
 const door=report.native.entryDoor, start=report.native.source;
 assert(door&&start);
 const dx=start.x-door.x,dz=start.z-door.z,n=dx*dx+dz*dz;
 assert(n>0);
 // Software renderer can advance far less than one simulation second in
 // several wall seconds. Bound the actual movement time as well as the wall
 // watchdog, and retain the identical grounded threshold predicate.
 const motionStart=await page.evaluate(()=>advisorWorld.inspectionEvidence().movementSeconds);
 await page.keyboard.down("KeyW");
 try{
   await until(({door,dx,dz,n,crate,motionStart})=>{
     const s=advisorWorld.inspectionEvidence(),p=s.source;
     return p&&s.pose?.grounded&&(((p.x-door.x)*dx+(p.z-door.z)*dz)/n<-.32||
       (crate&&s.movementSeconds-motionStart>=3));
   },{door,dx,dz,n,crate,motionStart},crate?90000:9500);
 }finally{await page.keyboard.up("KeyW");}
 if(crate){
   const last=await page.evaluate(()=>advisorWorld.inspectionEvidence());
   const p=last.source;
   assert(p&&last.pose?.grounded&&((p.x-door.x)*dx+(p.z-door.z)*dz)/n<-.32,
     "ordinary threshold must be crossed while grounded within 3 seconds of actual movement");
 }
 report.walk=await page.evaluate(()=>advisorWorld.inspectionEvidence());
 assert.equal(report.walk.projection,"perspective");
 assert(Math.abs(report.walk.pose.feet.y-report.native.pose.feet.y)<.1);
 assert.equal((await page.evaluate(()=>advisorWorld.residencePrewarmEvidence().opened))?.serial,report.opened.serial);
 if(crate){
   report.stage="millwell-crate-mounted";
   assert.equal(report.backend,"webgl2");
   assert.equal(report.opened.id,"ADVISOR-0126-KERRAN/v5/F/0/0/0/0/ADVISOR-0126-KERRAN/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/0/VILLAGE/0/RESIDENCE/1");
   await until(()=>advisorWorld.residencePrewarmEvidence()?.physicsPilot?.props?.length===4,null,15000);
   report.crate=await page.evaluate(()=>advisorWorld.residencePrewarmEvidence().physicsPilot.props.find(p=>p.slot==="light-crate"));
   assert(report.crate&&report.crate.damage==="intact");
   assert(Number.isFinite(report.crate.centreM[1]));
 }
 if(crate){
   // Only capture the requested room/prop scene after the actual mount.
   // Intermediate screenshots are not evidence of the crate or the room.
   const cdp=await context.newCDPSession(page);
   const capture=await cdp.send("Page.captureScreenshot",{format:"png",fromSurface:true,captureBeyondViewport:false});
   await writeFile(out+"/walk-inside.png",Buffer.from(capture.data,"base64"));
   await cdp.detach();
 }else await page.screenshot({path:out+"/walk-inside.png",timeout:35000});
 report.stage="walk-inside-diagnostic";
 assert.deepEqual(report.errors,[]);
 }
 }
}catch(e){
 report.error=String(e);
 try{report.proof=await page.evaluate(()=>window.advisorWorld?.residencePrewarmEvidence?.());report.native=await page.evaluate(()=>window.advisorWorld?.inspectionEvidence?.());}catch{}
 process.exitCode=1;
}finally{
 await writeFile(out+"/native-evidence.json",JSON.stringify(report,null,2)+"\n");
 console.log(JSON.stringify({stage:report.stage,backend:report.backend,proof:report.proof,errors:report.errors,error:report.error,entry:report.native?.entryDoor,hint:report.native?.hint}));
 await browser.close();
}
