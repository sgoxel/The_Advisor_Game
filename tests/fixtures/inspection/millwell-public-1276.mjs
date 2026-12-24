import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {createCampaign} from '../../../src/campaign.ts';
import {sourceToLonLat} from '../../../src/planet.ts';
const [sha,out]=process.argv.slice(2); assert.match(sha,/^[0-9a-f]{40}$/); await mkdir(out,{recursive:true});
const url='https://sgoxel.github.io/The_Advisor_Game/';
const seed='ADVISOR-0126-KERRAN',campaign=createCampaign(1791362909000,seed);
const actor=seed+'/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/0/VILLAGE/0/RESIDENT/1';
const focus=sourceToLonLat(-30818.430299504722,14953.6824095376);
const b=await chromium.launch({args:['--enable-webgl','--ignore-gpu-blocklist','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const ctx=await b.newContext({viewport:{width:1200,height:800},deviceScaleFactor:1});
const page=await ctx.newPage(); const report={url,sha,stage:'boot',errors:[],console:[]};
const until=(f,a=null,t=90000)=>page.waitForFunction(f,a,{timeout:t,polling:250});
const read=()=>page.evaluate(()=>advisorWorld.inspectionEvidence());
async function shot(name){const cdp=await ctx.newCDPSession(page);try{const x=await cdp.send('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false});await writeFile(out+'/'+name+'.png',Buffer.from(x.data,'base64'));}finally{await cdp.detach();}}
try{
 page.on('pageerror',e=>report.errors.push(e.message)); page.on('console',e=>{if(['error','warning'].includes(e.type())&&report.console.length<20)report.console.push(e.text().slice(0,500));});
 await page.addInitScript(({c,actor})=>{localStorage.setItem('advisor.campaign.v1',JSON.stringify(c));localStorage.setItem('advisor.protagonist.v1',actor);Object.defineProperty(navigator,'hardwareConcurrency',{get:()=>4,configurable:true});Object.defineProperty(navigator,'gpu',{value:undefined,configurable:true});Date.now=()=>c.createdAtMs+Math.ceil((218623+19800)*1000/24);},{c:campaign,actor});
 await page.goto(url,{waitUntil:'domcontentloaded',timeout:90000});assert.equal(page.url(),url);
 await until(()=>window.advisorWorld?.state.ready&&document.getElementById('loading')?.classList.contains('done'),null,210000);
 report.badge=await page.locator('#build-badge').textContent();report.badgeUrl=await page.locator('#build-badge').getAttribute('href');assert(report.badgeUrl?.includes(sha),'full served commit link');
 assert(report.badge?.includes(sha.slice(0,7)),'exact served build badge');assert.equal(await page.evaluate(()=>advisorWorld.seed),seed);
 report.backend=await page.evaluate(()=>advisorWorld.renderer.backend);assert.equal(report.backend,'webgl2');
 // Deterministic map focus only, not a movement or interaction override.
 await page.evaluate(p=>{advisorWorld.navigation.setFocus(p.lon,p.lat);advisorWorld.setHalfHeight(.18);},focus);
 await until(()=>{const s=advisorWorld.inspectionEvidence();return s.tiles>=9&&s.indexed===s.tiles;});
 const m=await page.evaluate(()=>[[610,380],[610,465],[690,500],[540,520],[780,515]].map(([x,y])=>({x,y})).find(p=>document.elementFromPoint(p.x,p.y)?.id==='world'));assert(m);
 report.stage='grounded-entry';await page.mouse.move(m.x,m.y);await page.mouse.wheel(0,-94);
 await until(()=>{const s=advisorWorld.inspectionEvidence();return s.projection==='perspective'||s.armed;},null,30000);
 if((await read()).projection!=='perspective'){await until(()=>{const s=advisorWorld.inspectionEvidence();return s.tiles>=9&&s.indexed===s.tiles;},null,120000);await page.mouse.click(m.x,m.y);}
 await until(()=>{const s=advisorWorld.inspectionEvidence();return s.projection==='perspective'&&s.pose?.grounded&&!!s.entryDoor;},null,120000);
 const start=report.start=await read();assert(start.entryDoor.code.endsWith('/RESIDENCE/1'));assert.equal(await page.evaluate(()=>!!advisorWorld.residencePrewarmEvidence),false,'no localhost diagnostic on public');
 const door=start.entryDoor, dx=start.source.x-door.x,dz=start.source.z-door.z,n=dx*dx+dz*dz;assert(n>0);
 report.stage='ordinary-door';const button=page.locator('#residence-door-action');await button.waitFor({state:'visible',timeout:90000});assert.match(await button.textContent(),/Open door/);await page.keyboard.press('KeyE');
 await until(()=>{const b=document.getElementById('residence-door-action');return b?.hidden;},null,90000);
 report.stage='threshold';const before=(await read()).movementSeconds;await page.keyboard.down('KeyW');try{await until(({door,dx,dz,n,before})=>{const s=advisorWorld.inspectionEvidence(),p=s.source;return p&&s.pose?.grounded&&(((p.x-door.x)*dx+(p.z-door.z)*dz)/n<-.32||s.movementSeconds-before>=3);},{door,dx,dz,n,before},120000);}finally{await page.keyboard.up('KeyW');}
 const walk=report.walk=await read();assert(walk.pose.grounded&&((walk.source.x-door.x)*dx+(walk.source.z-door.z)*dz)/n<-.32,'ordinary closed-door threshold must actually be crossed');assert(Math.abs(walk.pose.feet.y-start.pose.feet.y)<.1);
 report.stage='inside-look';await shot('walk-inside');
 // Look away from the doorway/near wall using regular mouse input.
 await page.mouse.move(m.x+160,m.y-35,{steps:4});await until(y=>Math.abs(advisorWorld.inspectionEvidence().pose.yaw-y)>.1,walk.pose.yaw,30000);
 report.look=await read();assert(report.look.pose.grounded);await shot('look-inside');
 report.stage='complete';assert.deepEqual(report.errors,[]);
}finally{try{if(report.stage!=='complete')report.last=await read();}catch{};await writeFile(out+'/public-evidence.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));await b.close();}
