import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {WORLD_SEED,WORLD_FOUNDATION_VERSION} from "../src/config.ts";
import {villages} from "../src/geography.ts";
import {planCanonicalWolfRegion} from "../src/wolf-region-owner.ts";
import {registerNativeWolfResidency} from "../src/world-wolf-residency.ts";
import {localDayIndex,tickAtLocalTime} from "../src/clock.ts";
import {wolfLanePointAt,wolfPatrolLegSeconds,wolfPatrolStart,WOLF_WATCH_TICKS,type WildWolfPack} from "../src/wild-wolf-pack.ts";
import {sourceToLonLat} from "../src/planet.ts";
import type {WolfNativeTile} from "../src/wolf-native-corridor.ts";

test("bounded actual elected wolf residency and native schedule across dawn/dusk/rest",async t=>{
 const previous=Object.getOwnPropertyDescriptor(globalThis,"self"),nativeFetch=globalThis.fetch;
 let emitted:{tile:WolfNativeTile["tile"];data?:WolfNativeTile["geometry"];natural?:{replaced?:boolean};error?:string}|undefined;
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(result:typeof emitted){emitted=result}}});
 globalThis.fetch=async(input,init)=>{
  const u=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);
  return u.protocol==="file:"?new Response(await readFile(u)):nativeFetch(input,init);
 };
 t.after(()=>{globalThis.fetch=nativeFetch;if(previous)Object.defineProperty(globalThis,"self",previous);else Reflect.deleteProperty(globalThis,"self")});
 const {renderTileJob}=await import("../src/tile-render-worker.ts");
 const regions=new Set<string>(),observations=[];
 for(const village of villages.slice(0,4)){
  const cx=Math.floor(village.x/256),cz=Math.floor(village.z/256),region=cx+"/"+cz;
  if(regions.has(region))continue;regions.add(region);
  const election=planCanonicalWolfRegion(cx,cz);
  if(election.state!=="candidate"){observations.push({region,status:election.state});continue;}
  const winner=election.winner,plan=winner.route,keys=plan.required.map(tile=>tile.key);
  assert.ok(keys.length>0&&keys.length<=32);assert.equal(keys.length,new Set(keys).size);
  const tiles:WolfNativeTile[]=[];
  for(const tile of plan.required){
   emitted=undefined;await renderTileJob({tile,kind:"detail"},performance.now());
   const m=emitted as {tile:WolfNativeTile["tile"];data?:WolfNativeTile["geometry"];natural?:{replaced?:boolean};error?:string}|undefined;
   assert.ok(m?.data,m?.error);assert.equal(m.tile.key,tile.key);
   assert.ok(m.data.terrain.positions.length>0&&m.data.terrain.indices.length>0);
   tiles.push({tile,geometry:m.data,nativeAdaptive:m.natural?.replaced===true});
  }
  const accepted=registerNativeWolfResidency(...winner.cell,tiles);
  if(accepted.status!=="registered"){observations.push({region,cell:winner.cell,status:accepted.status});continue;}
  const pack=accepted.pack;
  assert.equal(accepted.seed,WORLD_SEED);assert.equal(accepted.foundation,WORLD_FOUNDATION_VERSION);
  assert.equal(pack.code,plan.candidate.code);assert.equal(pack.territoryId,plan.territory.id);
  assert.ok(accepted.evidence.covered>0);assert.equal(accepted.evidence.blocked,0);
  assert.ok(pack.code.startsWith(WORLD_SEED+"/"));
  assert.notEqual(registerNativeWolfResidency(...winner.cell,tiles.slice(1)).status,"registered");
  assert.deepEqual(pack.members.map(m=>[m.code,m.delay]),plan.candidate.members.map(m=>[m.code,m.delay]));
  for(const [i,m] of pack.members.entries())assert.deepEqual(m.lane,plan.candidate.members[i].lane.slice(0,m.lane.length));
  const re=planCanonicalWolfRegion(cx,cz);assert.equal(re.state,"candidate");
  if(re.state==="candidate"){assert.deepEqual(re.winner.cell,winner.cell);assert.deepEqual(re.winner.route.required.map(t=>t.key),keys);}
  const leg=wolfPatrolLegSeconds(pack),ids=pack.members.map(m=>m.code);
  let checked=0;
  for(const day of [1,2]){
   const tick=(sec:number)=>tickAtLocalTime(day,sec,pack.lon),localDay=localDayIndex(tick(43200),pack.lon);
   for(const sec of [0,43200,23*3600]){
    const states=accepted.at(tick(sec));
    assert.deepEqual(states,accepted.at(tick(sec)));assert.deepEqual(states.map(s=>s.code),ids);
    for(const [i,state] of states.entries()){assert.equal(state.action,"rest");
      const p=pack.members[i].lane[0];assert.deepEqual(state.position,{...sourceToLonLat(p.x,p.z),elevation:p.elevation});}
   }
   for(const period of ["dawn","dusk"] as const)for(const [i,m] of pack.members.entries()){
    const start=wolfPatrolStart(pack,localDay,period)+m.delay;
    const samples=[[-1,"rest",0],[0,"roam",0],[leg-1,"roam",(leg-1)/leg],
      [leg,"watch",1],[leg+WOLF_WATCH_TICKS,"return",1],[2*leg+WOLF_WATCH_TICKS,"rest",0]] as const;
    for(const [dt,action,fraction] of samples){
     const state=accepted.at(tick(start+dt))[i];assert.equal(state.code,m.code);assert.equal(state.action,action);
     const p=wolfLanePointAt(m.lane,fraction);assert.deepEqual(state.position,{...sourceToLonLat(p.x,p.z),elevation:p.elevation});checked++;
    }
   }
  }
  observations.push({region,cell:winner.cell,owner:pack.code,territory:pack.territoryId,tiles:keys.length,covered:accepted.evidence.covered,members:ids.length,checked});
  console.info(JSON.stringify({seed:WORLD_SEED,observations}));return;
 }
 assert.fail(JSON.stringify({seed:WORLD_SEED,reason:"no certified elected residency within four canonical village regions",observations}));
});
