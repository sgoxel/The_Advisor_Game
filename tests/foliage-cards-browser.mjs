import assert from "node:assert/strict";
import {mkdir,readFile,writeFile} from "node:fs/promises";
import {chromium,devices} from "playwright";
import {createCampaign} from "../src/campaign.ts";
import {sourceToLonLat} from "../src/planet.ts";
import {timeZoneOffsetHours} from "../src/clock.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
import {FOLIAGE_ALPHA_CUTOFF,foliageMaskAlpha,makeFoliageMask} from "../src/foliage-cards.ts";

const [base,out,backend="webgl2",form="desktop",fixturePath]=process.argv.slice(2);
const {tree,near,land}=JSON.parse(await readFile(fixturePath??new URL("./fixtures/foliage/kerran-witness.json",import.meta.url),"utf8"));
const seed=tree.code.split("/")[0], mobile=form==="phone";
const url=new URL(base);
assert.equal(url.search,"");
url.searchParams.set("foliage-pilot",tree.code);
await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.ADVISOR_CHROMIUM_PATH,args:[
  "--no-sandbox","--use-angle=swiftshader","--enable-unsafe-swiftshader",
  ...(backend==="webgpu"?["--enable-unsafe-webgpu","--ignore-gpu-blocklist","--enable-gpu","--enable-features=Vulkan",
    "--use-vulkan=swiftshader","--use-webgpu-adapter=swiftshader","--enable-dawn-features=allow_unsafe_apis"]:[]),
]});
const context=await browser.newContext(mobile?{...devices["Pixel 7"], viewport:{width:412,height:839},
 deviceScaleFactor:1}:{viewport:{width:1280,height:720}});
const page=await context.newPage(),errors=[], proof={backend,form,seed,tree,near,stages:{},errors};
const metres=sourceUnitsPerMetreAt(tree.z), spot=([x,z])=>({x:tree.x+x*metres.x,z:tree.z+z*metres.z});
const until=(fn,arg=null,timeout=125000)=>page.waitForFunction(fn,arg,{timeout,polling:250});
const sample=()=>page.evaluate(()=>({inspection:advisorWorld.inspectionEvidence(),canopy:advisorWorld.foliagePilotEvidence()}));
const save=()=>writeFile(out+"/receipt.json",JSON.stringify(proof,null,2));
const click=async(id)=>{if(mobile)await page.locator(id).tap({timeout:20000});else await page.locator(id).click({timeout:20000});};
const screenshot=async(name)=> await page.screenshot({path:out+"/"+name+".png",timeout:65000});
const transform=origin=>sourceToLonLat(origin.x,origin.z);
const fixedTurn=(x,z,aim=tree)=>Math.atan2((aim.x-x)/metres.x,-(aim.z-z)/metres.z);
const norm=a=>Math.atan2(Math.sin(a),Math.cos(a));
const pausePaint=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
const aim=async(pitch,yaw)=>{
  const p=(await sample()).inspection.pose;
  assert(p,"The real FPS camera must be active before changing its view.");
  const dx=norm(yaw-p.yaw)/.0022,dy=(p.pitch-pitch)/.0022;
  const steps=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))/65));
  if(mobile){
    const session=await context.newCDPSession(page),send=(type,touchPoints)=>session.send("Input.dispatchTouchEvent",{type,touchPoints});
    for(let i=0;i<steps;i++){
      const f={x:innerX*.76,y:innerY*.51,id:1};
      await send("touchStart",[f]);await send("touchMove",[{...f,x:f.x+dx/steps,y:f.y+dy/steps}]);await send("touchEnd",[]);
    }
    await session.detach();
  }else{
    await until(()=>document.pointerLockElement?.id==="world",null,20000);
    await page.evaluate(({dx,dy,steps})=>{
      for(let i=0;i<steps;i++)document.dispatchEvent(new MouseEvent("mousemove",{movementX:dx/steps,movementY:dy/steps}));
    },{dx,dy,steps});
  }
  await pausePaint();
  const result=(await sample()).inspection.pose;
  assert.ok(Math.abs(norm(yaw-result.yaw))<.09&&Math.abs(pitch-result.pitch)<.09,`aim: ${JSON.stringify({pitch,yaw,result})}`);
};
const enter=async(offset)=>{
  const {lon,lat}=transform(spot(offset));
  await page.evaluate(({lon,lat})=>{advisorWorld.navigation.setFocus(lon,lat);advisorWorld.setHalfHeight(.18);},{lon,lat});
  // Portrait touch starts building the collision index only on the entry tap.
  await until(isTouch=>advisorWorld.inspectionEvidence().coherent&&
    (isTouch||(advisorWorld.inspectionEvidence().indexed===9&&advisorWorld.foliagePilotEvidence().tiles.some(t=>t.draws===1))),mobile);
  console.log("Pilot in map, requesting FPS",mobile?"touch":"mouse");
  await click("#zoom-in");
  await until(()=>advisorWorld.inspectionEvidence().projection==="perspective"&&(matchMedia("(pointer: coarse)").matches||document.pointerLockElement?.id==="world"),null,100000);
  await until(()=>advisorWorld.foliagePilotEvidence().tiles.some(t=>t.draws===1));
  const s=await sample();
  assert.equal(s.canopy.tiles.length,1);
  assert.equal(s.canopy.tiles[0].cards.length,24);
  return s;
};
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a,b)=>a.reduce((sum,x,i)=>sum+x*b[i],0);
const texture=makeFoliageMask();
function intersection(ray, direction, [A,B,C], max=Infinity){
 const e=sub(B.point,A.point),f=sub(C.point,A.point),p=cross(direction,f),det=dot(e,p);
 if(Math.abs(det)<1e-10)return;
 const t=sub(ray,A.point),u=dot(t,p)/det;
 if(u<0||u>1)return;
 const q=cross(t,e),v=dot(direction,q)/det,d=dot(f,q)/det;
 if(v<0||u+v>1||d<=0||d>=max)return;
 const uv=A.uv.map((a,i)=>a+(B.uv[i]-a)*u+(C.uv[i]-a)*v);
 return foliageMaskAlpha(texture,...uv);
}
let innerX,innerY;
try{
 await page.route("https://fonts.googleapis.com/**",r=>r.fulfill({contentType:"text/css",body:""}));
 page.on("pageerror",e=>errors.push(e.message));
 page.on("console",e=>{
   if(e.type()!=="error"||!/shader|WGSL/i.test(e.text()))return;
   // Preserve the known unrelated WebGL2 star-backdrop diagnostic (#1106).
   // All other shader failures and all page exceptions remain fatal.
   if(backend==="webgl2"&&/uniform line.*starForward,starRight,starUp,starBase/.test(e.text())) {
     proof.separateSkyFailure=e.text();
   } else errors.push(e.text());
 });
 await page.addInitScript(({campaign,backend})=>{
  if(backend==="webgl2")Object.defineProperty(navigator,"gpu",{value:undefined,configurable:true});
  if(!localStorage.getItem("advisor.campaign.v1"))localStorage.setItem("advisor.campaign.v1",JSON.stringify(campaign));
  Object.defineProperty(navigator,"hardwareConcurrency",{get:()=>4,configurable:true});
  Date.now=()=>campaign.createdAtMs+Math.ceil(218623*1000/24);
 },{campaign:createCampaign(1791362909000,seed),backend});
 await page.goto(url.href,{waitUntil:"domcontentloaded",timeout:90000});
 await until(()=>window.advisorWorld?.state.ready&&document.getElementById("loading").classList.contains("done"),null,210000);
 assert.equal(await page.evaluate(()=>advisorWorld.renderer.backend),backend);
 assert.equal((await sample()).inspection.projection,"perspective");
 console.log("Ordinary launch reached FPS");
 // A view centre is evidence setup only; entering remains the real visible Zoom in button.
 const firstOffset=land[0], secondOffset=land.find(([x,z])=>Math.hypot(x-firstOffset[0],z-firstOffset[1])>14);
 assert(secondOffset);
 [innerX,innerY]=await page.evaluate(()=>[innerWidth,innerHeight]);
 const captureSize=async ()=>{
   if(mobile)await page.setViewportSize({width:1080,height:1920});
   else await page.setViewportSize({width:1920,height:1080});
   [innerX,innerY]=await page.evaluate(()=>[innerWidth,innerHeight]);
   await page.evaluate(()=>advisorWorld.setEvidenceRenderScale(1));
   await pausePaint();
 };
 const pin=async(hour,kind)=>{
   const s=(await sample()).inspection.source;
   const offset=timeZoneOffsetHours(sourceToLonLat(s.x,s.z).lon);
   const utc=((hour-offset)%24+24)%24;
   assert.equal(await page.evaluate(h=>advisorWorld.setEvidenceTick(h),utc),true);
   const label = String(hour).padStart(2,"0")+":00";
   // Both daylight poses use the same caster kind. Wait for the actual
   // rendered local time and converged lighting, not just a previously lit sun.
   await until(({kind,label})=>document.getElementById("fantasy-time")?.textContent?.trim().endsWith(label)&&
     advisorWorld.foliagePilotEvidence().caster.kind===kind,{kind,label},40000);
   await until(()=>{
     const w=advisorWorld, d=w.state.lighting, t=d.target, q=d.displayed;
     return Boolean(t&&q&&w.inspectionEvidence().coherent&&w.state.pending===0&&
       Math.abs(t.sunIntensity-q.sunIntensity)<.002&&
       t.terrainTint.every((v,i)=>Math.abs(v-q.terrainTint[i])<.002));
   },null,150000);
   return (await sample()).canopy.caster;
 };
 await enter(firstOffset);
 await captureSize();
 await page.evaluate(()=>advisorWorld.setWindPhaseForEvidence(.27));
 let s=await sample();
 let eye=s.inspection.source;
 const aimAtFrame=(eye,aim)=>Math.atan2(5-s.inspection.eyeM+tree.y,Math.max(1,
   Math.hypot((aim.x-eye.x)/metres.x,(aim.z-eye.z)/metres.z)));
 for(const [hour,kind] of [[9,"sun"],[15,"sun"],[0,"moon"],[20,"none"]]){
   const caster=await pin(hour,kind), [a,h,b]=caster.direction;
   console.log("Caster",hour,kind,caster.casts);
   assert.equal(caster.casts,kind!=="none");
   const pivot=kind==="none"?tree:spot([-a/h*tree.heightM*.66,-b/h*tree.heightM*.66]);
   const centre={x:(tree.x+pivot.x)/2,z:(tree.z+pivot.z)/2};
   await aim(.08,fixedTurn(eye.x,eye.z,centre));
   let s=await sample();
   const live=s.canopy.tiles[0],cards=Array.from({length:8},(_,i)=>live.cards.slice(i*3,i*3+3));
   assert.equal(live.alphaTest,.5);assert.equal(live.crownTriangles,8);assert.equal(live.draws,1);assert(live.castShadows);
   const grid=[];
   for(let i=-15;i<=15;i++)for(let j=-15;j<=15;j++)grid.push({x:pivot.x+i*.5*metres.x,z:pivot.z+j*.5*metres.z,i,j});
   const projected=await page.evaluate(g=>advisorWorld.foliagePilotGroundForEvidence(g),grid);
   const ground=projected.flatMap((point,i)=>{
     if(point.depth<=0||point.x<30||point.y<65||point.x>innerX-30||point.y>innerY-100)return [];
     const eyeToGround=sub(point.world,s.canopy.eye);
     // Opaque comparison cards themselves must not cover a scored ground pixel.
     // With an unnormalised eye→ground segment, d in (0,1) is an occluding card.
     if(cards.some(c=>intersection(s.canopy.eye,eyeToGround,c,1)!==undefined))return [];
     const hits=cards.map(c=>intersection(point.world,caster.direction,c)).filter(x=>x!==undefined);
     return [{...grid[i],screen:[point.x,point.y],label:hits.length===0?"outside":Math.max(...hits)>.8?"occluded":Math.max(...hits)<.2?"gap":"edge"}];
   });
   proof.stages[hour]={caster,tree:live,ground,
     condition:await page.evaluate(()=>({label:document.getElementById("fantasy-time")?.textContent,
       lighting:advisorWorld.state.lighting,pending:advisorWorld.state.pending}))};
   await save();
   await screenshot(`time-${hour}-cutout`);
   assert.equal(await page.evaluate(()=>advisorWorld.setFoliagePilotMaskForEvidence("solid")),true);
   await pausePaint();
   await screenshot(`time-${hour}-solid-control`);
   assert.equal(await page.evaluate(()=>advisorWorld.setFoliagePilotMaskForEvidence("empty")),true);
   await pausePaint();
   await screenshot(`time-${hour}-empty-control`);
   assert.equal(await page.evaluate(()=>advisorWorld.setFoliagePilotMaskForEvidence("cutout")),true);
   await pausePaint();
   await save();
 }
 // The last pin was the horizon; use top-down at the next local daylight.
 const day=await pin(9,"sun");assert(day.casts);
 if(mobile)await click("#zoom-out");else await page.keyboard.press("Escape");
 await until(()=>advisorWorld.inspectionEvidence().projection==="orthographic");
 const focus=transform(tree);
 await page.evaluate(({lon,lat})=>{advisorWorld.navigation.setFocus(lon,lat);advisorWorld.setHalfHeight(.2);},focus);
 await until(()=>advisorWorld.inspectionEvidence().coherent&&advisorWorld.foliagePilotEvidence().tiles[0]?.draws===1);
 await screenshot("top-down");
 proof.topDown=await sample();
 // Non-foliage far LOD must be identical (no pilot draw).
 await page.evaluate(()=>advisorWorld.setHalfHeight(18));
 await until(()=>advisorWorld.inspectionEvidence().coherent&&advisorWorld.foliagePilotEvidence().tiles.length===0);
 proof.far=await sample();
 await enter(secondOffset);
 s=await sample(); eye=s.inspection.source;
 await pin(9,"sun");await aim(aimAtFrame(eye,tree),fixedTurn(eye.x,eye.z));
 await screenshot("fps-second-angle");
 proof.secondAngle=await sample();
 assert.deepEqual(errors,[]);
 await save();
 console.log("Captured ordinary FPS, two sun poses, moon and no caster, top down, far LOD, and second FPS angle");
} catch(e) {proof.error=String(e);await save().catch(()=>{});await screenshot("error").catch(()=>{});throw e;}
finally{await browser.close();}
