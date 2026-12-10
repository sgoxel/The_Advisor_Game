import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import {chromium} from "playwright";
import {createCampaign} from "../../../src/campaign.ts";
const [url,out]=process.argv.slice(2);
assert(url&&out);await mkdir(out,{recursive:true});
const b=await chromium.launch({executablePath:process.env.ADVISOR_CHROMIUM_PATH,
 args:["--no-sandbox","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
try{
 const p=await b.newPage({viewport:{width:960,height:660}}),errors=[];
 p.on("pageerror",e=>errors.push(e.message));
 await p.route("https://fonts.googleapis.com/**",route=>route.fulfill({contentType:"text/css",body:""}));
 await p.addInitScript(c=>{
   localStorage.setItem("advisor.campaign.v1",JSON.stringify(c));
   Date.now=()=>c.createdAtMs+Math.ceil(218623*1000/24);
   Object.defineProperty(navigator,"hardwareConcurrency",{get:()=>4,configurable:true});
   const Native=window.Worker, experiment={armed:false,held:null};
   window.__billboardHold=experiment;
   window.Worker=class extends Native{
     constructor(script,options){super(script,options);this.isBillboard=String(script).includes("ground-billboard-worker");}
     postMessage(msg,...args){
       if(this.isBillboard&&experiment.armed&&msg?.terrain&&Number.isInteger(msg.serial)){
         experiment.armed=false;experiment.held={msg,worker:this,at:performance.now()};return;
       }
       return super.postMessage(msg,...args);
     }
   };
 },createCampaign(1791362909000,"ADVISOR-0126-KERRAN"));
 const until=(fn,arg=null,timeout=250000)=>p.waitForFunction(fn,arg,{polling:200,timeout});
 const snap=()=>p.evaluate(()=>({plants:advisorWorld.groundBillboards(),focus:advisorWorld.state.navigation.focus,
   queue:advisorWorld.state.pending,ram:advisorWorld.state.performance.combinedResourceBytesEstimated,
   time:performance.now()}));
 await p.goto(url+"?renderer=webgl2",{waitUntil:"domcontentloaded"});
 await until(()=>window.advisorWorld?.state.ready&&document.querySelector("#loading")?.classList.contains("done"));
 await p.evaluate(()=>{advisorWorld.setEvidenceTick(12);advisorWorld.setEvidenceRenderScale(1);
   advisorWorld.navigation.setFocus(-42.31341*Math.PI/180,-20.67652*Math.PI/180);});
 await p.selectOption("#map-scale","0.2");
 // Only arm when every visible tile has a receipt and a warm job is already running.
 await until(()=>{const r=advisorWorld.groundBillboards();return r?.count>0&&r.tiles===r.expected&&r.pendingSpeculative&&r.warmReady<13;});
 await p.evaluate(()=>{window.__billboardHold.armed=true;});
 await until(()=>!!window.__billboardHold.held,null,45000);
 const held=await p.evaluate(()=>{const x=window.__billboardHold.held;
   return {serial:x.msg.serial,key:x.msg.tile.key,at:x.at};});
 const initial=await snap();
 assert.equal(initial.plants.pendingSpeculative,true,"the held request is background, not foreground");
 assert.equal(initial.plants.pending,held.key);
 assert(!initial.plants.presentedSerials.includes(held.serial));
 await writeFile(out+"/held.json",JSON.stringify({held,initial},null,2)+"\n");
 // Move decisively out of the old loaded ring to make its held job irrelevant.
 const move=await p.evaluate(()=>{const from=advisorWorld.state.navigation.focus;
   advisorWorld.navigation.setFocus(from.lon-.00065,from.lat);
   return performance.now();});
 try{await until(prev=>advisorWorld.groundBillboards().warmCancelled>prev,initial.plants.warmCancelled,90000);}
 catch(err){await writeFile(out+"/timeout.json",JSON.stringify({move,held,initial,observed:await snap(),errors},null,2));throw err;}
 const resumed=await snap();
 await p.evaluate(()=>{const {msg,worker}=window.__billboardHold.held;
   // A late success from the cancelled worker must not satisfy any live request.
   worker.dispatchEvent(new MessageEvent("message",{data:{id:msg.id,serial:msg.serial,key:msg.tile.key,
     seed:advisorWorld.seed,result:{roots:[],sampled:0}}}));});
 const afterStale=await snap();
 assert(!afterStale.plants.presentedSerials.includes(held.serial));
 assert.equal(afterStale.plants.workerFault,false);
 await until(old=>{const r=advisorWorld.groundBillboards();return r?.count>0&&r.draws===1&&r.presentedSerials.some(s=>!old.includes(s));},initial.plants.presentedSerials,130000);
 const firstGreen=await snap();
 assert.deepEqual(errors,[]);
 await p.screenshot({path:out+"/new-focus.png",timeout:90000});
 await writeFile(out+"/evidence.json",JSON.stringify({held,initial,move,resumed,afterStale,firstGreen,errors},null,2)+"\n");
 console.log(JSON.stringify({held,cancelled:resumed.plants.warmCancelled-initial.plants.warmCancelled,
   newRequest:resumed.plants.pending,firstGreenDraws:firstGreen.plants.draws}));
}finally{await b.close();}
