import assert from "node:assert/strict";
import {readFile,writeFile} from "node:fs/promises";
import {chromium as pw} from "playwright";
const read=n=>new URL(n,import.meta.url);
const fixture=JSON.parse(await readFile(read("./production-campaign.json"),"utf8"));
const base=process.argv[2]??"http://127.0.0.1:4501/";
const expected={code:"ADVISOR-0126-ALDERWICK/PLANET/v5/F5/L12/2264/3655/WILD/rabbits/HERD/0/8",
 position:{lon:-3.036145383153004,lat:.6628480840180732,elevation:13.183384595581433}};
const points=[[231195,0,"home"],[231316,3.75,"outbound"],[231436,7.5,"feeding"],[241876,3.75,"inbound"],[241996,0,"home"]];
const sp=process.env.ADVISOR_CHROMIUM_MODULE?(await import(process.env.ADVISOR_CHROMIUM_MODULE)).default:null;
const browser=await pw.launch({executablePath:sp?await sp.executablePath():process.env.ADVISOR_CHROMIUM_PATH,
 args:[...(sp?.args??[]),"--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
try{
 const page=await browser.newPage({viewport:{width:900,height:570}});
 const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.route("https://fonts.googleapis.com/**",r=>r.fulfill({contentType:"text/css",body:""}));
 await page.addInitScript(({fixture,tick})=>{
  localStorage.setItem("advisor.campaign.v1",JSON.stringify(fixture.campaign));
  Object.defineProperty(navigator,"hardwareConcurrency",{get:()=>4,configurable:true});
  Date.now=()=>fixture.campaign.createdAtMs+Math.ceil(tick*1000/24);
 },{fixture,tick:points[0][0]});
 const url=new URL(base);url.searchParams.set("renderer","webgl2");
 const res=await page.goto(url.href,{waitUntil:"domcontentloaded",timeout:90000});assert.equal(res?.status(),200);
 await page.waitForFunction(()=>window.advisorWorld?.state?.ready,null,{timeout:160000,polling:500});
 assert.deepEqual(await page.evaluate(()=>[advisorWorld.renderer.backend,advisorWorld.seed]),["webgl2",fixture.seed]);
 await page.evaluate(()=>advisorWorld.setEvidenceRenderScale(.62));
 const orient=(focus,m)=>page.evaluate(({focus,m,scale})=>{
  advisorWorld.navigation.setFocus(focus.lon,focus.lat);advisorWorld.setHalfHeight(m/scale);
 },{focus,m,scale:fixture.scale});
 const pin=tick=>page.evaluate(h=>advisorWorld.setEvidenceTick(h),((fixture.clockOffset+tick)%86400)/3600);
 const take=()=>page.evaluate(id=>{
   const w=advisorWorld,r=w.rabbitScene();
   return {tick:w.state.simulation.tick,ready:w.state.coverage.complete,scene:r,
     rabbit:r?.rabbits.find(x=>x.code===id)??null};
 },expected.code);
 const check=async(tick,travel,phase,m=15,focus=expected.position)=>{
  await pin(tick);await orient(focus,m);
  const tier=m<20?"hero":"close";
  try{await page.waitForFunction(({tick,code,phase,tier})=>{
   const a=advisorWorld,r=a.rabbitScene();
   return a.state.simulation.tick===tick&&r?.tier===tier&&r?.forageCertified===true&&a.state.coverage.complete&&
     !a.state.surface.lodBlending&&r.rabbits.some(p=>p.code===code&&p.phase===phase);
  },{tick,code:expected.code,phase,tier},{timeout:150000,polling:450});}
  catch(error){console.log(JSON.stringify(await take()));throw error;}
  const seen=await take(),p=seen.rabbit.position;
  const H=(Math.sin((p.lat-expected.position.lat)/2))**2+
   Math.cos(p.lat)*Math.cos(expected.position.lat)*Math.sin((p.lon-expected.position.lon)/2)**2;
  const displacement=2*637100*Math.asin(Math.sqrt(H));
  assert.ok(Math.abs(displacement-travel)<.02,`unexpected displacement ${displacement}`);
  assert.equal(seen.scene.rabbits.filter(p=>p.code===expected.code).length,1);
  console.log(JSON.stringify({tick,tier,phase,displacement,owner:seen.rabbit.code}));
  return {...seen,displacement};
 };
 const away=async tick=>{
  await pin(tick);await orient(expected.position,145);
  await page.waitForFunction(({tick})=>advisorWorld.state.simulation.tick===tick&&advisorWorld.rabbitScene()?.instances===0,
   {tick},{timeout:80000,polling:450});
 };
 const s0=await check(...points[0]),s1=await check(...points[1]),
   c1=await check(...points[1],40),s2=await check(...points[2]);
 assert.deepEqual(c1.rabbit,s1.rabbit);
 await page.screenshot({path:read("../../../evidence/01-feed-verified.png").pathname,timeout:50000});
 await away(points[2][0]);
 await away(points[3][0]);
 const s3=await check(...points[3]);
 await away(points[3][0]);
 const s3b=await check(...points[3]);
 assert.deepEqual(s3b.rabbit,s3.rabbit);
 assert.equal(Math.round((s3.rabbit.yaw-s1.rabbit.yaw+360)%360),180);
 const s4=await check(...points[4]);assert.deepEqual(s4.rabbit.position,s0.rabbit.position);
 assert.deepEqual(errors,[]);
 await writeFile(read("../../../evidence/normal-rabbit-webgl.json"),JSON.stringify({s0,s1,c1,s2,s3,s3b,s4,errors},null,2)+"\n");
}finally{await browser.close();}
