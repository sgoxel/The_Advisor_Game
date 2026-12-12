import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium,devices} from 'playwright';
const [url,out]=process.argv.slice(2);
assert.equal(new URL(url).search,'');
await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.ADVISOR_CHROMIUM_PATH,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const context=await browser.newContext({...devices['Pixel 7'],viewport:{width:839,height:412}});
const records=[], errors=[], shots=[];
try{
  const page=await context.newPage(), dev=await context.newCDPSession(page);
  await page.route('https://fonts.googleapis.com/**',r=>r.fulfill({contentType:'text/css',body:''}));
  page.on('pageerror',e=>errors.push(e.message));
  const until=(fn,arg=null,timeout=20000)=>page.waitForFunction(fn,arg,{polling:150,timeout});
  const sample=()=>page.evaluate(()=>{
    const rect=(selector)=>{
      const el=document.querySelector(selector), b=el?.getBoundingClientRect();
      if(!el||!b||getComputedStyle(el).visibility==='hidden'||!b.width)return null;
      return {left:b.left,top:b.top,right:b.right,bottom:b.bottom,width:b.width,height:b.height};
    };
    const vv=window.visualViewport, root=document.documentElement;
    const keys={canvas:'#world',gear:'#graphics-settings-button',nav:'.map-controls',minus:'#zoom-out',
      region:'#toggle-region-panel',footer:'.bottom-bar',move:'.inspection-touch-stick',actions:'.inspection-touch-actions'};
    return {w:root.clientWidth,h:root.clientHeight,visualW:vv.width,visualH:vv.height,scale:vv.scale,
      overflow:root.scrollWidth>root.clientWidth,projections:advisorWorld.inspectionEvidence(),
      journal:advisorWorld.campaignJournal(),boxes:Object.fromEntries(Object.entries(keys).map(([k,s])=>[k,rect(s)]))};
  });
  const overlap=(a,b)=>Math.min(a.right,b.right)>Math.max(a.left,b.left)&&Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top);
  const check=(s,width,height,projection)=>{
    assert.equal(s.w,width);assert.equal(s.h,height);assert.equal(s.overflow,false);
    assert(Math.abs(s.scale-1)<.005&&Math.abs(s.visualW-width)<1&&Math.abs(s.visualH-height)<1);
    assert.equal(s.projections.projection,projection);
    for(const box of Object.values(s.boxes).filter(Boolean)){
      assert(box.left>=-1&&box.top>=-1&&box.right<=width+1&&box.bottom<=height+1,JSON.stringify(box));
    }
    const {canvas,gear,nav,minus,region,footer,move,actions}=s.boxes;
    assert.equal(canvas.width,width);assert.equal(canvas.height,height);
    assert(gear&&minus&&region&&nav);assert(!overlap(gear,nav));
    if(projection==='perspective'){
      assert(move&&actions&&!footer);assert(!overlap(nav,actions));assert(!overlap(move,actions));
    }else{
      assert(footer&&!move&&!actions);assert(!overlap(footer,nav));
    }
  };
  const orient=async(portrait)=>{
    const [width,height]=portrait?[412,839]:[839,412];
    await dev.send('Emulation.setDeviceMetricsOverride',{width,height,screenWidth:width,screenHeight:height,mobile:true,
      deviceScaleFactor:2.625,screenOrientation:{type:portrait?'portraitPrimary':'landscapePrimary',angle:portrait?0:90}});
    // Ensure the viewport has actually changed before sampling; don't wait
    // for a correct size first (that would mask the stale-canvas regression).
    await until(([w,h])=>document.documentElement.clientWidth===w&&document.documentElement.clientHeight===h,[width,height]);
    await page.waitForTimeout(450);
    return [width,height];
  };
  await page.goto(url,{waitUntil:'domcontentloaded',timeout:90000});
  await until(()=>window.advisorWorld?.state.ready&&document.querySelector('#loading')?.classList.contains('done'),null,230000);
  const initial=await sample();check(initial,839,412,'perspective');
  for(const projection of ['perspective','orthographic']){
    if(projection==='orthographic'){
      await page.locator('#zoom-out').tap({timeout:20000});
      await until(()=>advisorWorld.inspectionEvidence().projection==='orthographic');
    }
    for(let i=0;i<4;i++){
      const [w,h]=await orient(i%2===0);
      const s=await sample();records.push({step:i,expected:projection,...s});
      check(s,w,h,projection);
      assert.deepEqual(s.journal,initial.journal);
      console.log(projection,i,w,h,s.scale,s.overflow);
      if(i===0)await page.screenshot({path:out+'/'+projection+'-portrait.png',timeout:12000})
        .then(()=>shots.push(projection)).catch(e=>console.log('Screenshot only:',String(e).split('\n')[0]));
    }
  }
  assert.deepEqual(errors,[]);
  console.log('8 real viewport orientation transitions passed');
}finally{
 await writeFile(out+'/evidence.json',JSON.stringify({records,errors,shots},null,2));
 await browser.close();
}
