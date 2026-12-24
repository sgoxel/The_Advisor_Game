import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {createCampaign} from '../../../src/campaign.ts';
import {sourceToLonLat} from '../../../src/planet.ts';
import {sourceUnitsPerMetreAt} from '../../../src/physical-scale.ts';
const [sha,out]=process.argv.slice(2);assert.match(sha,/^[0-9a-f]{40}$/);await mkdir(out,{recursive:true});
const url='http://127.0.0.1:4174/',seed='ADVISOR-0126-ALDERWICK',campaign=createCampaign(1791362909000,seed);
// Select the ordinary exterior map location, not an inside-market teleport.
// Native published Corn Market is an ordinary open-ground inspection just
// 2.4m behind the rack; the asset itself is the certified native packet row.
const vantage={x:-45264.03343673669,z:14766.431967859606},rack={x:-45264.191135000125,z:14766.485076471085,y:16.740653232914315};
const focus=sourceToLonLat(vantage.x,vantage.z),metric=sourceUnitsPerMetreAt(vantage.z);
const b=await chromium.launch({args:['--enable-webgl','--ignore-gpu-blocklist','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const ctx=await b.newContext({viewport:{width:1200,height:800},deviceScaleFactor:1});const page=await ctx.newPage();const report={stage:'boot',url,sha,seed,rack,vantage,errors:[],console:[]};
const until=(fn,arg=null,t=90000)=>page.waitForFunction(fn,arg,{timeout:t,polling:250});const read=()=>page.evaluate(()=>advisorWorld.inspectionEvidence());
function targetMeasures(s){const dx=(rack.x-s.source.x)/metric.x,dz=(rack.z-s.source.z)/metric.z,d=Math.hypot(dx,dz),face=(s.direction.x*dx+s.direction.z*dz)/(Math.hypot(s.direction.x,s.direction.z)*d);return {d,face};}
async function shot(name){const c=await ctx.newCDPSession(page);try{const x=await c.send('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false});await writeFile(out+'/'+name+'.png',Buffer.from(x.data,'base64'));}finally{await c.detach();}}
try{
 page.on('pageerror',e=>report.errors.push(e.message));page.on('console',e=>{if(['error','warning'].includes(e.type())&&report.console.length<20)report.console.push(e.text().slice(0,500));});
 await page.addInitScript(c=>{localStorage.setItem('advisor.campaign.v1',JSON.stringify(c));Object.defineProperty(navigator,'hardwareConcurrency',{get:()=>4,configurable:true});Object.defineProperty(navigator,'gpu',{value:undefined,configurable:true});Date.now=()=>c.createdAtMs+Math.ceil((218623+19800)*1000/24);},campaign);
 await page.goto(url,{waitUntil:'domcontentloaded',timeout:90000});assert.equal(page.url(),url);
 await until(()=>window.advisorWorld?.state.ready&&document.getElementById('loading')?.classList.contains('done'),null,210000);
 report.badge=await page.locator('#build-badge').textContent();report.badgeUrl=await page.locator('#build-badge').getAttribute('href');assert(report.badgeUrl.includes(sha));assert(report.badge.includes(sha.slice(0,7)));assert.equal(await page.evaluate(()=>advisorWorld.seed),seed);report.backend=await page.evaluate(()=>advisorWorld.renderer.backend);assert.equal(report.backend,'webgl2');
 await page.evaluate(p=>{advisorWorld.navigation.setFocus(p.lon,p.lat);advisorWorld.setHalfHeight(.18);},focus);
 // Ordinary 45-degree map rotate button, select the nearest orientation
 // to the known source direction. Generic FPS entry inherits this yaw.
 const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));const desired=Math.atan2((rack.x-vantage.x)/metric.x,-(rack.z-vantage.z)/metric.z);let map=await read();const turns=((Math.round(wrap(desired-map.map.yaw)/(Math.PI/4))%8)+8)%8;
 for(let i=0;i<turns;i++)await page.locator('#rotate').click();report.map=await read();
 await until(()=>{const s=advisorWorld.inspectionEvidence();return s.tiles>=9&&s.indexed===s.tiles;},null,120000);
 const m=await page.evaluate(()=>[[610,380],[610,465],[690,500],[540,520],[780,515]].map(([x,y])=>({x,y})).find(p=>document.elementFromPoint(p.x,p.y)?.id==='world'));assert(m);
 report.stage='ordinary-open-ground';await page.mouse.move(m.x,m.y);await page.mouse.wheel(0,-94);await until(()=>{const s=advisorWorld.inspectionEvidence();return s.projection==='perspective'||s.armed;},null,30000);
 if((await read()).projection!=='perspective'){await until(()=>{const s=advisorWorld.inspectionEvidence();return s.tiles>=9&&s.indexed===s.tiles;},null,120000);await page.mouse.click(m.x,m.y);}
 await until(()=>{const s=advisorWorld.inspectionEvidence();return s.projection==='perspective'&&s.pose?.grounded&&s.coherent;},null,120000);
 report.start=await read();assert.equal(report.start.entryDoor,null);assert(Math.hypot((report.start.source.x-vantage.x)/metric.x,(report.start.source.z-vantage.z)/metric.z)<.6);assert.equal(await page.evaluate(()=>!!advisorWorld.marketDressingEvidence),true);
 report.startAim=targetMeasures(report.start);assert(report.startAim.d<3.4&&report.startAim.d>1.5&&report.startAim.face>.95,'actual planted exterior viewpoint faces canonical rack');
 report.stage='admission-diagnostic';report.snapshots=[];
 const target='bazaar-back/-1/1/0';
 for(let i=0;i<24;i++){
  const state=await page.evaluate(()=>({diag:advisorWorld.marketDressingEvidence(),pose:advisorWorld.inspectionEvidence(),state:{pending:advisorWorld.state.pending,settled:advisorWorld.state.settled}}));
  report.snapshots.push(state);if(state.diag.graphics?.ids?.some(id=>id.includes(target)))break;
  await page.waitForTimeout(500);
 }
 if(report.snapshots.some(s=>s.diag.graphics?.ids?.some(id=>id.includes(target))))await shot('market-rack-installed');
 // One short ordinary forward attempt; the real flank may stop the player.
 // Never push through collision or teleport, and do not claim an aisle walk.
 const initial=report.start.movementSeconds;await page.keyboard.down('KeyW');try{await until(t=>advisorWorld.inspectionEvidence().movementSeconds-t>=.25,initial,30000);}finally{await page.keyboard.up('KeyW');}
 report.near=await read();report.nearAim=targetMeasures(report.near);assert(report.near.pose.grounded);report.finalDiag=await page.evaluate(()=>advisorWorld.marketDressingEvidence());if(report.finalDiag.graphics?.ids?.some(id=>id.includes(target)))await shot('market-near-installed');report.stage='complete';assert.deepEqual(report.errors,[]);
}finally{try{if(report.stage!=='complete')report.last=await read();}catch{};await writeFile(out+'/public-evidence.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));await b.close();}
