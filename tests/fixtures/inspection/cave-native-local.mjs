import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import {chromium} from "playwright";
import {createCampaign} from "../../../src/campaign.ts";
import {sourceToLonLat} from "../../../src/planet.ts";
import {sourceUnitsPerMetreAt} from "../../../src/physical-scale.ts";
import {planCaveInterior} from "../../../src/cave-room-plan.ts";
const [base,out,route]=process.argv.slice(2),url=new URL(base);
assert.equal(url.hostname,"127.0.0.1");assert.equal(url.search,"");
const site=route==="hall"?{x:-49257.71428265436,z:11414.678503885412,y:37.38426843596656,yaw:.27397120610328596,
  id:"ADVISOR-0126-ALDERWICK/COUNTRYSIDE/-193/44/0/ENTRANCE"}:{x:-49311.80151002818,z:21600.567586849484,y:24.260395984444234,yaw:.32622346243664074,
  id:"ADVISOR-0126-ALDERWICK/COUNTRYSIDE/-193/84/0/ENTRANCE"};
const {x:mx,z:mz}=sourceUnitsPerMetreAt(site.z),c=Math.cos(site.yaw),s=Math.sin(site.yaw);
const source=(a,b)=>[site.x+(a*c-b*s)*mx,site.z+(a*s+b*c)*mz];
const focus=sourceToLonLat(...source(0,-1.32)),seed="ADVISOR-0126-ALDERWICK";
const campaign=createCampaign(1791362909000,seed);
const report={stage:"boot",seed,site:site.id,errors:[],console:[],samples:[]};
await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.ADVISOR_CHROMIUM_PATH,
  args:["--enable-webgl","--ignore-gpu-blocklist"]});
const context=await browser.newContext({viewport:{width:1200,height:800},deviceScaleFactor:1});
const page=await context.newPage();
const until=(fn,arg=null,timeout=45000)=>page.waitForFunction(fn,arg,{timeout,polling:180});
const native=()=>page.evaluate(()=>advisorWorld.inspectionEvidence());
const status=()=>page.evaluate(()=>advisorWorld.caveEntranceEvidence());
const screen=(name)=>page.screenshot({path:out+"/"+name+".png",timeout:30000});
const read=async()=>{
 const q=await native(),p=q.source;if(!p||!q.pose)return null;
 const E=(p.x-site.x)/mx,S=(p.z-site.z)/mz;
 return {a:E*c+S*s,b:-E*s+S*c,y:q.pose.feet.y,yaw:q.pose.yaw,grounded:q.pose.grounded,motion:q.movementSeconds};
};
const move=async(k,ms)=>{await page.keyboard.down(k);try{await page.waitForTimeout(ms);}finally{await page.keyboard.up(k);}};
const turn=async(yaw)=>{
 for(let i=0;i<35;i++){
   const p=await read();assert(p);
   const d=Math.atan2(Math.sin(yaw-p.yaw),Math.cos(yaw-p.yaw));
   if(Math.abs(d)<.008)return;
   const dx=Math.round(Math.min(94,Math.max(-94,d/.0022)));
   await page.evaluate(dx=>document.querySelector("#world").dispatchEvent(new MouseEvent("mousemove",{movementX:dx,movementY:0,bubbles:true})),dx);
   await page.waitForTimeout(30);
 }
 throw Error("ordinary pointer-lock look did not respond "+JSON.stringify(await read()));
};
async function goReopen(){
 report.stage="leave-then-reopen";
 await turn(Math.atan2(s,c));
 for(let i=0;i<15&&(await read()).b>-2.35;i++)await move("KeyW",110);
 await until(()=>advisorWorld.caveEntranceEvidence().opened===false,null,7000);
 await turn(Math.atan2(-s,-c));
 for(let i=0;i<16&&(await read()).b< -1.28;i++)await move("KeyW",105);
 const button=page.locator("#residence-door-action");
 await button.waitFor({state:"visible",timeout:12000});
 await page.keyboard.press("KeyE");
 await until(id=>{const p=advisorWorld.caveEntranceEvidence();return p.opened&&p.mouth===id&&p.section.endsWith("/MOUTH");},site.id,17000);
 report.reopened=await status();
 assert.equal(report.reopened.mouth,report.opened.mouth);
}
try{
 page.on("pageerror",e=>report.errors.push(e.message));
 page.on("console",e=>{if(["warning","error"].includes(e.type())&&report.console.length<24)report.console.push(e.text().slice(0,500));});
 await page.route("https://fonts.googleapis.com/**",r=>r.fulfill({contentType:"text/css",body:""}));
 await page.addInitScript(c=>{
   localStorage.setItem("advisor.campaign.v1",JSON.stringify(c));
   Object.defineProperty(navigator,"hardwareConcurrency",{get:()=>4,configurable:true});
 },campaign);
 await page.goto(url.href,{waitUntil:"domcontentloaded",timeout:60000});
 await until(()=>window.advisorWorld?.state.ready&&document.getElementById("loading")?.classList.contains("done"),null,210000);
 report.backend=await page.evaluate(()=>advisorWorld.renderer.backend);
 assert(["webgl2","webgpu"].includes(report.backend));
 assert.equal(await page.evaluate(()=>advisorWorld.seed),seed);
 report.stage="target-site";
 await page.evaluate(p=>{advisorWorld.setEvidenceTick(12);advisorWorld.navigation.setFocus(p.lon,p.lat);advisorWorld.setHalfHeight(.18);},focus);
 await until(()=>{const n=advisorWorld.inspectionEvidence();return n.tiles>=9&&n.indexed===n.tiles;},null,100000);
 const pt=await page.evaluate(()=>[[610,390],[610,450],[698,495],[545,520],[788,512]].map(([x,y])=>({x,y})).find(p=>document.elementFromPoint(p.x,p.y)?.id==="world"));
 assert(pt);
 const entry=await native();
 if(entry.projection!=="perspective"){
   await page.mouse.move(pt.x,pt.y);await page.mouse.wheel(0,-94);
   await until(()=>{const n=advisorWorld.inspectionEvidence();return n.projection==="perspective"||n.armed;},null,24000);
   if((await native()).projection!=="perspective"){
     await until(()=>{const n=advisorWorld.inspectionEvidence();return n.coherent&&n.tiles>=9&&n.indexed===n.tiles&&
        n.entryCheck?.total>0&&n.entryCheck.missing===0;},null,35000);
     await page.mouse.click(pt.x,pt.y);
     // The ordinary click can arrive before the frame offering entry. Try
     // once more only when still on the map and the final owner ring exists.
     await page.waitForTimeout(450);
     if((await native()).projection!=="perspective")await page.mouse.click(pt.x,pt.y);
   }
 }
 await until(()=>{const n=advisorWorld.inspectionEvidence();return n.projection==="perspective"&&n.pose?.grounded;},null,55000);
 if(!(await page.evaluate(()=>document.pointerLockElement?.id==="world")))await page.mouse.click(pt.x,pt.y);
 await until(()=>document.pointerLockElement?.id==="world",null,8500);
 report.stage="look";
 const [x,z]=source(0,0),[ox,oz]=source(0,-.5);
 await turn(Math.atan2((x-ox)/mx,(oz-z)/mz));
 report.samples.push({label:"pre",...await read()});
 assert((await read()).b<-.24);
 report.stage="closed-leaf";
 const button=page.locator("#residence-door-action");
 await button.waitFor({state:"visible",timeout:30000});
 assert.match(await button.textContent(),/Open cave/);
 const before=await read();
 await move("KeyW",650);
 const stopped=await read();report.samples.push({label:"closed",...stopped});
 assert(stopped.b<=-.22&&stopped.b>before.b+.10,"real closed leaf must stop player at the mouth");
 assert.equal((await status()).opened,false);
 await screen("01-closed-cave");
 report.stage="explicit-open";
 await page.keyboard.press("KeyE");
 await until(id=>{const s=advisorWorld.caveEntranceEvidence();return s.opened&&s.mouth===id;},site.id,30000);
 report.opened=await status();
 await screen("02-open-cave");
 report.stage="walk-under";
 for(let i=0;i<25&&(await read()).b<4.0;i++) await move("KeyW",130);
 const inside=await read();report.samples.push({label:"inside",...inside});
 assert(inside.b>=4&&inside.y<site.y-.6&&inside.grounded);
 assert.equal((await status()).side,"underground");
 await screen("03-underground");
 if(route){
   const plan=planCaveInterior(seed,{kind:"installed-surface-mouth",interiorId:site.id,outsideSurfaceKey:"fixture route only",
     widthM:3.3,approachDepthM:2,thresholdHeightM:site.y});
   assert.equal(plan.shape,route==="hall"?"branched-hall":"s-corridor");
   report.shape=plan.shape;report.visited=[];report.transitions=[];
   async function go([a,b],name) {
     report.stage="walk-"+name;
     for(let i=0;i<85;i++){
       const q=await read();assert(q);
       const da=a-q.a,db=b-q.b,len=Math.hypot(da,db);
       if(len<.28){report.visited.push({room:name,...q,state:await status()});return;}
       const heading=Math.atan2(da*c-db*s,-(da*s+db*c));
       await turn(heading);
       await move("KeyW",Math.max(32,Math.min(180,Math.round(len*270))));
       const next=await status();
       if(report.transitions.at(-1)!==next.section)report.transitions.push(next.section);
     }
     throw Error("walking route stopped "+JSON.stringify({target:[a,b],last:await read(),cave:await status()}));
   }
   const rooms=new Map(plan.rooms.map(room=>[room.id,room]));
   const seen=new Set([plan.entranceId]);
   async function tour(id) {
     for(const edge of plan.links.filter(e=>e.from===id||e.to===id)){
       const child=edge.from===id?edge.to:edge.from;
       if(seen.has(child))continue;
       seen.add(child);
       const r=rooms.get(child),short=child.split("/").at(-1);
       await go(r.point,short);
       if(r.role==="hall")await screen("05-large-hall");
       await tour(child);
       const home=rooms.get(id),target=id===plan.entranceId?[0,.56]:home.point;
       await go(target,id.split("/").at(-1));
     }
   }
   await tour(plan.entranceId);
   assert.equal(seen.size,plan.rooms.length);
   assert.ok(report.transitions.filter(Boolean).length>=3,"multiple real section publications should be witnessed");
   await go([0,-.94],"outside-exit");
 }else{
   report.stage="same-mouth-return";
   for(let i=0;i<35&&(await read()).b>-.8;i++)await move("KeyS",130);
 }
 const returned=await read();report.samples.push({label:"return",...returned});
 assert(returned.b<=-.8&&Math.abs(returned.y-site.y)<.08&&returned.grounded);
 assert.equal((await status()).side,"surface");
 assert.deepEqual(report.errors,[]);
 await screen("04-return");
 if(route==="s-long"){
   await goReopen();
 }
 report.stage="passed";
}catch(e){
 report.error=String(e);try{report.last=await native();report.lastCave=await status();report.position=await read();}catch{}
 await screen("error-state").catch(()=>{});
 process.exitCode=1;
}finally{
 await writeFile(out+"/result.json",JSON.stringify(report,null,2)+"\n");
 console.log(JSON.stringify(report));
 await browser.close();
}
