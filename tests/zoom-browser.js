import { expandInformation } from "./information-panel.js";
import fs from 'node:fs';
import fixtures from './zoom-fixtures.json' with { type: 'json' };
import { selectTiles } from '../src/world.ts';

export function zoomTests(test, expect, webgl2) {
  test('same-focus mobile Country palette, every local LOD, handoff and seam/poles', async ({ page }) => {
    // Full unpinned traversal keeps the original per-view deadline. Only the
    // aggregate budget grows on software runners; the viewport cannot skip.
    test.setTimeout(process.env.ADVISOR_ZOOM_EVIDENCE_PART==='warm' ? 42*60_000 : 30*60_000);
    await page.setViewportSize({width:390,height:844});
    if(webgl2) await page.addInitScript(() => Object.defineProperty(navigator,'gpu',{value:undefined,configurable:true}));
    const fixturePart=process.env.ADVISOR_ZOOM_EVIDENCE_PART||'legacy';
    expect([...Object.keys(fixtures),'warm','legacy']).toContain(fixturePart);
    const visualSlice=Object.hasOwn(fixtures,fixturePart);
    const warm=fixturePart==='warm';
    // Visual WebGPU only: hold one genuine painted frame during compositor
    // readback. All continuous rendering, adaptive scale and memory admission
    // still run normally through each full warm traversal.
    const holdFrame=visualSlice&&!webgl2;
    if(holdFrame)await page.addInitScript(()=>Object.defineProperty(window,'__advisorCaptureMode',{value:true}));
    const errors=[];
    page.on('pageerror', e=>errors.push(e.message));
    page.on('console', m=>{if(m.type()==='error')errors.push(m.text());});
    await page.goto('/');
    await expandInformation(page);
    await page.waitForFunction(()=>window.advisorWorld?.state.settled);
    expect(await page.evaluate(()=>window.advisorRenderer.backend)).toBe(webgl2?'webgl2':'webgpu');

    // WP-S009-005-001: exercise the actual zoom handlers before changing
    // geography. These inputs may change only magnification, not the SEED
    // focus or the player's heading. Reuse this existing browser job.
    const zoomSnapshot=()=>page.evaluate(()=>{
      const s=window.advisorWorld.state;
      return {focus:{...s.navigation.focus},yaw:s.view.yaw,halfHeight:s.view.halfHeight};
    });
    const initialZoom=await zoomSnapshot();
    const assertPureZoom=async(before,label)=>{
      const after=await zoomSnapshot();
      expect(after.focus,label+' changed geographic focus').toEqual(before.focus);
      expect(after.yaw,label+' changed camera heading').toBe(before.yaw);
      expect(after.halfHeight,label+' did not change scale').not.toBe(before.halfHeight);
    };
    // Native canvas wheel handler, with no pan/orbit controller involved.
    await page.evaluate(()=>document.querySelector('#world').dispatchEvent(
      new WheelEvent('wheel',{deltaY:-140,bubbles:true,cancelable:true})));
    await assertPureZoom(initialZoom,'wheel');
    const beforePlus=await zoomSnapshot();
    await page.locator('#zoom-in').click();
    await assertPureZoom(beforePlus,'zoom-in button');
    const beforeMinus=await zoomSnapshot();
    await page.locator('#zoom-out').click();
    await assertPureZoom(beforeMinus,'zoom-out button');
    const beforePinch=await zoomSnapshot();
    await page.evaluate(()=>{
      const canvas=document.querySelector('#world'),rect=canvas.getBoundingClientRect();
      const x=rect.left+rect.width/2,y=rect.top+rect.height/2;
      const pointer=(type,id,dx)=>canvas.dispatchEvent(new PointerEvent(type,{
        bubbles:true,pointerType:'touch',pointerId:id,isPrimary:id===1,
        clientX:x+dx,clientY:y,
      }));
      pointer('pointerdown',1,-25);
      pointer('pointerdown',2,25);
      pointer('pointermove',2,55);
      pointer('pointerup',2,55);
      pointer('pointerup',1,-25);
    });
    await assertPureZoom(beforePinch,'pinch');
    // The ten owner-defined scale anchors are actual zoom controls, too:
    // changing the select cannot turn or recenter the current view.
    const beforeScale=await zoomSnapshot();
    await page.evaluate(()=>{
      const scale=document.querySelector('#map-scale');
      scale.value='250';
      scale.dispatchEvent(new Event('change',{bubbles:true}));
    });
    await assertPureZoom(beforeScale,'scale 1/250');
    // The ground-only toggles are intentionally hidden in Globe view.
    // Use the visible Layers tab while still local, then return to Place
    // for the Realm control. Never force-click a hidden input.
    await page.waitForFunction(() => window.advisorWorld.state.presentation === 'flat',
      null, {timeout:15000});
    await page.locator('#region-tab-layers').click({timeout:10000});
    await page.locator('#structures').uncheck({timeout:10000});
    await page.locator('#nature').uncheck({timeout:10000});
    await expect(page.locator('#structures')).not.toBeChecked();
    await expect(page.locator('#nature')).not.toBeChecked();
    await page.locator('#region-tab-place').click({timeout:10000});
    const beforeRealm=await zoomSnapshot();
    await page.locator('#overview').click();
    await assertPureZoom(beforeRealm,'Realm view');
    await page.waitForFunction(()=>window.advisorWorld.state.globe.complete,null,{timeout:240000});
    // Stable ground gate also excludes DOM labels.
    await page.getByRole('button',{name:'Minimize map information',exact:true}).click();
    const overlayIds=['map-labels','political-labels','settlement-overview','cartographic-roads','route-overlay'];
    if(visualSlice) overlayIds.push('critical-site-layer','critical-site-access','wilderness-labels');
    await page.addStyleTag({content:overlayIds.map(id=>'#'+id).join(',')+' { visibility:hidden !important; }'});
    expect(await page.evaluate(ids=>ids.every(id=>{
      const layer=document.getElementById(id);
      return layer && getComputedStyle(layer).visibility==='hidden';
    }),overlayIds)).toBeTruthy();
    const backend=webgl2?'webgl2':'webgpu', out=`test-results/zoom-${backend}`;
    fs.mkdirSync(out,{recursive:true});
    const records=[], anchorsCaptured=[];
    if(holdFrame)expect(await page.evaluate(()=>window.advisorWorld.setEvidenceRenderScale(1))).toBe(true);
    const capture=async(name,height)=>{
      await page.evaluate(h=>window.advisorWorld.setHalfHeight(h),height);
      // `settled` becomes true at the end of the LOD blend; cache reclamation runs
      // on the immediately following update. Require both conditions so the gate
      // measures the stable view, while still failing if reclamation never succeeds.
      const desktop=holdFrame&&name.startsWith('desktop-');
      const readinessDeadline=Date.now()+180000;
      try {
        if(desktop){
          // Let the ordinary adaptive renderer stream the resized desktop
          // viewport. Native resolution is for the painted evidence only.
          await page.waitForFunction(height=>{
            const s=window.advisorWorld.state;
            return s.view.halfHeight===height && Math.abs(s.view.aspect-1440/900)<1e-6 &&
              innerWidth===1440 && innerHeight===900 && s.settled && s.performance.withinBudget;
          },height,{timeout:Math.max(1,readinessDeadline-Date.now())});
          expect(await page.evaluate(()=>window.advisorWorld.setEvidenceRenderScale(1))).toBe(true);
        }
        await page.waitForFunction(({needPaint,desktop})=>{
          const s=window.advisorWorld.state;
          const canvas=document.getElementById('world');
          const desktopNative=!desktop || s.view.aspect===1440/900 &&
            canvas?.width===Math.round(1440*devicePixelRatio) &&
            canvas?.height===Math.round(900*devicePixelRatio);
          return s.settled && s.performance.withinBudget && desktopNative &&
            (!needPaint || s.performance.renderScale===1&&s.performance.drawCalls>0);
        },{needPaint:holdFrame,desktop},{timeout:Math.max(1,readinessDeadline-Date.now())});
      } catch (error) {
        const diagnostics=await page.evaluate(()=>{
          const s=window.advisorWorld.state,p=s.performance;
          const wanted=p.wantedCanonicalKeys, active=p.activeCanonicalKeys;
          return {
            focus:s.navigation.focus, view:s.view, ready:s.ready, settled:s.settled, pending:s.pending,
            withinBudget:p.withinBudget, renderScale:p.renderScale, drawCalls:p.drawCalls,
            nativePixelRatio:window.devicePixelRatio, budget:p.budget,
            cpu:p.cpuResourceBytesEstimated,gpu:p.gpuResourceBytesEstimated,
            combined:p.combinedResourceBytesEstimated,largestPressure:p.peakCachePressureBytes,
            resourceCategories:p.resourceLedgerCategories, activeCount:active.length,
            cached:s.cached, wantedCount:wanted.length, missing:wanted.filter(key=>!active.includes(key)),
            generation:p.pendingGeneration, readyUploads:p.readyUploads,
            coarse:{complete:s.coverage.complete,wanted:s.coverage.wanted,prepared:s.coverage.prepared},
            globeComplete:s.globe.complete,handoff:s.handoff,simulation:s.simulation,
            renderer:window.advisorRenderer, viewport:[innerWidth,innerHeight],
          };
        }).catch(cause=>({diagnosticsFailed:String(cause)}));
        const report={name,height,backend,holdFrame,...diagnostics};
        fs.writeFileSync(`${out}/readiness-timeout.json`,JSON.stringify(report,null,2));
        console.error('Zoom render readiness timeout: '+JSON.stringify(report));
        if(desktop)await page.evaluate(()=>window.advisorWorld.setEvidenceRenderScale(undefined)).catch(()=>{});
        throw error;
      }
      const state=await page.evaluate(()=>{
        const w=window.advisorWorld,s=w.state,f=s.navigation.focus;
        return {focus:f, sample:w.surface.sample(f.lon,f.lat), surface:s.surface, levels:s.levels, footprint:s.canonicalFootprintM, handoff:s.handoff, performance:s.performance,displayTime:document.getElementById('fantasy-time')?.textContent};
      });
      expect(state.performance.withinBudget).toBeTruthy();
      expect(state.performance.canonicalKeysUnique).toBeTruthy();
      const file=`${out}/${name}.png`;
      if(!warm&&!holdFrame)await page.screenshot({path:file});
      if(holdFrame){
        let token=0;
        try {
          const held=await page.waitForFunction(()=>window.advisorWorld.capturePresentation?.quiesceStreaming(true)||0,null,{polling:250,timeout:20000});
          token=await held.jsonValue();
          await page.waitForFunction(token=>window.advisorWorld.capturePresentation.paintedToken===token,token,{timeout:20000});
          console.log(`capturing genuine WebGPU viewport: ${name} at ${height}`);
          await page.screenshot({path:file,timeout:45000});
          const post=await page.evaluate(()=>{
            const s=window.advisorWorld.state,p=s.performance;
            return {focus:s.navigation.focus,height:s.view.halfHeight,canonicalKeys:p.activeCanonicalKeys,
              renderScale:p.renderScale,withinBudget:p.withinBudget,time:document.getElementById('fantasy-time')?.textContent};
          });
          expect(post.focus).toEqual(state.focus);
          expect(post.height).toBe(height);
          expect(post.canonicalKeys).toEqual(state.performance.activeCanonicalKeys);
          expect(post.renderScale).toBe(1);
          expect(post.withinBudget).toBe(true);
          expect(post.time).toBe(state.displayTime);
        } finally {
          if(token)await page.evaluate(()=>window.advisorWorld.capturePresentation.resumeStreaming());
          if(desktop)await page.evaluate(()=>window.advisorWorld.setEvidenceRenderScale(undefined));
        }
      }
      return {file,height,...state};
    };
    for(const [name,fixture] of Object.entries(fixtures)) {
      if(visualSlice&&name!==fixturePart)continue;
      await page.evaluate(f=>window.advisorWorld.navigation.setFocus(f.lon,f.lat),fixture);
      if(visualSlice){
        const realmHour=name==='forest'?23+7/60:12;
        expect(await page.evaluate(hour=>window.advisorWorld.setEvidenceTick(hour),realmHour)).toBe(true);
      }
      const identity=await page.evaluate(()=>{const w=window.advisorWorld,f=w.state.navigation.focus;return w.surface.sample(f.lon,f.lat);});
      expect(identity.materialId).toBe(fixture.materialId);
      // Every possible local mesh-size boundary (2..4096 source units), plus
      // the named Country regression, material filter endpoints and both handoff endpoints.
      const heights=[70,230,900,4172.151340188181];
      for(let size=2;size<=4096;size*=2) heights.push(size*844/(2*190));
      const anchors=await page.evaluate(()=>window.advisorWorld.handoff);
      // Capacity and latitude can adjust the selector's effective threshold.
      // Locate actual focus-tile replacements as well as nominal mesh boundaries.
      const view=await page.evaluate(()=>window.advisorWorld.state.view);
      const sizeAt=h=>{
        const tiles=selectTiles({...view,halfHeight:h},190,44);
        const tile=tiles.find(t=>view.x>=t.minX&&view.x<t.minX+t.size&&view.z>=t.minZ&&view.z<t.minZ+t.size);
        if(!tile) throw Error('Focus coverage absent in threshold fixture');
        return tile.size;
      };
      let priorHeight=2, priorSize=sizeAt(2);
      for(let h=2.06;h<anchors.localHalfHeight*1.03;h*=1.03){
        const size=sizeAt(h);
        if(size!==priorSize){
          let low=priorHeight,high=h;
          for(let i=0;i<16;i++){const middle=(low+high)/2;if(sizeAt(middle)===priorSize)low=middle;else high=middle;}
          heights.push((low+high)/2);
        }
        priorHeight=h; priorSize=size;
      }
      heights.push(anchors.localHalfHeight,anchors.globeHalfHeight);
      for(const [index,height] of [...new Set(heights)].sort((a,b)=>a-b).entries()) {
        const before=await capture(`${name}-${index}-before`,height*0.999);
        const after=await capture(`${name}-${index}-after`,height*1.001);
        if(visualSlice){
          expect(before.displayTime).toBeTruthy();
          expect(after.displayTime).toBe(before.displayTime);
          if(name==='forest')expect(before.displayTime).toContain('04:07');
        }
        expect(after.focus).toEqual(before.focus);
        expect(after.sample).toEqual(identity);
        expect(before.sample).toEqual(identity);
        for(const state of [before,after]){
          expect(state.surface.vertexColorGamma).toBe(true);
          expect(state.surface.exposure).toBe(1);
          expect(state.surface.fog).toBe(false);
          expect(state.surface.tonemap).toBe(false);
        }
        records.push({fixture:name,before,after});
        fs.writeFileSync(`${out}/pairs.json`,JSON.stringify(records,null,2));
      }
    }
    if(!visualSlice||fixturePart==='forest'){
    for(const [name,lon,lat] of [['wrap-west',-Math.PI+0.00001,0.4],['wrap-east',Math.PI+0.00001,0.4],['north',0.4,Math.PI/2],['south',0.4,-Math.PI/2]]) {
      await page.evaluate(({lon,lat})=>window.advisorWorld.navigation.setFocus(lon,lat),{lon,lat});
      const frame=await capture(name,4172.151340188181);
      anchorsCaptured.push(warm?name:frame.file);
    }
    if(holdFrame)expect(await page.evaluate(()=>window.advisorWorld.setEvidenceRenderScale(undefined))).toBe(true);
    await page.setViewportSize({width:1440,height:900});
    await page.evaluate(()=>window.advisorWorld.navigation.setFocus(-69.7953*Math.PI/180,-10.3192*Math.PI/180));
    for(const [name,h] of [['country-before',4168],['country-after',4176],['handoff',4700],['globe',11000]]){
      const anchor=`desktop-${name}`,frame=await capture(anchor,h);
      anchorsCaptured.push(warm?anchor:frame.file);
    }
    }
    expect(errors).toEqual([]);
    if(fixturePart!=='legacy')fs.writeFileSync(`${out}/part.json`,JSON.stringify({backend,fixturePart,count:records.length,anchors:anchorsCaptured},null,2));
  });
}
