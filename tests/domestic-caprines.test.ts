import assert from "node:assert/strict";
import {test} from "node:test";
import {tickAtLocalTime} from "../src/clock.ts";
import {caprineFlockForPasture,caprineGroundClear,caprineSiteAt,caprinesAt,type CaprineSpecies} from "../src/domestic-caprines.ts";
import {composeFinalSurface,type SurfaceBase} from "../src/final-surface.ts";
import {cities,villages} from "../src/geography.ts";
import {greatCircleDistance,lonLatToSource,sourceToLonLat} from "../src/planet.ts";
import {settlementExteriorFor} from "../src/settlement-exterior.ts";
import {finalSurfaceAt,resolvedFarmPastureCandidatesFor} from "../src/world.ts";

const village=villages.find(p=>p.name==="Deep Sablewell")!;
const p=resolvedFarmPastureCandidatesFor(village)[0]!;
const stock=(species:CaprineSpecies,count=4)=>({species,count,ownerId:p.ownerId,farmsteadId:p.farmsteadId,pastureId:p.pastureId});
const controlledWater=()=>45;
const tick=(seconds:number)=>tickAtLocalTime(3,seconds,sourceToLonLat(p.centre.x,p.centre.z).lon);

test("fixed real SEED farm and pasture ground host four goats or sheep in independent controlled cases",()=>{
  const plan=settlementExteriorFor(village);
  assert.equal(plan.plots.find(plot=>plot.id===p.farmsteadId)?.ownerId,p.ownerId);
  assert.equal(plan.plots.find(plot=>plot.id===p.pastureId)?.fieldForm,"pasture");
  const identities=new Set<string>();
  for(const species of ["goat","sheep"] as const){
    const f=caprineFlockForPasture(p,stock(species),undefined,controlledWater);
    assert.ok(f);
    assert.deepEqual(caprineFlockForPasture({...p},stock(species),undefined,controlledWater),f);
    assert.equal(f.members.length,4);
    let maxTravel=0;
    const actions=new Set<string>();
    for(let offset=0;offset<180;offset+=3){
      const states=caprinesAt(f,tick(43200+offset));
      for(const [i,a] of states.entries()){
        identities.add(a.code);
        actions.add(a.action);
        const {x,z}=lonLatToSource(a.position.lon,a.position.lat), surface=finalSurfaceAt(x,z);
        assert.ok(caprineSiteAt(p,x,z).clear);
        assert.ok(Math.abs(surface.surfaceHeight-a.position.elevation)<.01);
        for(const b of states.slice(i+1)) assert.ok(greatCircleDistance(a.position,b.position)>2.99);
        const home=f.members[i].lane[0];
        maxTravel=Math.max(maxTravel,greatCircleDistance(a.position,sourceToLonLat(home.x,home.z)));
      }
    }
    assert.deepEqual([...actions].sort(),[species==="goat"?"browse":"graze","walk"]);
    assert.ok(maxTravel>3.98 && maxTravel<4.02);
  }
  assert.equal(identities.size,8);
});

test("unassigned, foreign, overcrowded and naturally dry pastures fail closed",()=>{
  const goat=stock("goat");
  assert.deepEqual(resolvedFarmPastureCandidatesFor(cities[0]),[]);
  assert.equal(caprineFlockForPasture(p,null,undefined,controlledWater),null);
  assert.equal(caprineFlockForPasture(p,{...goat,ownerId:"other-owner"},undefined,controlledWater),null);
  assert.equal(caprineFlockForPasture(p,{...goat,pastureId:"different-pasture"},undefined,controlledWater),null);
  assert.equal(caprineFlockForPasture(p,{...goat,count:7},undefined,controlledWater),null);
  assert.equal(caprineFlockForPasture({...p,widthM:2},goat,undefined,controlledWater),null);
  assert.equal(caprineFlockForPasture(p,goat),null,"fixed SEED pasture has no proven water in range");
  let samples=0;
  const absent=caprineFlockForPasture(p,goat,()=>{samples++;return {terrain:"grassland",elevation:4,grade:0,clear:false};},controlledWater);
  assert.equal(absent,null);assert.equal(samples,1,"blocked centre is rejected before checking lanes");
});

test("goat slope profile is broader than sheep; discontinuous slopes never gain an interpolated path",()=>{
  const stable=()=>({clear:true,terrain:"grassland" as const,grade:.30,elevation:10});
  assert.ok(caprineFlockForPasture(p,stock("goat"),stable,controlledWater));
  assert.equal(caprineFlockForPasture(p,stock("sheep"),stable,controlledWater),null);
  let visited=0;
  assert.equal(caprineFlockForPasture(p,stock("goat"),()=>({
    ...stable(),elevation:++visited%2?10:11
  }),controlledWater),null);
  assert.equal(visited,19,"one centre and two samples on each of nine discontinuous lanes");
});

test("query order and focus gaps cannot change positions, and the flock does not snap at dawn or dusk",()=>{
  const f=caprineFlockForPasture(p,stock("sheep"),undefined,controlledWater)!;
  const samples=[21600,23131,43320,64796,64800,86399,86400].map(tick);
  const uninterrupted=samples.map(t=>caprinesAt(f,t));
  for(const i of [6,2,4,1,0,5,3]) assert.deepEqual(caprinesAt(f,samples[i]),uninterrupted[i]);
  const night=caprinesAt(f,tick(86400));
  for(const seconds of [21599,21600,64799,64800,86399]){
    assert.deepEqual(caprinesAt(f,tick(seconds)).map(a=>a.position),night.map(a=>a.position));
  }
  assert.ok(night.every(a=>a.action==="rest"));
});

test("composed world surfaces reject roads, other plots, water and bridges",()=>{
  const dry:SurfaceBase={groundHeight:10,material:"Meadow",water:{kind:"none",level:-Infinity,flowX:0,flowZ:0},
    reservedUse:null,vegetationDensityScale:1,walkable:true};
  const water:SurfaceBase={...dry,walkable:false,water:{...dry.water,kind:"lake",level:11}};
  assert.equal(caprineGroundClear(p,composeFinalSurface(dry,[{id:`${p.placeCode}/PAD`,priority:7,
    reservedUse:p.placeCode,material:"Settlement",walkable:true}])),true);
  for(const surface of [
    composeFinalSurface(dry,[{id:"road",priority:8,reservedUse:"road",material:"Road"}]),
    composeFinalSurface(dry,[{id:"other-plot",priority:9,reservedUse:p.placeCode,material:"Settlement"}]),
    composeFinalSurface(water,[]),
    composeFinalSurface(water,[{id:"bridge",priority:8,deckHeight:12,walkable:true}]),
  ]) assert.equal(caprineGroundClear(p,surface),false);
});
