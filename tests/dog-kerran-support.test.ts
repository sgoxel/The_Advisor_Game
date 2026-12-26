import assert from "node:assert/strict";
import test from "node:test";
import {readFile} from "node:fs/promises";
import type {DogSceneTile} from "../src/dog-scene-occupancy.ts";
Object.assign(globalThis,{__ADVISOR_SEED__:"ADVISOR-0126-KERRAN"});

test("a native Kerran dog path supports the whole swept body even though rectangle corners extend past it",async t=>{
 const {WORLD_SEED}=await import("../src/config.ts");
 const {villages}=await import("../src/geography.ts");
 const {createCampaign}=await import("../src/campaign.ts");
 const {dogCampaignRegistry}=await import("../src/dog-campaign-registry.ts");
 const {requiredDogSceneTiles}=await import("../src/dog-scene-occupancy.ts");
 const {resolveOwnedDogLane,resolveOwnedDogPresentationLane}=await import("../src/dog-owned-lane.ts");
 const {seededDogHousehold}=await import("../src/world-domestic-dog.ts");
 const {featuresFor,tileForPosition}=await import("../src/world.ts");
 const {dogWalkStart,domesticDogPresentationAt}=await import("../src/domestic-dog.ts");
 const {localDayIndex,tickAtLocalTime}=await import("../src/clock.ts");
 const {sourceToLonLat,CANONICAL_METRES_PER_SOURCE_UNIT:S,wrapSourceX,greatCircleDistance}=await import("../src/planet.ts");
 assert.equal(WORLD_SEED,"ADVISOR-0126-KERRAN");
 const place=villages.find(v=>v.name==="Alderwick"),index=0;
 assert.ok(place?.code.includes(WORLD_SEED));
 const home=seededDogHousehold(place,index);assert.ok(home);
 const required=requiredDogSceneTiles(home.home);assert.equal(required.length,9);
 const campaign=createCampaign(Date.parse("2026-10-07T08:48:29Z"),WORLD_SEED);
 const registry=dogCampaignRegistry({current:()=>({record:campaign}),storage:()=>({
  getItem:()=>null,setItem:()=>assert.fail("must not add ownership")
 }),lock:async()=>assert.fail("presentation must not change ownership")});
 const previous=Object.getOwnPropertyDescriptor(globalThis,"self"),fetchBefore=globalThis.fetch;
 let emitted:DogSceneTile|undefined,error:string|undefined;
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(result:{tile:DogSceneTile["tile"];data?:DogSceneTile["geometry"];error?:string}) {
  error=result.error;emitted=result.data?{tile:result.tile,geometry:result.data}:undefined;
 }}});
 globalThis.fetch=async(input,init)=>{
  const u=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);
  return u.protocol==="file:"?new Response(await readFile(u)):fetchBefore(input,init);
 };
 t.after(()=>{globalThis.fetch=fetchBefore;if(previous)Object.defineProperty(globalThis,"self",previous);else Reflect.deleteProperty(globalThis,"self");});
 const {renderTileJob}=await import("../src/tile-render-worker.ts");
 const tiles:DogSceneTile[]=[];
 for(const tile of required){
  emitted=undefined;await renderTileJob({tile,kind:"detail"},performance.now());assert.ok(emitted,error);tiles.push(emitted);
 }
 const facts=featuresFor(tileForPosition(home.home.x,home.home.z,13));
 const raw=resolveOwnedDogLane(campaign,place.id,index,100000,facts,tiles,registry);
 const result=resolveOwnedDogPresentationLane(campaign,place.id,index,100000,facts,tiles,registry);
 assert.ok(raw&&result);
 assert.deepEqual(result.dog,raw,"do not change ownership, ground route, or native timing");
 assert.ok(Math.abs(result.dog.lane.at(-1)!.distance-5.828)<.002);
 assert.ok(Math.abs(result.supportOffsetM-.08)<.001);
 assert.equal(resolveOwnedDogPresentationLane(campaign,place.id,index,100000,facts,tiles.slice(1),registry),null);
 const {trackDogWalk}=await import("../src/domestic-dog-focus.ts");
 const dog=result.dog,from=dog.lane[0],day=localDayIndex(tickAtLocalTime(2,54000,dog.lon),dog.lon);
 const seconds=dogWalkStart(dog,day,"afternoon"),start=tickAtLocalTime(2,seconds,dog.lon);
 assert.equal(start,162863);
 const projection=(p:{x:number;z:number})=>({eastM:wrapSourceX(p.x-from.x)*S,northM:(from.z-p.z)*S});
 const near={origin:{eastM:0,northM:0},angleRad:.4,halfWidthM:20,halfDepthM:14,entryBufferM:5,exitBufferM:7};
 const track=trackDogWalk(dog,start,projection);
 assert.ok(track);
 const stock=domesticDogPresentationAt(dog,start+5,0);
 assert.equal(stock.state.action,"sniff");
 track.step(start+48,near);
 assert.equal(track.read().state.action,"outbound","do not sniff before physical arrival");
 assert.ok(Math.abs(track.read().travelM-2.5)<1e-7);
 assert.equal(track.read().state.code,stock.state.code);
 assert.equal(track.read().state.ownerId,stock.state.ownerId);
 const before=track.read();
 track.step(start+48);
 assert.deepEqual(track.read(),before,"changing focus does not move the dog's feet");
 track.step(start+49);
 const fast=track.read();
 assert.ok(Math.abs(fast.travelM-before.travelM-dog.lane.at(-1)!.distance/5)<1e-7);
 track.step(start+50,near);
 assert.ok(Math.abs(track.read().travelM-fast.travelM-1.25/24)<1e-7);
 track.step(start+160,near);
 assert.equal(track.read().state.action,"returning");
 track.step(start+300,near);
 assert.equal(track.read().state.action,"home");
 assert.ok(greatCircleDistance(track.read().state.position,domesticDogPresentationAt(dog,start,0).state.position)<1e-6);
 assert.ok(track.matchesNative());
 // Actual certified Kerran receipt, not a fake scene position. Reserve
 // an extra owner-local walk only while the stock cursor is truly home.
 const {createDogNativeAlertAuthority,nextNativeDogDepartureTick,dogAlertReserveTicks}=await import("../src/dog-native-alert-authority.ts");
 const reserve=dogAlertReserveTicks(dog),early=start-500,authority=createDogNativeAlertAuthority(result,early,projection);assert(authority);
 assert.equal(reserve,226);assert.equal(nextNativeDogDepartureTick(dog,early),start);assert(authority.matchesNative());
 const input=(alert:boolean)=>({receipt:result,installed:true,alert});
 const nativeHome=authority.read();assert(nativeHome);assert.equal(nativeHome.mode,"native");
 const begun=authority.step(early,near,input(true));assert(begun&&begun.mode==="alert");assert.deepEqual(begun.state.position,nativeHome.state.position,"start at exact planted native home, no movement at zero elapsed");
 const first=authority.step(early+48,near,input(true));assert(first&&first.mode==="alert");assert(Math.abs(first.travelM-2.5)<1e-7);assert.equal(first.state.code,dog.code);assert.equal(first.state.ownerId,dog.ownerId);
 const noCameraMotion=authority.step(early+48,undefined,input(true));assert.deepEqual(noCameraMotion,first,"camera loss cannot advance the extra native cursor");
 const reverse=authority.step(early+48,undefined,input(false));assert(reverse&&reverse.mode==="alert");assert.deepEqual(reverse.state.position,first.state.position,"retreat reverses direction without a position jump");
 const back=authority.step(early+48+49,near,input(false));assert(back&&back.mode==="native");assert.deepEqual(back.state.position,nativeHome.state.position);assert(authority.matchesNative());
 assert.equal(authority.evidence().departure,null);
 const stockAgain=trackDogWalk(dog,early,projection);assert(stockAgain);stockAgain.step(start+48,near);const resumed=authority.step(start+48,near,input(false));assert(resumed);
 assert.deepEqual({state:resumed.state,travelM:resumed.travelM},stockAgain.read(),"same normal scheduled cursor resumes after extra return");
 // A late request must not interrupt the actual next departure or create a
 // path the existing schedule cannot finish in its remaining home interval.
 const late=start-reserve+1,lateAuthority=createDogNativeAlertAuthority(result,late,projection);assert(lateAuthority);
 assert.equal(lateAuthority.step(late,near,input(true))?.mode,"native");assert.equal(lateAuthority.evidence().startedAt,null);
 const outbound=createDogNativeAlertAuthority(result,start+1,projection);assert(outbound);assert.equal(outbound.step(start+1,near,input(true))?.mode,"native");
 // A full, uninterrupted actual alert cycle must return before the genuine
 // next departure. A late frame cannot spend time beyond its reserved lane.
 const full=createDogNativeAlertAuthority(result,early,projection);assert(full);assert.equal(full.step(early,near,input(true))?.mode,"alert");
 let maxSeen=0,lastDistance=0,gone=false;
 for(let n=1;n<=reserve;n++){const q=full.step(early+n,near,input(true));assert(q);if(q.mode==="native"){gone=true;break;}
  const d=greatCircleDistance(q.state.position,nativeHome.state.position);assert(Math.abs(d-lastDistance)<.08);lastDistance=d;maxSeen=Math.max(maxSeen,d);assert.equal(q.state.homeId,dog.homeId);}
 assert(gone&&maxSeen>5.8);assert(full.matchesNative());assert.equal(full.step(early+reserve,near,input(true))?.mode,"native","same retained alert does not repeat the already-completed extra walk");
 const stalled=createDogNativeAlertAuthority(result,early,projection);assert(stalled);stalled.step(early,near,input(true));const afterGap=stalled.step(start+48,near,input(true));assert(afterGap);assert.deepEqual({state:afterGap.state,travelM:afterGap.travelM},stockAgain.read());
 // Missing/changed real installed receipt is fail closed, not an immediate
 // fallback to native home while the dog is physically away from it.
 const stale=createDogNativeAlertAuthority(result,early,projection);assert(stale);stale.step(early,near,input(true));assert.equal(stale.step(early+48,near,input(true))?.mode,"alert");
 assert.equal(stale.step(early+49,near,{...input(true),receipt:{...result}}),null);assert.equal(stale.read(),null);assert.equal(stale.step(early+50,near,input(true)),null);
 const lost=createDogNativeAlertAuthority(result,early,projection);assert(lost);lost.step(early,near,input(true));assert.equal(lost.step(early+1,near,{...input(true),installed:false}),null);assert.equal(lost.read(),null);
 const rewind=createDogNativeAlertAuthority(result,early,projection);assert(rewind);assert.equal(rewind.step(early-1,near,input(true)),null);
 // Exercise the actual scene lifecycle adapter with the same exact native
 // worker receipt, not synthetic ready flags from a camera or geometry proxy.
 const {createDogScenePatrols}=await import("../src/domestic-dog-scene.ts");
 const scene=createDogScenePatrols(),shadow=trackDogWalk(dog,early,projection);assert(shadow);
 let installed=true;const context={nowMs:0,resolve:()=>undefined,patrolInstalled:(r:typeof result)=>installed&&r===result};
 const frame=(at:number,alert:boolean|undefined,ctx:typeof context|undefined,focus=near)=>{
  shadow.step(at,focus);scene.advance(at,[result],ctx,()=>focus);const native=shadow.read();
  return scene.observe(result,at,native,alert,ctx,focus,shadow.matchesNative());
 };
 assert.equal(frame(early,true,undefined)?.mode,"native","no installed root callback: no extra position");
 const sceneStart=frame(early,true,context);assert(sceneStart&&sceneStart.mode==="alert");assert.deepEqual(sceneStart.state.position,nativeHome.state.position);
 const sceneMoved=frame(early+48,true,context);assert(sceneMoved&&sceneMoved.mode==="alert");assert(Math.abs(sceneMoved.travelM-2.5)<1e-7);
 assert.deepEqual(frame(early+48,undefined,context),sceneMoved,"same tick camera-only sample cannot move the dog or consume actual alert");
 const sceneRetreat=frame(early+48,false,context);assert(sceneRetreat);assert.deepEqual(sceneRetreat.state.position,sceneMoved.state.position);
 const sceneReturned=frame(early+97,false,context);assert(sceneReturned&&sceneReturned.mode==="native");assert.deepEqual(sceneReturned.state.position,nativeHome.state.position);assert.equal(scene.evidence().active.length,0);
 const sceneResumed=frame(start+48,false,context);assert(sceneResumed);assert.deepEqual({state:sceneResumed.state,travelM:sceneResumed.travelM},stockAgain.read());
 // Actual current installed receipt invalidation while away must hide, not
 // present the stock home until the reserved return interval elapsed.
 const dark=createDogScenePatrols(),darkShadow=trackDogWalk(dog,early,projection);assert(darkShadow);
 const darkFrame=(at:number,alert:boolean,ctx:typeof context|undefined)=>{darkShadow.step(at,near);dark.advance(at,[result],ctx,()=>near);return dark.observe(result,at,darkShadow.read(),alert,ctx,near,darkShadow.matchesNative());};
 assert.equal(darkFrame(early,true,context)?.mode,"alert");assert.equal(darkFrame(early+48,true,context)?.mode,"alert");
 installed=false;assert.equal(darkFrame(early+48,true,context),null);assert(dark.evidence().blocked.length===1);
 installed=true;assert.equal(darkFrame(early+49,false,context),null,"same receipt cannot teleport through unresolved return reservation");
 assert.equal(darkFrame(early+reserve,false,context)?.mode,"native");assert.equal(dark.evidence().blocked.length,0);
 const lateScene=createDogScenePatrols(),lateShadow=trackDogWalk(dog,late,projection);assert(lateShadow);lateScene.advance(late,[result],context,()=>near);assert.equal(lateScene.observe(result,late,lateShadow.read(),true,context,near,lateShadow.matchesNative())?.mode,"native");assert.equal(lateScene.evidence().active.length,0);
 t.diagnostic(JSON.stringify({scenePatrolLifecycle:"actual Kerran receipt, no callback inactive, exact extra start and return, missing proof dark, lawful re-admission",actualNativeDepartureTick:start,blockedUntil:early+reserve}));
 t.diagnostic(JSON.stringify({nativeDog:dog.code,home:dog.homeId,exactLaneM:dog.lane.at(-1)!.distance,actualDepartureTick:start,extraStart:early,reserveTicks:reserve,lateRejected:late,maxSeenM:maxSeen,receiptInvalidation:"fail closed",supportOffsetM:result.supportOffsetM}));
 console.log("KERRAN DOG SUPPORT PASS",JSON.stringify({code:result.dog.code,homeId:home.homeId,
   position:sourceToLonLat(home.home.x,home.home.z),metres:result.dog.lane.at(-1)!.distance,seconds,start,support:result.supportOffsetM}));
});
