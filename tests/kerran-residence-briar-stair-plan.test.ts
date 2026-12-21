import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import type { TileGeometry } from "../src/geometry-core.ts";

test("Briar House emits its actual two storeys and a bounded stair flight", async t => {
  Object.assign(globalThis,{__ADVISOR_SEED__:"ADVISOR-0126-KERRAN"});
  const previous=Object.getOwnPropertyDescriptor(globalThis,"self"),fetchBefore=globalThis.fetch;
  let packet:{data?:TileGeometry;natural?:{surfaceVertices:number};error?:string}|undefined;
  Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(p:typeof packet){packet=p;}}});
  globalThis.fetch=async(input,init)=>{
    const url=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);
    return url.protocol==="file:"?new Response(await readFile(url)):fetchBefore(input,init);
  };
  t.after(()=>{
    globalThis.fetch=fetchBefore;
    if(previous)Object.defineProperty(globalThis,"self",previous);else Reflect.deleteProperty(globalThis,"self");
  });
  const {WORLD_SEED,featuresFor}=await import("../src/world.ts");
  const {inspectionTile}=await import("../src/inspection-view.ts");
  const {renderTileJob}=await import("../src/tile-render-worker.ts");
  const {buildResidenceEntryPlan}=await import("../src/residence-entry-plan.ts");
  const {planResidenceShell}=await import("../src/residence-shell.ts");
  const {residenceFootSupport}=await import("../src/residence-foot-support.ts");
  const tile=inspectionTile(-30830.681277710733,14955.112046167415);
  assert.ok(tile);
  const house=featuresFor(tile).find(f=>f.kind==="residence"&&f.name==="Briar House"&&f.house?.storeys===2);
  assert.ok(house);
  assert.equal(WORLD_SEED,"ADVISOR-0126-KERRAN");
  await renderTileJob({tile,kind:"detail",includeResidenceInteriorSources:true},performance.now());
  assert.ok(packet?.data,packet?.error);
  const source=packet.data.residenceInteriorSources?.find(s=>s.interiorId===house.code);
  assert.ok(source?.closedLeafDetailRange,"real owner packet emits its exact exterior leaf");
  assert.equal(source.authoredStoreys,2);
  assert.equal(source.authoredWallHeightM,5.6);
  const {LazySimulation}=await import("../src/simulation.ts");
  const simulation=new LazySimulation(),actor=house.ownerId;
  assert.ok(actor&&source.ownerId===actor);
  const identity=simulation.residentIdentityByCode(actor);
  assert(identity);
  const tick=simulation.tick;
  assert.deepEqual(simulation.residenceCameraAccess(undefined,source),{ok:false,reason:"not-owner"});
  assert.deepEqual(simulation.residenceCameraAccess(actor.replace(/27$/,"52"),source),{ok:false,reason:"not-owner"});
  assert.deepEqual(simulation.residenceCameraAccess(actor,{...source,interiorId:source.interiorId.replace(/27$/,"52")}),{ok:false,reason:"wrong-home"});
  assert.deepEqual(simulation.residenceCameraAccess(actor,{...source,entranceX:source.entranceX+.01}),{ok:false,reason:"wrong-portal"});
  assert.deepEqual(simulation.residenceCameraAccess(actor,source),{ok:true,scope:"camera-only",actor,
    home:identity.homeBuilding,portal:identity.homeEntrance});
  assert.equal(simulation.tick,tick,"camera authorization does not move or advance the simulated actor");
  const plan=buildResidenceEntryPlan(WORLD_SEED,source);
  assert.ok(plan);
  const shell=planResidenceShell(plan,source.authoredStoreys,source.authoredWallHeightM);
  assert.ok(shell);
  assert.deepEqual(shell.floors.map(f=>f.yM),[0,2.8]);
  const [stair]=shell.stairs;
  assert.equal(stair.steps.length,14);
  assert.equal(residenceFootSupport(shell,0,2,{minYM:0,maxYM:.3}),0,"do not snap onto the upper slab");
  const heights=stair.steps.map(step=>{
    const [x1,z1,x2,z2]=step.tread;
    return residenceFootSupport(shell,(x1+x2)/2,(z1+z2)/2,{minYM:0,maxYM:step.yM+.025});
  });
  assert.deepEqual(heights,stair.steps.map(step=>step.yM));
  assert(heights.every((h,i)=>h!- (heights[i-1]??0)<=.19));
  assert.equal(residenceFootSupport(shell,3,stair.endZM+.2,{minYM:2.6,maxYM:3}),2.8);
  const {captureInspectionTileSource}=await import("../src/inspection-detail-cache.ts");
  const {buildInspectionNativeIndex}=await import("../src/inspection-native-index.ts");
  const {inspectionCollision}=await import("../src/inspection-contact.ts");
  const {INSPECTION_BODY}=await import("../src/inspection-locomotion.ts");
  const {LocalRenderFrame}=await import("../src/render-frame.ts");
  const {CANONICAL_METRES_PER_SOURCE_UNIT:SCALE}=await import("../src/planet.ts");
  const {placeResidenceEntry}=await import("../src/residence-entry-placement.ts");
  assert(packet.natural);
  const receipt=captureInspectionTileSource(packet.natural.surfaceVertices,packet.data);
  assert(receipt);
  const [ground,top,layers,scale]=receipt.layerArgs;
  const index=buildInspectionNativeIndex(ground,top,layers,scale);
  assert(index);
  const floorY=source.centreY;
  const placement=placeResidenceEntry(WORLD_SEED,source,plan,floorY);
  assert(placement);
  const tileFrame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2);
  const at=(a:number,b:number)=>{
    const p=placement.toWorld(a,b),v=tileFrame.sourceToRender(p.x,p.z,p.y);
    return {x:v.x*SCALE,y:floorY,z:v.z*SCALE};
  };
  const exteriorFrame=inspectionCollision({
    supports:index.support,
    solids:bounds=>index.obstacles(bounds)?.filter(s=>s.residenceLeafId!==source.interiorId),
  });
  const thresholdSurvey=[.40,.60,.70,.80,.90,1.00,1.05,1.15].map(inwardM=>({
    inwardM,clear:exteriorFrame.clear(at(0,inwardM),at(3.02,inwardM),INSPECTION_BODY),
  }));
  assert.equal(thresholdSurvey[0].clear,false,"the jamb is still present just past the leaf");
  assert(thresholdSurvey.some(s=>s.clear===true&&s.inwardM<1.05),
    "there must be a clear lateral alignment before the first tread");
  console.log(JSON.stringify({thresholdSurvey}));
  const {buildResidenceWalkContact}=await import("../src/residence-walk-contact.ts");
  const {beginInspection,stepInspection}=await import("../src/inspection-locomotion.ts");
  const contact=buildResidenceWalkContact(shell,0,{
    project:(x,z,y)=>({x,z,y}), local:(x,z)=>({acrossM:x,inwardM:z}),
  });
  assert.ok(contact);
  const native=inspectionCollision({
    supports:()=>({heightM:0,slope:0,walkable:true}),
    solids:contact.solids,
  });
  const world={...native,ground:(x:number,z:number,r:number,reachYM?:number)=>{
    const own=contact.ground(x,z,r,reachYM);
    return own?own.hit:native.ground(x,z,r);
  }};
  let pose=beginInspection(0,-.7,Math.PI,world);
  assert.ok(pose);
  const travel=(label:string,dir:"forward"|"back"|"left"|"right",until:(p:NonNullable<typeof pose>)=>boolean)=>{
    let i=0;
    while(pose&&!until(pose)&&i++<300){
      pose=stepInspection(pose,{forward:false,back:false,left:false,right:false,[dir]:true},1/120,world);
    }
    assert.ok(pose&&until(pose),label+" stopped at "+JSON.stringify(pose));
  };
  travel("enter front doorway","forward",p=>p.feet.z>.42);
  travel("align first tread","left",p=>p.feet.x>=3.02);
  travel("climb to upper landing","forward",p=>p.feet.z>4.85&&Math.abs(p.feet.y-2.8)<.01&&p.grounded);
  travel("descend to ground floor","back",p=>p.feet.z<.55&&p.feet.y<.03&&p.grounded);
  travel("align doorway from inside","right",p=>p.feet.x<=.02);
  travel("walk back outside","back",p=>p.feet.z<-.7&&p.grounded);
  console.log(JSON.stringify({traversal:"entered, ascended, descended, exited",exitFeet:pose.feet}));
  console.log(JSON.stringify({name:house.name,tile:tile.key,storeys:source.authoredStoreys,treads:stair.steps.length,
    floorDifferenceM:shell.floors[1].yM,authoredBodyClearM:shell.clearHeightM}));
});
