import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";

const css = await readFile(new URL("../../src/ui-kit.css", import.meta.url), "utf8");

for (const viewport of [{width:1280,height:800}, {width:844,height:390}]) {
  for (const reducedMotion of ["no-preference", "reduce"]) {
    test(`chat bubble stays attached at ${viewport.width}x${viewport.height} (${reducedMotion})`, async ({page})=>{
      await page.setViewportSize(viewport);
      await page.emulateMedia({reducedMotion});
      await page.setContent('<div id="ambient-chatter"></div>');
      await page.addStyleTag({content:css});
      const positions=await page.locator("#ambient-chatter").evaluate(async root=>{
        root.innerHTML=`<div class="chat-bubble"
          style="transform:translate3d(280px,158px,0);--chat-tail-x:14px"><span class="chat-who">Resident</span><span>Sample line.</span></div>`;
        const bubble=root.firstElementChild;
        bubble.getBoundingClientRect();
        const animation=bubble.getAnimations()[0];
        const at=()=>{
          const {x,y}=bubble.getBoundingClientRect();
          return {x,y,opacity:Number(getComputedStyle(bubble).opacity)};
        };
        if(!animation) return {animated:false,frames:[at()]};
        animation.pause();
        await animation.ready;
        const frames=[];
        for(const time of [0,130,259]){
          animation.currentTime=time;
          frames.push(at());
        }
        animation.finish();
        frames.push(at());
        return {animated:true,frames};
      });
      expect(positions.animated).toBe(reducedMotion!=="reduce");
      for(const frame of positions.frames){
        expect(frame.x).toBeCloseTo(280,2);
        expect(frame.y).toBeCloseTo(158,2);
      }
      const opacities=positions.frames.map(x=>x.opacity);
      if(reducedMotion==="no-preference"){
        expect(opacities[0]).toBe(0);
        expect(opacities[1]).toBeGreaterThan(0);
        expect(opacities[1]).toBeLessThan(1);
      }
      expect(opacities.at(-1)).toBe(1);
      await page.locator(".chat-bubble").evaluate(el=>{el.hidden=true;});
      await expect(page.locator(".chat-bubble")).toBeHidden();
      await page.locator(".chat-bubble").evaluate(el=>{el.hidden=false;});
      await expect(page.locator(".chat-bubble")).toBeVisible();
    });
  }
}
