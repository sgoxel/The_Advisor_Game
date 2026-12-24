import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium,devices} from 'playwright';
import {createCampaign} from '../../../src/campaign.ts';
const [url,out,kind]=process.argv.slice(2);
const landscape90=kind==='landscape90';
if(landscape90){
  assert.equal(new URL(url).search,'','ordinary default camera, no URL override');
  assert.equal(new URL(url).hash,'');
}
await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.ADVISOR_CHROMIUM_PATH,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const context=await browser.newContext({...devices['Pixel 7'],viewport:{width:412,height:839}});
const frames=[],errors=[],interaction={};
try{
 const page=await context.newPage(), cdp=await context.newCDPSession(page);
 await page.route('https://fonts.googleapis.com/**',r=>r.fulfill({contentType:'text/css',body:''}));
 page.on('pageerror',e=>errors.push(e.message));
 if(landscape90)await page.addInitScript(()=>Object.defineProperty(navigator,'gpu',{value:undefined,configurable:true}));
 await page.addInitScript(c=>{
   localStorage.setItem('advisor.campaign.v1',JSON.stringify(c));
   Object.defineProperty(navigator,'hardwareConcurrency',{get:()=>4,configurable:true});
   Date.now=()=>c.createdAtMs+Math.ceil(218623*1000/24);
 },createCampaign(1791362909000,'ADVISOR-0126-KERRAN'));
 const until=(fn,arg=null,timeout=180000)=>page.waitForFunction(fn,arg,{polling:200,timeout});
 await page.goto(url,{waitUntil:'domcontentloaded',timeout:80000});
 if(landscape90)assert.equal(page.url(),new URL(url).href);
 if(process.env.ADVISOR_EXPECTED_PUBLIC_SHA){
   const wanted=process.env.ADVISOR_EXPECTED_PUBLIC_SHA;
   assert.equal(page.url(),'https://sgoxel.github.io/The_Advisor_Game/');
   await until(sha=>document.getElementById('build-badge')?.getAttribute('href')?.endsWith('/commit/'+sha),wanted,60000);
   interaction.publicRelease=await page.evaluate(()=>({
     url:location.href,
     href:document.getElementById('build-badge').getAttribute('href'),
     label:document.getElementById('build-badge').textContent
   }));
   assert.equal(interaction.publicRelease.href,'https://github.com/sgoxel/The_Advisor_Game/commit/'+wanted);
 }

 try {
   await until(()=>document.querySelector('#loading')?.classList.contains('done')&&window.advisorWorld?.state.ready,null,300000);
 } catch (error) {
   console.error('Startup state', await page.evaluate(()=>({
     loading:document.querySelector('#loading')?.textContent,
     loadingClass:document.querySelector('#loading')?.className,
     ready:window.advisorWorld?.state.ready,
     canvases:document.querySelectorAll('canvas').length,
   })).catch(e=>String(e)),errors);
   throw error;
 }
 if(landscape90){
   interaction.renderer=await page.evaluate(()=>advisorWorld.renderer.backend);
   assert.equal(interaction.renderer,'webgl2');
 }
 const seq=landscape90?[[844,390],[800,450],[412,839],[360,800],[844,390]]:[[412,839],[360,800],[839,412]];
 for(const [w,h] of seq){
   await cdp.send('Emulation.setDeviceMetricsOverride',{width:w,height:h,screenWidth:w,screenHeight:h,mobile:true,deviceScaleFactor:2.625,
     screenOrientation:{type:w<h?'portraitPrimary':'landscapePrimary',angle:w<h?0:90}});
   const expected=landscape90&&w>h?2*Math.atan(h/w)*180/Math.PI:
     (kind==='wide'||landscape90)&&w<h?Math.max(124,Math.min(130,2*Math.atan(h/w)*180/Math.PI)):124;
   const expectedHorizontal=2*Math.atan(Math.tan(expected*Math.PI/360)*w/h)*180/Math.PI;
   const resizedAt=Date.now();
   await until(([w,h,expected,expectedHorizontal])=>{
     const i=advisorWorld.inspectionEvidence(),c=document.getElementById('world');
     // CSS and the next render-frame projection need not update in the same turn.
     return i.projection==='perspective'&&c.clientWidth===w&&c.clientHeight===h&&
       Math.abs(i.verticalFovDeg-expected)<.12&&Math.abs(i.horizontalFovDeg-expectedHorizontal)<.2;
   },[w,h,expected,expectedHorizontal],15000);
   const opticsMs=Date.now()-resizedAt;
   await until(()=>advisorWorld.inspectionEvidence().coherent&&advisorWorld.graphicsEvidence().coverageComplete);
   const s=await page.evaluate(()=>({fps:advisorWorld.inspectionEvidence(),coverage:advisorWorld.graphicsEvidence().coverage.length,seed:advisorWorld.seed}));
   assert(Math.abs(s.fps.horizontalFovDeg-expectedHorizontal)<.2);
   assert(Math.abs(s.fps.verticalFovDeg-expected)<.12,JSON.stringify({expected,observed:s.fps.verticalFovDeg}));
   assert.equal(s.fps.farM,1000);assert(s.coverage>0&&s.coverage<=16);
   if(frames.length){assert.deepEqual(s.fps.pose,frames[0].fps.pose);assert.deepEqual(s.fps.direction,frames[0].fps.direction);}
   frames.push({w,h,opticsMs,...s});console.log(kind,w,h,s.fps.horizontalFovDeg,s.fps.verticalFovDeg);
   if(landscape90)await writeFile(out+'/evidence.json',JSON.stringify({scenario:kind,frames,errors,interaction},null,2));
   if(!landscape90 && w<h && process.env.ADVISOR_CAPTURE_LENS !== '0'){
     let result;
     try{result=await cdp.send('Page.captureScreenshot',{format:'jpeg',quality:89,fromSurface:true});}
     catch(e){console.log('Readback failed',String(e));}
     if(result)await writeFile(out+'/'+w+'-'+h+'.jpg',Buffer.from(result.data,'base64'));
   }
 }
 if(landscape90){
   assert.equal(await page.evaluate(()=>advisorWorld.renderer.backend),'webgl2');
   await until(()=>!document.hidden&&document.querySelector('#inspection-touch')?.hidden===false,null,16000);
   const touch=await page.evaluate(()=>{
     const c=document.querySelector('#world'),r=c.getBoundingClientRect();
     return [[.66,.43],[.73,.38],[.58,.48],[.68,.56]]
       .map(([x,y])=>({x:Math.round(r.left+r.width*x),y:Math.round(r.top+r.height*y)}))
       .find(({x,y})=>document.elementFromPoint(x,y)===c&&document.elementFromPoint(x-36,y)===c);
   });
   assert(touch,'ordinary right-half look surface not available');
   interaction.before=await page.evaluate(()=>advisorWorld.inspectionEvidence());
   const move=async(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{
     type,touchPoints:type==='touchEnd'?[]:[{x,y,id:1}]});
   await move('touchStart',touch.x,touch.y);
   try{
     for(let d=6;d<=36;d+=6){await move('touchMove',touch.x-d,touch.y);await page.waitForTimeout(45);}
   }finally{await move('touchEnd');}
   await until(yaw=>Math.abs(Math.atan2(Math.sin(advisorWorld.inspectionEvidence().pose.yaw-yaw),
     Math.cos(advisorWorld.inspectionEvidence().pose.yaw-yaw)))>.01,interaction.before.pose.yaw,10000);
   await until(()=>advisorWorld.inspectionEvidence().coherent&&advisorWorld.graphicsEvidence().coverageComplete&&!document.hidden);
   interaction.after=await page.evaluate(()=>advisorWorld.inspectionEvidence());
   assert.equal(interaction.after.projection,'perspective');
   assert.equal(interaction.after.farM,1000);
   assert(Math.abs(interaction.after.horizontalFovDeg-90)<.2);
   assert(interaction.before.pose.grounded&&interaction.after.pose.grounded,'grounded normal look');
   assert.deepEqual(errors,[]);
   // Capture the compositor surface under the CDP device metrics override.
   // Playwright page.screenshot() restores its original portrait viewport.
   const capture=await cdp.send('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false});
   await writeFile(out+'/landscape-844x390.png',Buffer.from(capture.data,'base64'));
   assert.equal(await page.evaluate(()=>window.innerWidth),844);
   assert.equal(await page.evaluate(()=>window.innerHeight),390);
   assert(Math.abs((await page.evaluate(()=>advisorWorld.inspectionEvidence())).horizontalFovDeg-90)<.2);
 }
 await page.locator('#zoom-out').tap({timeout:16000});
 await until(()=>advisorWorld.inspectionEvidence().projection==='orthographic');
 assert.equal(await page.evaluate(()=>advisorWorld.inspectionEvidence().fovDeg),45);
 assert.deepEqual(errors,[]);
 console.log('PASS',kind);
}catch(error){
 if(landscape90){
   interaction.failure=String(error);
   const page=context.pages()[0];
   if(page)await page.screenshot({path:out+'/failure.png',type:'png',timeout:15000}).catch(()=>{});
 }
 throw error;
}finally{
 await writeFile(out+'/evidence.json',JSON.stringify(landscape90?{scenario:kind,frames,errors,interaction}:{frames,errors},null,2));
 await browser.close();
}
