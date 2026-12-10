import assert from "node:assert/strict";
import test from "node:test";
import {readFile} from "node:fs/promises";
import type {WolfNativeTile} from "../src/wolf-native-corridor.ts";

test("Kerran keeps its elected three wolves on the clear prefix; unknown ground and early walls still fail closed",async t=>{
  const seed="ADVISOR-0126-KERRAN";
  Object.assign(globalThis,{__ADVISOR_SEED__:seed});
  const {WORLD_SEED}=await import("../src/config.ts");
  assert.equal(WORLD_SEED,seed);
  const {villages}=await import("../src/geography.ts");
  const {planCanonicalWolfRegion}=await import("../src/wolf-region-owner.ts");
  const {registerNativeWolfResidency}=await import("../src/world-wolf-residency.ts");
  const {LocalRenderFrame}=await import("../src/render-frame.ts");
  const {CANONICAL_METRES_PER_SOURCE_UNIT:SCALE}=await import("../src/planet.ts");
  const {localDayIndex,tickAtLocalTime}=await import("../src/clock.ts");
  const {wolfPatrolStart,wolfPatrolLegSeconds}=await import("../src/wild-wolf-pack.ts");
  const home=villages[0];
  assert.ok(home.code.includes(seed));
  const election=planCanonicalWolfRegion(Math.floor(home.x/256),Math.floor(home.z/256));
  assert.equal(election.state,"candidate");
  if(election.state!=="candidate")return;
  const winner=election.winner,plan=winner.route;
  assert.equal(winner.site.code,`${seed}/WILDERNESS/902/58/2`);
  assert.deepEqual(winner.cell,[-3874,1886]);
  assert.equal(plan.required.length,12);
  const previous=Object.getOwnPropertyDescriptor(globalThis,"self"),nativeFetch=globalThis.fetch;
  let emitted:{tile:WolfNativeTile["tile"];data?:WolfNativeTile["geometry"];natural?:{replaced?:boolean};error?:string}|undefined;
  Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(result:typeof emitted){emitted=result}}});
  globalThis.fetch=async(input,init)=>{
    const u=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);
    return u.protocol==="file:"?new Response(await readFile(u)):nativeFetch(input,init);
  };
  t.after(()=>{globalThis.fetch=nativeFetch;if(previous)Object.defineProperty(globalThis,"self",previous);
    else Reflect.deleteProperty(globalThis,"self")});
  const {renderTileJob}=await import("../src/tile-render-worker.ts");
  const tiles:WolfNativeTile[]=[];
  for(const tile of plan.required){
    emitted=undefined;
    await renderTileJob({tile,kind:"detail"},performance.now());
    const m=emitted as {tile:WolfNativeTile["tile"];data?:WolfNativeTile["geometry"];natural?:{replaced?:boolean};error?:string}|undefined;
    assert.ok(m?.data,m?.error);
    assert.equal(m.tile.key,tile.key);
    tiles.push({tile,geometry:m.data,nativeAdaptive:m.natural?.replaced===true});
  }
  assert.equal(registerNativeWolfResidency(...winner.cell,tiles.slice(1)).status,"incomplete-native");
  const accepted=registerNativeWolfResidency(...winner.cell,tiles);
  assert.equal(accepted.status,"registered");
  if(accepted.status!=="registered")return;
  const pack=accepted.pack;
  assert.equal(pack.code,plan.candidate.code);
  assert.equal(pack.territoryId,plan.territory.id);
  assert.equal(pack.distanceM,15);
  assert.equal(accepted.evidence.covered,90);
  assert.equal(accepted.evidence.blocked,0);
  for(const [i,wolf] of pack.members.entries()){
    assert.equal(wolf.code,plan.candidate.members[i].code);
    assert.equal(wolf.delay,plan.candidate.members[i].delay);
    assert.deepEqual(wolf.lane,plan.candidate.members[i].lane.slice(0,31));
  }
  const frame=new LocalRenderFrame(plan.territory.centre.x,plan.territory.centre.z);
  const homeTile=tiles.find(t=>t.tile.minX<=plan.territory.centre.x&&t.tile.minX+t.tile.size>plan.territory.centre.x&&
    t.tile.minZ<=plan.territory.centre.z&&t.tile.minZ+t.tile.size>plan.territory.centre.z)!;
  assert.ok(homeTile);
  const transform=frame.patchTransform(homeTile.tile),yaw=transform.yawDegrees*Math.PI/180,
    co=Math.cos(yaw),si=Math.sin(yaw),floor=pack.members[0].lane[0].elevation;
  const local=(x:number,y:number,z:number)=>{
    const dx=x/SCALE-transform.x,dz=z/SCALE-transform.z;
    return [co*dx-si*dz,y/SCALE,si*dx+co*dz];
  };
  const newBlock=tiles.map(t=>{
    if(t!==homeTile)return t;
    const nature=t.geometry.nature;
    const wall=[...local(.22,floor,-.12),...local(.22,floor,.12),...local(.22,floor+.40,0)];
    return {...t,geometry:{...t.geometry,nature:{...nature,positions:Float32Array.from([...wall,...nature.positions]),
      indices:Uint32Array.from([0,1,2,...nature.indices.map(i=>i+3)])}}};
  });
  assert.equal(registerNativeWolfResidency(...winner.cell,newBlock).status,"blocked");
  const localTime=(seconds:number)=>tickAtLocalTime(2,seconds,pack.lon);
  const day=localDayIndex(localTime(54000),pack.lon),seconds=wolfPatrolStart(pack,day,"dusk"),tick=localTime(seconds);
  assert.equal(accepted.at(tick+wolfPatrolLegSeconds(pack))[0].action,"watch");
  assert.deepEqual(accepted.at(tick-1),accepted.at(tick+60));
  const {createWolfFocusPatrol,wolfFocusArea}=await import("../src/wild-wolf-focus.ts");
  const {greatCircleDistance}=await import("../src/planet.ts");
  const focus={...pack.members[0].lane[15],shape:{angleRad:0,halfWidthM:24,halfDepthM:12,entryBufferM:8,exitBufferM:13}};
  const area=wolfFocusArea(pack,focus)!;
  assert.ok(area);
  const opening=accepted.at(tick),preview=createWolfFocusPatrol(pack,tick-2);
  const positions=(at:ReturnType<typeof preview.read>)=>at.map((x,i)=>greatCircleDistance(x.position,opening[i].position));
  preview.step(tick+48,area);
  const twoSeconds=preview.read();
  assert.deepEqual(twoSeconds.map(x=>x.code),opening.map(x=>x.code));
  assert.deepEqual(twoSeconds.map(x=>x.action),["roam","roam","roam"]);
  for(const [i,m] of positions(twoSeconds).entries())
    assert.ok(Math.abs(m-(48-pack.members[i].delay)*1.65/24)<.006);
  assert.equal(accepted.at(tick+48)[0].action,"rest");
  const resume=createWolfFocusPatrol(pack,tick-2);
  resume.step(tick+48,area);
  assert.equal(wolfFocusArea(pack,{...focus,x:focus.x+20}),undefined);
  resume.step(tick+48);
  assert.deepEqual(resume.read(),twoSeconds); // swapping focus spends no time
  resume.step(tick+49);
  assert.ok(Math.abs(positions(resume.read())[0]-3.3-1.5)<.006); // first far tick, no position jump
  resume.step(tick+50,area);
  assert.ok(Math.abs(positions(resume.read())[0]-4.8-1.65/24)<.006);
  resume.step(tick+10000);
  assert.ok(resume.matchesNative());
  assert.deepEqual(resume.read().map(x=>x.position),opening.map(x=>x.position));
  preview.step(tick+218,area);
  assert.equal(preview.read()[0].action,"roam");
  assert.ok(positions(preview.read())[0]<15);
  preview.step(tick+219,area);
  assert.equal(preview.read()[0].action,"watch");
  assert.ok(Math.abs(positions(preview.read())[0]-15)<.006);
  preview.step(tick+231,area);
  assert.equal(preview.read()[0].action,"return");
  preview.step(tick+460,area);
  assert.deepEqual(preview.read().map(x=>x.action),["rest","rest","rest"]);
  assert.deepEqual(preview.read().map(x=>x.position),opening.map(x=>x.position));
  console.log("KERRAN CLEAR WOLF PATROL",JSON.stringify({seed,tick,seconds,coverage:accepted.evidence.covered,
    pack:pack.code,delay:pack.members.map(m=>m.delay)}));
});
