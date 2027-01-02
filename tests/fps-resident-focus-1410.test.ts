import assert from "node:assert/strict";
import test from "node:test";
import {Worker,isMainThread,parentPort,workerData} from "node:worker_threads";
import {readFile} from "node:fs/promises";
if(!isMainThread)(globalThis as {__ADVISOR_SEED__?:string}).__ADVISOR_SEED__=workerData as string;
const {ResidentQueryQueue,residentFpsViewport,residentViewportDistance,residentViewSearchWindow,residentViewportCanReuse,selectedResidentVisibleInView}=await import("../src/resident-query.ts");
import {structuralMeshBlocksSegment} from "../src/resident-scene-occlusion.ts";

const pose={x:-48946.06986808886,z:11612.21534151111},aspect=945/(1790-218),vertical=2*Math.atan(Math.tan(Math.PI/6)/aspect)*180/Math.PI;
const radius=6.6811026470023815;
const context=(point:{x:number;z:number},yaw:number,r=radius,a=aspect,v=vertical)=>residentFpsViewport(point,yaw,r,v,a)!;
if(isMainThread){
 test("FPS native resident priority follows actual pose/lens while retaining honest bounded query reuse",()=>{
  const view=context(pose,294*Math.PI/180);assert(view);assert(Math.abs(view.perspectiveFovRad!-Math.PI/3)<1e-12);
  const req=(v:typeof view)=>({x:v.x,z:v.z,radius,actors:true,limit:8,placeCode:"same",viewport:v});
  const anchor={x:-48952.570311111085,z:11611.55634062222};
  const map=residentViewSearchWindow(undefined,{...req(view),x:anchor.x,z:anchor.z,viewport:undefined},1);
  const fps=residentViewSearchWindow(map,req(view),radius*.95);assert.equal(fps.x,pose.x);assert.equal(fps.z,pose.z);assert.notEqual(fps.key,map.key);assert.equal(fps.radius,map.radius);
  assert.equal(residentViewSearchWindow(fps,req(context({...pose,x:pose.x+.03},view.yaw+Math.PI/180)),radius*.95),fps);
  const second=context({x:-48948.97602559999,z:11610.221590755555},237*Math.PI/180);
  const moved=residentViewSearchWindow(fps,req(second),radius*.95);assert.equal(moved.x,second.x);assert.equal(moved.z,second.z);assert.notEqual(moved.key,fps.key);
  const turned=residentViewSearchWindow(moved,req(context(second,second.yaw+Math.PI/2)),radius*.95);assert.notEqual(turned.key,moved.key);
  const north=context(pose,359*Math.PI/180),north2=context(pose,1*Math.PI/180);assert(residentViewportCanReuse(north,north2));
  const landscape=context(pose,294*Math.PI/180,radius,2,2*Math.atan(.5)*180/Math.PI);assert(Math.abs(landscape.perspectiveFovRad!-Math.PI/2)<1e-12);assert(!residentViewportCanReuse(view,landscape));
  assert.equal(residentFpsViewport(pose,NaN,radius,vertical,aspect),undefined);
  const front=context({x:0,z:0},0);assert(residentViewportDistance(front,0,-1)<1);assert.equal(residentViewportDistance(front,0,1),Infinity);assert(residentViewportDistance(front,2,-1)>1);
  // In-cone priority is not an occlusion permission; existing physical ray and
  // actual identity/ground/radius checks remain authoritative.
  assert(structuralMeshBlocksSegment({x:0,y:1,z:0},{x:0,y:1,z:-2},[-1,0,-1,1,0,-1,0,3,-1],[0,1,2]));
  assert(!selectedResidentVisibleInView({x:0,z:-1,grounded:true,indoors:true},{x:0,z:0,radius}));assert(selectedResidentVisibleInView({x:0,z:-1,grounded:true,indoors:false},{x:0,z:0,radius}));assert(!selectedResidentVisibleInView({x:0,z:-100,grounded:true,indoors:false},{x:0,z:0,radius}));
  const queue=new ResidentQueryQueue(2400,24),tick=96825391;queue.offer({...fps,tick});const old=queue.take()!;queue.offer({...moved,tick});const now=queue.take(true)!;assert(!queue.acceptsPreview(old.id,tick));assert(queue.acceptsPreview(now.id,tick));
  assert(!queue.complete(old.id,{residents:[],query:{settlements:1,candidateResidents:0,evaluatedResidents:0,returnedResidents:0}},tick));assert(!queue.readyFor(moved.key,tick));
 });
 test("normal FPS code passes true physical pose and horizontal lens without changing terrain or authority",async()=>{
  const s=await readFile(new URL("../src/main.ts",import.meta.url),"utf8"),body=s.slice(s.indexOf("function residentRequestForView("),s.indexOf("function offerResidentQuery("));
  assert(body.includes("inspectionViewPoint(inspection.frame,inspection.pose)")&&body.includes("residentFpsViewport(point,inspection.pose.yaw,radius,inspectionVerticalFov(inspection.touch,view.aspect),view.aspect)"));
  assert(body.includes("Math.hypot(bounds.rx / lonScale, bounds.rz) * 1.1")&&!body.includes("graphicsPreferences.distanceM"));
 });
 for(const seed of ["ADVISOR-0126-ALDERWICK","ADVISOR-0126-KERRAN"])test("native "+seed+" morning residents enter actual FPS priority without artificial population",async t=>{
  const w=new Worker(new URL(import.meta.url),{workerData:seed});
  const result=await new Promise((resolve,reject)=>{w.once("message",resolve);w.once("error",reject);w.once("exit",code=>{if(code!==0)reject(Error("worker "+code))});});t.diagnostic(JSON.stringify(result));
 });
}else{
 const seed=workerData as string;(globalThis as {__ADVISOR_SEED__?:string}).__ADVISOR_SEED__=seed;
 const [{lonLatToSource,sourceToLonLat,wrapSourceX},{nearestPlace},{LazySimulation,residentAt,populationOf},{FantasyClock,timeZoneOffsetHours},{RESIDENT_ACTOR_FIRST_LOOK_BUDGET,RESIDENT_ACTOR_SCAN_BUDGET},{sourceUnitsPerMetreAt},{inspectionVerticalFov},{viewBounds},{MIN_HALF_HEIGHT}]=await Promise.all([
  import("../src/planet.ts"),import("../src/geography.ts"),import("../src/simulation.ts"),import("../src/clock.ts"),import("../src/resident-query.ts"),import("../src/physical-scale.ts"),import("../src/inspection-view.ts"),import("../src/world-core.ts"),import("../src/handoff.ts")]);
 const clock=new FantasyClock();
 const samples=seed.endsWith("ALDERWICK")?[
  {p:lonLatToSource(-67.217198*Math.PI/180,-15.946951*Math.PI/180),yaw:294*Math.PI/180,h:8,m:45,wanted:[1,64],oldWanted:[64],outdoors:52},
  {p:lonLatToSource(-67.221189*Math.PI/180,-15.944213*Math.PI/180),yaw:237*Math.PI/180,h:9,m:11,wanted:[1,64,20],oldWanted:[64],outdoors:54},
 ]:[{p:{x:-30829.36883311386,z:14955.55971015629},yaw:0.8630351007797359,h:9,m:11,wanted:[] as number[],oldWanted:[] as number[],outdoors:0}];
 const evidence=[];
 for(const sample of samples){
  const {p,h,m}=sample,lon=sourceToLonLat(p.x,p.z).lon,place=nearestPlace(p.x,p.z)!;assert(place&&populationOf(place)===80);
  const date=new Date(0);date.setUTCFullYear(129,10,1);date.setUTCHours(h,m,0,0);const tick=(date.getTime()-clock.origin)/1000-timeZoneOffsetHours(lon)*3600;
  const residents=Array.from({length:80},(_,i)=>residentAt(place,i,tick)),outdoor=residents.filter(r=>r.grounded&&!r.indoors);const units=sourceUnitsPerMetreAt(p.z);
  if(seed.endsWith("ALDERWICK")){
   assert.equal(outdoor.length,sample.outdoors);
   // #1482 repaired four real native door refusals without changing the
   // population, other 76 homes, or this view's original priority witness.
   // Two are lawfully outdoors; the other two work indoors, not extra actors.
   const repaired=[2,32,33,75],doors=await import("../src/world.ts");
   assert(repaired.every(index=>doors.resolvedSettlementHomeDoorFor(place,index)&&residents[index].grounded&&residents[index].activity==="work"&&!residents[index].route.startsWith("BLOCKED:")));
   assert.deepEqual(repaired.filter(index=>!residents[index].indoors),[32,75]);
   assert.deepEqual(repaired.filter(index=>residents[index].indoors),[2,33]);
   assert(residents[2].route.endsWith("/SERVICE/BLACKSMITH")&&residents[33].route.endsWith("/RESIDENCE/33/WORKSHOP"));
  }else assert.equal(outdoor.length,48);
  // Kerran real native Mossford doorstep outside stance; fixed bearing toward actual Elda #62.
  const yaw=sample.yaw;
  const b=viewBounds({...p,halfHeight:MIN_HALF_HEIGHT,aspect,pixels:1572,yaw}),scale=Math.max(.02,Math.abs(Math.cos(sourceToLonLat(p.x,p.z).lat))),
    radius=Math.hypot(b.rx/scale,b.rz)*1.1,view=residentFpsViewport(p,yaw,radius,inspectionVerticalFov(true,aspect),aspect)!;
  const cone=(r:typeof residents[number])=>{const e=wrapSourceX(r.x-p.x)/units.x,n=(r.z-p.z)/units.z;return Math.atan2(Math.abs(e*Math.cos(yaw)+n*Math.sin(yaw)),e*Math.sin(yaw)-n*Math.cos(yaw))<=Math.PI/6&&Math.hypot(wrapSourceX(r.x-p.x),r.z-p.z)<=radius;};
  const sim=new LazySimulation();sim.setFocus(place);sim.advance(tick);
  if(seed.endsWith("KERRAN")){
   // The former Alderwick no-door light negative became a lawful repair.
   // Use the actual unrepairable Kerran owner while this SEED is already loaded.
   // No invented route or rendered house: only the owner's light-gate input.
   const {resolvedSettlementHomeDoorFor}=await import("../src/world.ts"),
    {residentLightsBuilding,litBuildingCodes}=await import("../src/night-lighting.ts"),
    blocked=residents[4],building={code:`WORLD/PLOT/${blocked.homeBuilding}`,ownerId:blocked.code,kind:"residence",x:place.x,z:place.z};
   assert.equal(resolvedSettlementHomeDoorFor(place,4),undefined);
   assert.equal(blocked.grounded,false);assert.equal(blocked.indoors,false);
   assert.equal(blocked.route,"BLOCKED: assigned house has no legally resolved doorway");
   assert.equal(residentLightsBuilding(blocked,building),false);
   const optimized=sim.projectedResidentForHomeLight(blocked.code,tick);
   assert.equal(optimized?residentLightsBuilding(optimized,building):false,false);
   const expected=litBuildingCodes([], [building],true,()=>blocked);
   assert.equal(expected.size,0);
   assert.deepEqual(litBuildingCodes([], [building],true,()=>optimized),expected);
  }
  const run=(evaluations:number,withPriority:boolean)=>{
   const batch:typeof residents=[],rows=sim.focusedResidents(p.x,p.z,radius,8,undefined,true,undefined,()=>{},r=>batch.push(...r),withPriority?{evaluations,viewport:view}:evaluations);
   assert(sim.stats.query.evaluatedResidents<=evaluations);const merged=[...new Map([...batch,...rows].map(r=>[r.code,r])).values()];
   for(const r of merged){assert.deepEqual(r,residents[r.index]);assert(Math.hypot(wrapSourceX(r.x-p.x),r.z-p.z)<=radius);}
   const valid=merged.filter(r=>r.grounded&&!r.indoors);
   return {all:valid.map(r=>r.index).sort((a,b)=>a-b),cone:valid.filter(cone).map(r=>r.index).sort((a,b)=>a-b)};
  };
  const old=run(RESIDENT_ACTOR_FIRST_LOOK_BUDGET,false),first=run(RESIDENT_ACTOR_FIRST_LOOK_BUDGET,true),settled=run(RESIDENT_ACTOR_SCAN_BUDGET,true);
  if(seed.endsWith("ALDERWICK")){
   assert.deepEqual(old.cone,[...sample.oldWanted].sort((a,b)=>a-b));assert.deepEqual(first.cone,[...sample.wanted].sort((a,b)=>a-b));
  }else{assert(!old.cone.includes(13)&&first.cone.includes(13));assert(first.cone.length>old.cone.length&&first.cone.includes(62)&&first.cone.includes(1));}
  assert.deepEqual(settled.all,outdoor.filter(r=>Math.hypot(wrapSourceX(r.x-p.x),r.z-p.z)<=radius).map(r=>r.index).sort((a,b)=>a-b));
  assert.deepEqual(settled.cone,outdoor.filter(cone).map(r=>r.index).sort((a,b)=>a-b));
  evidence.push({place:place.name,p,tick,outdoors:outdoor.length,radius,yaw,old,first,settled});
 }
 const sim=new LazySimulation();sim.setFocus(nearestPlace(samples[0].p.x,samples[0].p.z));sim.advance(96825391);
 const empty={x:0,z:-65535.9},vp=residentFpsViewport(empty,0,radius,vertical,aspect)!;
 assert.deepEqual(sim.focusedResidents(empty.x,empty.z,radius,8,undefined,true,undefined,()=>{},()=>{},{evaluations:32,viewport:vp}),[]);assert.equal(sim.stats.query.evaluatedResidents,0);
 parentPort!.postMessage(evidence);
}
