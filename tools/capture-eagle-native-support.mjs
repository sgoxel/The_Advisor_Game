// Read genuine native worker geometry from the normal built game entry.
// Browser controls only select a campaign clock and focus. No actor fixture or
// altered worker input is installed, even when the old atlas is fail-closed.
import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import {dirname,resolve} from "node:path";
import {chromium} from "playwright";
import {createCampaign} from "../src/campaign.ts";
import {DEFAULT_WORLD_SEED} from "../src/config.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as metresPerUnit} from "../src/planet.ts";
import {eagleRimSupportTiles,seededEagleCliffForCell} from "../src/world-eagle-cliff.ts";
const url=new URL(process.argv[2]??"http://127.0.0.1:4173/");
const out=resolve(process.argv[3]??process.env.ADVISOR_EAGLE_SUPPORT_RECEIPT??"eagle-webgl2/actual-native-support.json");
url.searchParams.set("renderer","webgl2");
const cliff=seededEagleCliffForCell(-192,43);assert.ok(cliff&&cliff.cliffId===DEFAULT_WORLD_SEED+"/COUNTRYSIDE/-192/43/0");
const tiles=eagleRimSupportTiles(cliff);assert.equal(tiles.length,1);
const campaign=createCampaign(Date.parse("2026-10-07T08:48:29Z"),DEFAULT_WORLD_SEED);
const browser=await chromium.launch({
  executablePath:process.env.ADVISOR_CHROMIUM||undefined,
  args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"],
});
try{
  const page=await browser.newPage({viewport:{width:1080,height:700}});
  await page.addInitScript(({campaign,owner})=>{
    localStorage.setItem("advisor.campaign.v1",JSON.stringify(campaign));
    const Native=Worker;
    window.Worker=new Proxy(Native,{construct(target,args){
      const worker=Reflect.construct(target,args);
      worker.addEventListener("message",e=>{
        const reply=e.data,g=reply?.data?.terrain;
        if(reply?.kind!=="detail"||reply.tile?.key!==owner||!g)return;
        const asBase64=a=>btoa(Array.from(new Uint8Array(a.buffer,a.byteOffset,a.byteLength),b=>String.fromCharCode(b)).join(""));
        window.__eagleNativeObservation={tile:reply.tile,kind:reply.kind,natural:reply.natural,
          secure:isSecureContext,subtle:!!globalThis.crypto?.subtle,positions:asBase64(g.positions),indices:asBase64(g.indices)};
      });
      return worker;
    }});
  },{campaign,owner:tiles[0].key});
  await page.goto(url.href,{waitUntil:"domcontentloaded",timeout:90000});
  await page.waitForFunction(()=>window.advisorWorld?.state?.ready,null,{timeout:180000,polling:400});
  assert.deepEqual(await page.evaluate(()=>[advisorWorld.seed,advisorWorld.renderer.backend]),[campaign.seed,"webgl2"]);
  await page.evaluate(({rim,metresPerUnit})=>{
    advisorWorld.navigation.setFocus(rim.lon,rim.lat);advisorWorld.setHalfHeight(5.5/metresPerUnit);
  },{rim:cliff.rim.position,metresPerUnit});
  await page.waitForFunction(()=>!!window.__eagleNativeObservation,null,{timeout:80000,polling:350});
  const result=await page.evaluate(()=>window.__eagleNativeObservation);
  await mkdir(dirname(out),{recursive:true});await writeFile(out,JSON.stringify(result)+"\n");
  console.log("Captured "+result.tile.key+" from the actual WebGL2 game's native detail worker.");
}finally{await browser.close();}
