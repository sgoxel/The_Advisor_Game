import assert from "node:assert/strict";
import test from "node:test";
import {readFile} from "node:fs/promises";
import {ASSET_URLS,assetMesh} from "../src/asset-meshes.ts";
import {createCampaign} from "../src/campaign.ts";
import {localDayIndex,tickAtLocalTime} from "../src/clock.ts";
import {dogCampaignRegistry} from "../src/dog-campaign-registry.ts";
import {resolveOwnedDogLane,resolveOwnedDogPresentationLane} from "../src/dog-owned-lane.ts";
import {dogEmittedObstacleGuard,dogEmittedSceneGuard,requiredDogSceneTiles,type DogSceneTile} from "../src/dog-scene-occupancy.ts";
import {dogWalkStart,domesticDogAt} from "../src/domestic-dog.ts";
import type {Geometry,TileGeometry} from "../src/geometry-core.ts";
import {villages} from "../src/geography.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE} from "../src/planet.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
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
  const support=dogEmittedSceneGuard(home,tiles)!;
  const measured=dog.lane.slice(1).map((next,i)=>support.flatSupportM(dog.lane[i],next,.45));
  assert.ok(measured.every(offset=>offset!==null&&Math.abs(offset-.08)<.001));
  assert.equal(support.flatSupportM({...dog.lane[0],elevation:dog.lane[0].elevation+.03},dog.lane[1],.45),null,
    "the Simulation datum must match the native terrain below the path");
  const view=resolveOwnedDogPresentationLane(campaign,place.id,index,100000,f,tiles,registry);
  const reordered=resolveOwnedDogPresentationLane(campaign,place.id,index,100000,f,[...tiles].reverse(),registry);
  assert.ok(view);
  assert.ok(Math.abs(view.supportOffsetM-.08)<.001);
  assert.deepEqual(view,reordered);
  assert.deepEqual(view.dog,dog,"render support must not modify clock, positions or ownership");
  assert.equal(resolveOwnedDogPresentationLane(campaign,place.id,index,100000,f,tiles.slice(1),registry),null);

  // Counterexamples use fixed synthetic mesh layers over the same native base.
  // They are never supplied to ownership, Simulation or normal gameplay.
  const frame=new LocalRenderFrame(home.home.x,home.home.z);
  const tile=tileForPosition(home.home.x,home.home.z),transform=frame.patchTransform(tile);
  const angle=transform.yawDegrees*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  const geometry=(original:Geometry,rects:readonly (readonly [number,number,number])[])=>{
    const positions:number[]=[],indices:number[]=[];
    for(const [x0,x1,h] of rects){
      const j=positions.length/3;
      for(const [x,z] of [[x0,-.6],[x1,-.6],[x1,.6],[x0,.6]]){
        const dx=x/SCALE-transform.x,dz=z/SCALE-transform.z;
        positions.push(c*dx-s*dz,(dog.lane[0].elevation+h)/SCALE,s*dx+c*dz);
      }
      indices.push(j,j+1,j+2,j,j+2,j+3);
    }
    return {...original,positions:Float32Array.from(positions),indices:Uint32Array.from(indices)};
  };
  const rectangleSupport=(rects:readonly (readonly [number,number,number])[])=>{
    const fixture=tiles.map(({tile:t,geometry:g})=>({tile:t,geometry:{...g,
      structures:geometry(g.structures,t.key===tile.key?rects:[]),detail:geometry(g.detail,[]),
      closeDetail:g.closeDetail&&geometry(g.closeDetail,[]),nature:geometry(g.nature,[]),
      streetTrees:g.streetTrees&&geometry(g.streetTrees,[])}}));
    return dogEmittedSceneGuard(home,fixture)!.flatSupportM(dog.lane[0],dog.lane[0],.45);
  };
  assert.equal(rectangleSupport([]),0,"native bare ground does not receive a lift");
  assert.equal(rectangleSupport([[-.6,0,.08]]),null,"partial upper surface is not continuous support");
  assert.equal(rectangleSupport([[-.6,0,.08],[0,.6,.05]]),null,"do not combine footprints at different levels");
  assert.equal(rectangleSupport([[-.6,.6,.65]]),null,"a roof or high block cannot become support");
  assert.equal(rectangleSupport([[-.6,.6,.08],[-.6,.6,.08]]),null,"duplicate coverage is not a certified floor");
  assert.ok(Math.abs(rectangleSupport([[-.6,.6,.05],[-.6,.6,.08]])!-.08)<.001,"proved top may occlude lower slab");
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
