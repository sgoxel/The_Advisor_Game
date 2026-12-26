import assert from "node:assert/strict";
import test from "node:test";
import {createAnimalAttention,ANIMAL_ATTENTION_PROFILES,ATTENTION_SAMPLE_MS,ATTENTION_TARGET_LIMIT,type AttentionActor,type AttentionTarget} from "../src/animal-attention.ts";
import {createOwnedDogAlertPatrol} from "../src/dog-alert-patrol.ts";
import {createDogBarkAudio} from "../src/dog-bark-audio.ts";
import {readFile} from "node:fs/promises";
import type {DogSceneTile} from "../src/dog-scene-occupancy.ts";
const actor:AttentionActor={id:"dog1",species:"dog",position:{x:0,y:0,z:0},headingRad:0};
const player:AttentionTarget={id:"player",kind:"player",position:{x:3,y:0,z:-4}};
const npc:AttentionTarget={id:"npc",kind:"npc",position:{x:0,y:0,z:-2}};
const clear=()=>true,blocked=()=>false;
test("own FOV, real target kinds and visibility; stable target, bounded gaze and one bark per encounter",()=>{
 const a=createAnimalAttention(actor.id,actor.species);
 assert.equal(a.step(0,actor,[player,npc],clear).targetId,npc.id);
 assert.equal(a.read().bark,false,"pulse must not replay from read");
 assert.equal(a.step(50,actor,[player],clear).targetId,npc.id,"bounded 5Hz scan");
 let r=a.step(200,actor,[player],clear);assert.equal(r.targetId,player.id);assert.equal(r.bark,false,"switch within alert does not bark again");
 assert(r.headYawRad>0&&r.headYawRad<=ANIMAL_ATTENTION_PROFILES.dog.maxGazeRad);
 r=a.step(400,actor,[player,npc],clear);assert.equal(r.targetId,player.id,"nearby target cannot constantly steal attention");
 const rear={...player,position:{x:0,y:0,z:2}};assert.equal(a.step(600,actor,[rear],clear).targetId,null);
 assert.equal(a.step(800,actor,[npc],blocked).targetId,null);
 assert.equal(a.step(1000,actor,[npc],clear).bark,false,"cooldown survives temporary LOS loss");
 a.step(1200,actor,[],clear);
 r=a.step(5200,actor,[player],clear);assert.equal(r.targetId,player.id);assert.equal(r.bark,true);
 assert.equal(a.step(5200,actor,[player],clear).bark,false,"same time cannot replay");
 assert.equal(a.step(5400,actor,[{...player,position:{x:0,y:0,z:-12}}],clear).targetId,player.id,"distance hysteresis");
 assert.equal(a.step(5600,actor,[{...player,position:{x:0,y:0,z:-14}}],clear).targetId,null);
 assert.equal(a.step(5800,actor,[{...player,position:{x:0,y:0,z:-12}}],clear).targetId,null,"outside entry radius");
 assert.equal(a.step(6000,actor,[{...player,position:{x:0,y:5,z:-2}}],clear).targetId,null,"different floor");
 assert.equal(a.step(6200,actor,Array.from({length:ATTENTION_TARGET_LIMIT+1},(_,i)=>({...player,id:`id${i}`})),clear).targetId,null);
 assert.throws(()=>a.step(6000,actor,[],clear),/monotonic/);
});
test("all species share own field-of-view, bounded non-musical alerts only for dog, and stationary camera yaw is irrelevant",()=>{
 for(const species of ["wolf","rabbit","gazelle","dog"] as const){
  const body={...actor,species},controller=createAnimalAttention(actor.id,species);
  const first=controller.step(0,body,[player],clear);assert.equal(first.targetId,player.id);assert.equal(first.bark,species==="dog");
  // Unrelated camera yaw deliberately omitted; unchanged actor + target has no state event.
  const cameraYawOnly={...body,cameraYawRad:Math.PI};const second=controller.step(ATTENTION_SAMPLE_MS,cameraYawOnly,[player],clear);
  assert.equal(second.targetId,first.targetId);assert.equal(second.bark,false);
  assert(Math.abs(second.headYawRad)<=ANIMAL_ATTENTION_PROFILES[species].maxGazeRad);
  assert.equal(controller.step(400,{...body,headingRad:Math.PI},[player],clear).targetId,null,"behind own actor, no camera inference");
 }
});
test("bark cannot allocate or play before trusted audio activation",async()=>{
 const audio=createDogBarkAudio();assert.equal(audio.play(0,2,true),false);assert.equal(await audio.unlock(new Event("pointerdown")),false);audio.dispose();assert.equal(audio.play(1000,2,true),false);
});
// Existing canonical Alderwick household #11: actual native source clipped
// frontage, exact dog identity and owner; no invented yard or model motion.
test("real Alderwick owned dog patrol uses only installed certified lane and returns with same ground and identity",async t=>{
 const {villages}=await import("../src/geography.ts");const {seededDogHousehold}=await import("../src/world-domestic-dog.ts");const {requiredDogSceneTiles}=await import("../src/dog-scene-occupancy.ts");const {resolveOwnedDogPresentationLane}=await import("../src/dog-owned-lane.ts");const {featuresFor,tileForPosition}=await import("../src/world.ts");const {createCampaign}=await import("../src/campaign.ts");const {WORLD_SEED}=await import("../src/config.ts");const {dogCampaignRegistry}=await import("../src/dog-campaign-registry.ts");
 const place=villages[0],index=11,home=seededDogHousehold(place,index);assert(home);
 const campaign=createCampaign(Date.parse("2026-10-07T08:48:29Z"),WORLD_SEED),registry=dogCampaignRegistry({current:()=>({record:campaign}),storage:()=>({getItem:()=>null,setItem:()=>assert.fail("no ownership mutation")}),lock:async()=>assert.fail("no ownership mutation")});
 let emitted:DogSceneTile|undefined;const previous=Object.getOwnPropertyDescriptor(globalThis,"self"),oldFetch=globalThis.fetch;
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(r:{tile:DogSceneTile["tile"];data?:DogSceneTile["geometry"]}){emitted=r.data?{tile:r.tile,geometry:r.data}:undefined;}}});
 globalThis.fetch=async(input,init)=>{const u=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);return u.protocol==="file:"?new Response(await readFile(u)):oldFetch(input,init);};
 t.after(()=>{globalThis.fetch=oldFetch;if(previous)Object.defineProperty(globalThis,"self",previous);else Reflect.deleteProperty(globalThis,"self");});
 const {renderTileJob}=await import("../src/tile-render-worker.ts"),tiles:DogSceneTile[]=[];
 for(const tile of requiredDogSceneTiles(home.home)){emitted=undefined;await renderTileJob({tile,kind:"detail"},performance.now());assert(emitted);tiles.push(emitted);}
 const facts=featuresFor(tileForPosition(home.home.x,home.home.z,13));const owned=resolveOwnedDogPresentationLane(campaign,place.id,index,100000,facts,tiles,registry);assert(owned);
 const dog=owned.dog,patrol=createOwnedDogAlertPatrol(dog);assert(patrol);const start=patrol.read();assert.equal(start.state.code,dog.code);assert.equal(start.state.ownerId,dog.ownerId);assert.equal(start.state.homeId,dog.homeId);
 assert.equal(patrol.step(.25,true,dog,true,false),null,"missing installed support");assert.equal(patrol.step(.25,true,{...dog},true,true),null,"stale owner receipt");
 assert.equal(patrol.step(.25,true,dog,false,true)?.distanceM,0,"do not interrupt ordinary native route from arbitrary pose");
 // Real resident #11 is outdoors on the actual scheduled commute at this
 // exact tick, not a fake NPC at the dog's target. Verify LOS against the
 // same installed native mesh packets used by this lane certificate.
 const {residentAt}=await import("../src/simulation.ts");const {sourceUnitsPerMetreAt}=await import("../src/physical-scale.ts");const {wrapSourceX,CANONICAL_METRES_PER_SOURCE_UNIT:S}=await import("../src/planet.ts");const {LocalRenderFrame}=await import("../src/render-frame.ts");const {structuralMeshBlocksSegment}=await import("../src/resident-scene-occlusion.ts");
 const frame=new LocalRenderFrame(home.home.x,home.home.z),u=sourceUnitsPerMetreAt(home.home.z);
 const metric=(p:{x:number;z:number},y:number)=>({x:wrapSourceX(p.x-home.home.x)/u.x,y,z:(p.z-home.home.z)/u.z});
 const rayPoint=(q:{x:number;y:number;z:number})=>{const v=frame.sourceToRender(home.home.x+q.x*u.x,home.home.z+q.z*u.z,q.y);return {x:v.x,y:q.y/S,z:v.z};};
 const nativeLos=(a:AttentionActor,b:AttentionTarget)=>{
  const A=rayPoint(a.position),B=rayPoint(b.position);
  for(const {tile,geometry} of tiles){const tr=frame.patchTransform(tile),yaw=tr.yawDegrees*Math.PI/180,co=Math.cos(yaw),sn=Math.sin(yaw),local=(v:typeof A)=>({x:(co*(v.x-tr.x)-sn*(v.z-tr.z))*S,y:v.y*S,z:(sn*(v.x-tr.x)+co*(v.z-tr.z))*S});
   for(const layer of [geometry.structures,geometry.detail,geometry.closeDetail,geometry.nature,geometry.streetTrees])if(layer&&structuralMeshBlocksSegment(local(A),local(B),Array.from(layer.positions,q=>q*S),Array.from(layer.indices)))return false;
  }return true;
 };
 const real=residentAt(place,index,169894);assert(real.grounded&&!real.indoors);assert.equal(real.code,dog.ownerId);
 const realBody:AttentionActor={id:dog.code,species:"dog",position:{x:0,z:0,y:dog.lane[0].elevation+owned.supportOffsetM+.55},headingRad:start.state.bearing};
 const realNpc:AttentionTarget={id:real.code,kind:"npc",position:metric(real,real.position.elevation+1.2)};
 const realAttention=createAnimalAttention(dog.code,"dog");assert(nativeLos(realBody,realNpc));assert.equal(realAttention.step(0,realBody,[realNpc],nativeLos).targetId,real.code);
 const cameraOnly={...realBody,cameraYawRad:Math.PI};assert.equal(realAttention.step(200,cameraOnly,[realNpc],nativeLos).targetId,real.code);assert.equal(realAttention.step(400,{...realBody,headingRad:realBody.headingRad+Math.PI},[realNpc],nativeLos).targetId,null);
 const near=dog.lane.find(q=>q.distance>=2)!;const playerOnLane:AttentionTarget={id:"local-grounded-player-fixture",kind:"player",position:metric(near,near.elevation+owned.supportOffsetM+1.2)};
 const playerAttention=createAnimalAttention(dog.code,"dog");assert(nativeLos(realBody,playerOnLane));const playerSeen=playerAttention.step(0,realBody,[playerOnLane],nativeLos);assert.equal(playerSeen.targetId,playerOnLane.id);assert(playerSeen.bark);
 const house=facts.find(f=>f.kind==="residence"&&f.ownerId===dog.ownerId);assert(house);
 const behindWall=metric(house,dog.lane[0].elevation+1.2),blockedTarget:AttentionTarget={id:"native-wall-ray-negative",kind:"player",position:behindWall};
 const facingWall={...realBody,headingRad:Math.atan2(behindWall.x,-behindWall.z)};assert(!nativeLos(facingWall,blockedTarget),"actual owned house wall blocks ray, no guessed LOS");assert.equal(realAttention.step(600,facingWall,[blockedTarget],nativeLos).targetId,null);
 t.diagnostic(JSON.stringify({npc:real.code,npcTick:169894,npcPosition:realNpc.position,actualNativeLos:true,blockedHouse:house.code,blockedNativeLos:true}));
 const attention=createAnimalAttention(dog.code,"dog"),body={...actor,id:dog.code};const first=attention.step(0,body,[player],clear);assert(first.bark);
 let last=0,max=0;for(let i=0;i<200;i++){const r=patrol.step(.25,first.alert,dog,true,true)!;assert.equal(r.state.code,dog.code);assert.equal(r.state.ownerId,dog.ownerId);assert(Math.abs(r.distanceM-last)<=.312500001);assert(r.distanceM>=0&&r.distanceM<=dog.lane.at(-1)!.distance);max=Math.max(max,r.distanceM);last=r.distanceM;if(i>0&&!r.active)break;}
 assert.equal(max,dog.lane.at(-1)!.distance);assert.deepEqual(patrol.read().state,start.state);assert.equal(patrol.step(.25,true,dog,true,true)?.distanceM,0,"one cycle per alert encounter");
 patrol.step(.25,false,dog,true,true);assert(patrol.step(.25,true,dog,true,true)!.distanceM>0);const returned=patrol.step(.25,false,dog,true,true)!;assert.deepEqual(returned.state,start.state,"retreat returns exact home");
 t.diagnostic(JSON.stringify({dog:dog.code,owner:dog.ownerId,home:dog.homeId,certifiedLengthM:max,supportOffsetM:owned.supportOffsetM,nativeTiles:tiles.length}));
});
