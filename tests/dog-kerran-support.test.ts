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
 console.log("KERRAN DOG SUPPORT PASS",JSON.stringify({code:result.dog.code,homeId:home.homeId,
   position:sourceToLonLat(home.home.x,home.home.z),metres:result.dog.lane.at(-1)!.distance,seconds,start,support:result.supportOffsetM}));
});
