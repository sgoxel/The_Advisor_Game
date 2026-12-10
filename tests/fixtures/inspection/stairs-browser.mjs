import assert from "node:assert/strict";
import {readFile,mkdir,writeFile} from "node:fs/promises";
import {chromium} from "playwright";
const campaign=JSON.parse(await readFile(new URL("../wolf-normal-entry/production-campaign.json",import.meta.url),"utf8"));
const base=process.argv[2]??"http://127.0.0.1:4424",out=process.argv[3];
// Same fixed native-geometry witness, chosen from the immutable SEED registry.
const witness={x:-48732.336860656775,z:11685.663187384605,yaw:1.1693705988362006,code:"ADVISOR-0126-ALDERWICK/WILDERNESS/833/45/0"};
const {x,z,yaw}=witness, rad=2*Math.PI/262144;
const at=(b)=>({lon:(x-b*Math.sin(yaw)/(campaign.scale*Math.cos(z*rad)))*rad,
  lat:-(z+b*Math.cos(yaw)/campaign.scale)*rad});
if(out)await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.ADVISOR_CHROMIUM_PATH,
  args:["--no-sandbox","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
try{
  const page=await browser.newPage({viewport:{width:1000,height:700}});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("https://fonts.googleapis.com/**",r=>r.fulfill({contentType:"text/css",body:""}));
  await page.addInitScript(c=>{
    localStorage.setItem("advisor.campaign.v1",JSON.stringify(c));
    Object.defineProperty(navigator,"hardwareConcurrency",{get:()=>4,configurable:true});
    Date.now=()=>c.createdAtMs+Math.ceil(218623*1000/24);
  },campaign.campaign);
  const until=(fn,arg=null,timeout=125000,polling=120)=>page.waitForFunction(fn,arg,{timeout,polling});
  const state=()=>page.evaluate(()=>({...advisorWorld.inspectionEvidence(),pointer:document.pointerLockElement?.id??null,
    journal:advisorWorld.campaignJournal()}));
  await page.goto(base+"/?renderer=webgl2&fps-inspection=1",{waitUntil:"domcontentloaded",timeout:90000});
  await until(()=>window.advisorWorld?.state.ready&&document.getElementById("loading")?.classList.contains("done"),null,220000);
  assert.equal(await page.evaluate(()=>advisorWorld.seed),campaign.seed);
  const focus=async (position)=>page.evaluate(({lon,lat})=>{advisorWorld.navigation.setFocus(lon,lat);advisorWorld.setHalfHeight(.18);
    advisorWorld.setEvidenceTick(12);},position);
  const move=b=>focus(at(b));
  await move(-6.12);
  async function heading(target){
    await page.locator("#world").focus();
    const heading=(await state()).map.yaw,sign=Math.sign(target-heading),key=sign<0?"KeyQ":"KeyE";
    if(Math.abs(target-heading)>.045){
      try{
        await page.keyboard.down(key);
        await until(({target,sign})=>(advisorWorld.state.view.yaw-target)*sign>=-.035,{target,sign},22000,45);
      }finally{await page.keyboard.up(key);}
    }
    assert(Math.abs((await state()).map.yaw-target)<.14);
  }
  await heading(yaw);
  async function enter(){
    try{await until(()=>{const s=advisorWorld.inspectionEvidence();return s.tiles>=9&&s.indexed===s.tiles;});}
    catch(error){console.error("inspection preflight",JSON.stringify(await state()));throw error;}
    const point=await page.evaluate(()=>{
      for(const [x,y] of [[510,332],[540,410],[370,410]])if(document.elementFromPoint(x,y)?.id==="world")return {x,y};
      return null;
    });
    assert(point);
    await page.mouse.move(point.x,point.y);await page.mouse.wheel(0,-94);
    await until(()=>{const s=advisorWorld.inspectionEvidence();return s.mode==="immersive"||s.armed&&s.mode==="map";},null,14000);
    if((await state()).mode!=="immersive")await page.mouse.click(point.x,point.y);
    await until(()=>advisorWorld.inspectionEvidence().projection==="perspective"&&document.pointerLockElement?.id==="world",null,15000);
    return state();
  }
  const start=await enter();
  await until(()=>advisorWorld.inspectionEvidence().coherent,null,85000);
  if(out)await page.screenshot({path:out+"/01-stair-base.png",timeout:60000});
  try{
    await page.keyboard.down("KeyW");
    await until(start=>{
      const p=advisorWorld.inspectionEvidence().pose?.feet;
      return p&&Math.hypot(p.x-start.x,p.z-start.z)>2.36&&p.y-start.y>.34;
    },start.pose.feet,30000,65);
  }catch(e){console.error(JSON.stringify(await state()));throw e;}
  finally{await page.keyboard.up("KeyW");}
  const high=await state();
  assert(high.pose.grounded&&high.pose.feet.y-start.pose.feet.y>.34);
  assert(Math.hypot(high.pose.feet.x-start.pose.feet.x,high.pose.feet.z-start.pose.feet.z)<3.25);
  if(out)await page.screenshot({path:out+"/02-stair-tread.png",timeout:60000});
  try {
    await page.keyboard.down("KeyS");
    await until(start=>{
      const p=advisorWorld.inspectionEvidence().pose;
      return p?.grounded&&Math.hypot(p.feet.x-start.x,p.feet.z-start.z)<.8&&Math.abs(p.feet.y-start.y)<.02;
    },start.pose.feet,30000,65);
  }finally{await page.keyboard.up("KeyS");}
  const low=await state();
  await page.keyboard.press("Escape");
  await until(()=>!document.pointerLockElement&&advisorWorld.inspectionEvidence().projection==="orthographic");
  await move(-10.2);
  const flank=await enter();
  try{
    await page.keyboard.down("KeyS");
    await until(old=>{const p=advisorWorld.inspectionEvidence().pose?.feet;return p&&Math.hypot(p.x-old.x,p.z-old.z)>.3;},flank.pose.feet,15000);
    await page.waitForTimeout(1250);
  }finally{await page.keyboard.up("KeyS");}
  const blocked=await state();
  assert(Math.abs(blocked.pose.feet.y-flank.pose.feet.y)<.02);
  assert(Math.hypot(blocked.pose.feet.x-flank.pose.feet.x,blocked.pose.feet.z-flank.pose.feet.z)<1,"the >30 cm outer face must stop traversal");
  assert.deepEqual(blocked.journal,start.journal);
  const exit=async()=>{await page.keyboard.press("Escape");
    await until(()=>!document.pointerLockElement&&advisorWorld.inspectionEvidence().projection==="orthographic");};

  // Fixed dry grade on a known hill, aimed uphill west across the x=-49052
  // fine-tile edge. This changes only the external test's selected map focus.
  await exit();
  const edge=-49052,zSlope=10849.338590168953,unit=1/(campaign.scale*Math.cos(zSlope*rad));
  await focus({lon:(edge+1.1*unit)*rad,lat:-zSlope*rad});await heading(-Math.PI/2);
  const slopeStart=await enter();
  try{
    await page.keyboard.down("KeyW");
    await until(edge=>{const s=advisorWorld.inspectionEvidence();return s.pose?.grounded&&s.source?.x<edge-.045;},edge,30000,65);
  }finally{await page.keyboard.up("KeyW");}
  const slopeEnd=await state();
  assert(slopeStart.source.x>edge&&slopeEnd.source.x<edge);
  assert(slopeEnd.pose.feet.y-slopeStart.pose.feet.y>.24,"the body must rise with the dry slope, not fly or stay at constant height");
  assert(slopeEnd.pose.feet.y-slopeStart.pose.feet.y<1.1);
  if(out)await page.screenshot({path:out+"/03-slope-seam.png",timeout:60000});

  // The separately certified Alderwick home wall, not another stair riser.
  await exit();
  await focus({lon:-48948.08691717729*rad,lat:-11616.999252869924*rad});await heading(-.22);
  const wallStart=await enter();
  let wallFirst;
  try{
    await page.keyboard.down("KeyW");
    await until(p=>{const q=advisorWorld.inspectionEvidence().pose?.feet;return q&&Math.hypot(q.x-p.x,q.z-p.z)>2.25;},wallStart.pose.feet,30000,65);
    await page.waitForTimeout(900);
    wallFirst=await state();
    await page.waitForTimeout(900);
  }finally{await page.keyboard.up("KeyW");}
  const wallEnd=await state();
  const distance=Math.hypot(wallEnd.pose.feet.x-wallStart.pose.feet.x,wallEnd.pose.feet.z-wallStart.pose.feet.z);
  assert(distance>2.35&&distance<3.2,"door wall stopped the approach at "+distance);
  assert(Math.hypot(wallFirst.pose.feet.x-wallEnd.pose.feet.x,wallFirst.pose.feet.z-wallEnd.pose.feet.z)<.03);
  if(out)await page.screenshot({path:out+"/04-solid-wall.png",timeout:60000});
  await exit();
  assert.deepEqual(wallEnd.journal,start.journal);
  assert.deepEqual(errors,[]);
  const evidence={witness,start,high,low,flank,blocked,slopeStart,slopeEnd,wallStart,wallEnd,errors};
  if(out)await writeFile(out+"/evidence.json",JSON.stringify(evidence,null,2)+"\n");
  console.log(JSON.stringify(evidence));
}finally{await browser.close();}
