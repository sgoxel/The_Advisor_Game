import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium, devices } from 'playwright';
import { createCampaign } from '../../../src/campaign.ts';
const [url, out, profile='desktop', campaignMode='restored']=process.argv.slice(2);
assert.equal(new URL(url).search,'');
await mkdir(out,{recursive:true});
const phone=profile!=='desktop', portrait={width:412,height:839}, landscape={width:839,height:412};
const browser=await chromium.launch({executablePath:process.env.ADVISOR_CHROMIUM_PATH,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const context=await browser.newContext(phone?{...devices['Pixel 7'],viewport:profile==='portrait'?portrait:landscape}:{viewport:{width:1280,height:720}});
const page=await context.newPage(), errors=[], proof={profile,campaignMode,errors};
try {
  await page.route('https://fonts.googleapis.com/**',r=>r.fulfill({contentType:'text/css',body:''}));
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(({saved,restore})=>{
    if(restore&&!localStorage.getItem('advisor.campaign.v1'))localStorage.setItem('advisor.campaign.v1',JSON.stringify(saved));
    Object.defineProperty(navigator,'hardwareConcurrency',{get:()=>4,configurable:true});
    Date.now=()=>saved.createdAtMs+Math.ceil(218623*1000/24);
  },{saved:createCampaign(1791362909000,'ADVISOR-0126-KERRAN'),restore:campaignMode==='restored'});
  const until=(fn,arg=null,timeout=180000)=>page.waitForFunction(fn,arg,{polling:250,timeout});
  const read=()=>page.evaluate(()=>({seed:advisorWorld.seed,fps:advisorWorld.inspectionEvidence(), journal:advisorWorld.campaignJournal(),
    pointer:document.pointerLockElement?.id??null,href:location.href,graphics:advisorWorld.graphicsEvidence().preferences}));
  const boot=async()=>{
    await until(()=>document.getElementById('loading')?.classList.contains('done')&&window.advisorWorld?.state.ready);
    await until(()=>document.elementFromPoint(innerWidth*.5,innerHeight*.5)?.id==='world',null,15000);
    const s=await read();
    assert.equal(s.fps.projection,'perspective'); assert.equal(s.fps.pose.grounded,true);
    assert.equal(s.pointer,null); assert.equal(s.fps.farM,1000);
    return s;
  };
  await page.goto(url,{waitUntil:'domcontentloaded',timeout:90000});
  const initial=await boot();
  proof.initial=initial;
  assert.equal(initial.seed,campaignMode==='restored'?'ADVISOR-0126-KERRAN':'ADVISOR-0126-ALDERWICK');
  console.log('first interactive view',profile,initial.seed,initial.fps.source);
  const findCanvas=()=>page.evaluate(()=>[.58,.62,.68].map(x=>[innerWidth*x,innerHeight*.53])
    .find(([x,y])=>document.elementFromPoint(x,y)?.id==='world'));
  const cpoint=await findCanvas();
  assert(cpoint);
  if(!phone){
    await page.mouse.click(...cpoint);
    await until(()=>document.pointerLockElement?.id==='world',null,18000);
    proof.locked=await read();
    await page.mouse.move(658,365,{steps:2});
    await page.mouse.move(687,365,{steps:3});
    await page.mouse.move(719,365,{steps:3});
    await until(y=>Math.abs(advisorWorld.inspectionEvidence().pose.yaw-y)>.01, initial.fps.pose.yaw,18000);
    await page.keyboard.down('KeyW');
    try{await until(()=>advisorWorld.inspectionEvidence().movementSeconds>=.09,null,18000);}
    finally{await page.keyboard.up('KeyW');}
    await page.mouse.wheel(0,120);
  }else{
    const dev=await context.newCDPSession(page);
    const go=(type,touchPoints)=>dev.send('Input.dispatchTouchEvent',{type,touchPoints});
    const [x,y]=cpoint.map(Math.round);
    await go('touchStart',[{x,y,id:1}]);
    await go('touchMove',[{x:x+29,y,id:1}]);
    await go('touchEnd',[]);
    await until(yaw=>Math.abs(advisorWorld.inspectionEvidence().pose.yaw-yaw)>.01,initial.fps.pose.yaw,18000);
    const b=await page.locator('.inspection-touch-stick').boundingBox();
    assert(b);
    await go('touchStart',[{x:Math.round(b.x+b.width*.5),y:Math.round(b.y+b.height*.19),id:1}]);
    try{await until(()=>advisorWorld.inspectionEvidence().movementSeconds>=.09,null,18000);}
    finally{await go('touchEnd',[]);await dev.detach();}
    await page.locator('#zoom-out').tap({timeout:16000});
  }
  await until(()=>advisorWorld.inspectionEvidence().projection==='orthographic'&&!document.pointerLockElement,null,18000);
  const map=await read();proof.map=map;
  assert.equal(map.fps.fovDeg,45);assert.equal(map.pointer,null);assert.deepEqual(map.journal,initial.journal);
  const mapClick=id=>phone?page.locator(id).tap({timeout:16000}):page.locator(id).click({timeout:16000});
  await mapClick('#zoom-out');
  const wider=await read(); proof.widerMap=wider;
  assert.equal(wider.fps.projection,'orthographic');
  assert(wider.fps.map.halfHeight>map.fps.map.halfHeight);
  assert.equal(wider.fps.map.x,map.fps.map.x);assert.equal(wider.fps.map.z,map.fps.map.z);
  await mapClick('#zoom-in');
  assert.equal((await read()).fps.projection,'orthographic');
  assert(Math.abs((await read()).fps.map.halfHeight-map.fps.map.halfHeight)<1e-7);
  if(phone){
    await page.setViewportSize(profile==='portrait'?landscape:portrait);
    await until(()=>advisorWorld.state.settled,null,150000);
    assert.equal((await read()).fps.projection,'orthographic');
    await page.locator('#zoom-in').tap({timeout:16000});
  }else{
    await page.mouse.move(...cpoint);
    await page.mouse.wheel(0,-120);
    await until(()=>advisorWorld.inspectionEvidence().armed||advisorWorld.inspectionEvidence().mode==='immersive',null,18000);
    if(!(await read()).pointer) {
      await until(()=>{const i=advisorWorld.inspectionEvidence();return i.tiles>=9&&i.indexed===i.tiles;});
      await page.mouse.click(...cpoint);
    }
  }
  await until(()=>advisorWorld.inspectionEvidence().projection==='perspective',null,150000);
  proof.reentry=await read();
  assert.deepEqual(proof.reentry.journal,initial.journal);
  if(profile!=='landscape'){
    await page.reload({waitUntil:'domcontentloaded',timeout:90000});
    proof.reload=await boot();
    assert.deepEqual(proof.reload.journal,initial.journal);
    if(!phone){
      const point=await findCanvas();
      assert(point);
      await page.mouse.move(...point);
      assert.equal((await read()).pointer,null);
      await page.mouse.wheel(0,120);
      await until(()=>advisorWorld.inspectionEvidence().projection==='orthographic',null,18000);
      proof.mapBeforeAnyClick=await read();
      assert.equal(proof.mapBeforeAnyClick.fps.fovDeg,45);
      assert.equal(proof.mapBeforeAnyClick.pointer,null);
      assert.deepEqual(proof.mapBeforeAnyClick.journal,initial.journal);
    }
  }
  assert.deepEqual(errors,[]);
  console.log('PASS',profile,campaignMode);
}catch(e){proof.failure=String(e);throw e;}
finally{await writeFile(out+'/evidence.json',JSON.stringify(proof,null,2));await browser.close();}
