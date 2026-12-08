import assert from "node:assert/strict";
import test from "node:test";
import {readFile} from "node:fs/promises";
import {ASSET_URLS,assetMesh} from "../src/asset-meshes.ts";
import {createCampaign} from "../src/campaign.ts";
import {localDayIndex,tickAtLocalTime} from "../src/clock.ts";
import {dogCampaignRegistry} from "../src/dog-campaign-registry.ts";
import {resolveOwnedDogLane} from "../src/dog-owned-lane.ts";
import {dogEmittedObstacleGuard,requiredDogSceneTiles,type DogSceneTile} from "../src/dog-scene-occupancy.ts";
import {dogWalkStart,domesticDogAt} from "../src/domestic-dog.ts";
import type {TileGeometry} from "../src/geometry-core.ts";
import {villages} from "../src/geography.ts";
import {featuresFor,tileForPosition} from "../src/world.ts";
import {ownedDogFrontageLane,seededDogHousehold} from "../src/world-domestic-dog.ts";

test("fixed Alderwick #11 SEED dog stops before the real detail obstruction and returns", async t=>{
  const place=villages[0], index=11, home=seededDogHousehold(place,index)!;
  const required=requiredDogSceneTiles(home.home);
  assert.equal(required.length,9);
  const previous=Object.getOwnPropertyDescriptor(globalThis,"self"),nativeFetch=globalThis.fetch;
  let emitted:DogSceneTile|undefined, failure:string|undefined;
  Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(msg:{tile:DogSceneTile["tile"];data?:TileGeometry;error?:string}) {
    failure=msg.error;emitted=msg.data?{tile:msg.tile,geometry:msg.data}:undefined;
  }}});
  globalThis.fetch=async (input,init)=>{
    const url=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);
    return url.protocol==="file:"?new Response(await readFile(url)):nativeFetch(input,init);
  };
  t.after(()=>{
    globalThis.fetch=nativeFetch;
    if(previous)Object.defineProperty(globalThis,"self",previous);
    else Reflect.deleteProperty(globalThis,"self");
  });
  const {renderTileJob}=await import("../src/tile-render-worker.ts");
  const tiles: DogSceneTile[]=[];
  for(const tile of required) {
    await renderTileJob({tile,kind:"detail"},performance.now());
    assert.ok(emitted,failure);
    tiles.push(emitted);
  }
  assert.ok(Object.keys(ASSET_URLS).every(code=>assetMesh(code)),"use actual GLBs, not missing-asset procedural substitutions");
  const f=featuresFor(tileForPosition(home.home.x,home.home.z,13));
  const candidate=ownedDogFrontageLane(place,index,f);
  assert.ok(candidate,"real path yields exactly one inset candidate");
  const campaign=createCampaign(Date.UTC(2026,0,1));
  const registry=dogCampaignRegistry({current:()=>({record:campaign}),storage:()=>({
    getItem:()=>null,setItem:()=>assert.fail("read-only SEED ownership"),
  }),lock:async()=>assert.fail("cannot claim a dog via rendering")});
  const at=3;
  const resolve=(tick:number,survey: readonly DogSceneTile[],facts=f)=>resolveOwnedDogLane(campaign,place.id,index,tick,facts,survey,registry);
  const dog=resolve(100000,tiles);
  assert.ok(dog,"true ownership, path, hydro, grade and worker collision must all pass");
  assert.ok(dog.code.endsWith("/PET/DOG/seed-home-dog-v1"));
  const final=dog.lane.at(-1)!;
  assert.ok(final.distance>5.5 && final.distance<5.6);
  const rendered=dogEmittedObstacleGuard(home,tiles)!;
  assert.equal(rendered(final,candidate.route[1],.45),false,"the missing final leg hits actual detail");
  assert.equal(dog.lane.length,13,"the candidate is clipped once, at the first actual blocked leg");
  const tick=(second:number)=>tickAtLocalTime(at,second,dog.lon), start=dogWalkStart(dog,localDayIndex(tick(43200),dog.lon),"morning");
  const states=[-1,2,8,25,35].map(t=>domesticDogAt(dog,tick(start+t)));
  assert.deepEqual(states.map(s=>s.action),["home","outbound","sniff","returning","home"]);
  assert.deepEqual(states[0].position,states[4].position);
  const rerun=resolve(tick(start+2),[...tiles].reverse());
  assert.ok(rerun);
  assert.deepEqual(domesticDogAt(rerun,tick(start+2)),states[1]);
  assert.equal(resolve(100000,tiles.slice(1)),null);
  assert.equal(resolve(100000,tiles,f.filter(x=>x.kind!=="path"||x.ownerId!==home.ownerId)),null);
  console.log(`Fixed Alderwick #11: ${dog.lane.at(-1)!.distance.toFixed(3)}m, ${tiles.length} real worker tiles, exact round trip`);
});
